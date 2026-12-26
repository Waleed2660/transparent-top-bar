#!/usr/bin/env python3
"""Run dependency-free checks without touching the user's extension settings."""

import argparse
import json
import os
import re
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parent.parent
UUID = "transparent-top-bar@waleed2660.github.io"


def run(*args, env=None):
    subprocess.run(args, check=True, env=env, cwd=ROOT)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preferences", action="store_true")
    parser.add_argument("--dist", type=Path, help="copy the verified package into this directory")
    args = parser.parse_args()
    metadata = json.loads((ROOT / "metadata.json").read_text())
    assert metadata["uuid"] == UUID
    assert metadata["shell-version"] == ["50"], "Do not claim untested GNOME majors"
    assert isinstance(metadata["version"], int), "version must be a whole number"
    assert re.fullmatch(r"\d+\.\d+\.\d+", metadata["version-name"]), "version-name must be MAJOR.MINOR.PATCH"
    assert "session-modes" not in metadata, "User mode only; EGO wants the default omitted"
    css = (ROOT / "stylesheet.css").read_text()
    assert "#panel.transparent-top-bar:overview" in css
    assert "background-color: transparent;" in css
    assert "#panel.transparent-top-bar-text-shadow .panel-button" in css

    with tempfile.TemporaryDirectory(prefix="transparent-top-bar-tests-") as temporary:
        work = Path(temporary)
        schemas = work / "schemas"
        shutil.copytree(ROOT / "schemas", schemas)
        run("glib-compile-schemas", "--strict", str(schemas))
        env = dict(os.environ, GSETTINGS_SCHEMA_DIR=str(schemas),
                   GSETTINGS_BACKEND="memory")

        replacements = {
            "import Meta from 'gi://Meta';":
                "import {Meta} from './shell-mocks.js';",
            "import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';":
                "import {Extension} from './shell-mocks.js';",
            "import * as Main from 'resource:///org/gnome/shell/ui/main.js';":
                "import {Main} from './shell-mocks.js';",
            "import {getLoginManager} from 'resource:///org/gnome/shell/misc/loginManager.js';":
                "import {getLoginManager} from './shell-mocks.js';",
            "import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';":
                "import {ExtensionPreferences} from './shell-mocks.js';",
        }
        for name in ("extension.js", "prefs.js"):
            source = (ROOT / name).read_text()
            for original, replacement in replacements.items():
                source = source.replace(original, replacement)
            assert "resource:///" not in source and "gi://Meta" not in source, \
                "Unmocked Shell import"
            (work / name).write_text(source)
        for name in ("shell-mocks.js", "lifecycle.js", "preferences.js"):
            shutil.copy2(ROOT / "tests" / name, work / name)
        run("gjs", "-m", str(work / "lifecycle.js"), env=env)
        if args.preferences:
            run("gjs", "-m", str(work / "preferences.js"), env=env)

        run("gnome-extensions", "pack", "--force", f"--out-dir={work}",
            "--extra-source=README.md", "--extra-source=LICENSE", str(ROOT))
        with zipfile.ZipFile(work / f"{UUID}.shell-extension.zip") as bundle:
            files = set(bundle.namelist())
            for name in ("metadata.json", "extension.js", "prefs.js", "stylesheet.css",
                         "README.md", "LICENSE",
                         "schemas/org.gnome.shell.extensions.transparent-top-bar.gschema.xml"):
                assert name in files, f"Package is missing {name}"
            assert not any(name.startswith(("tests/", "dist/")) for name in files)
            assert json.loads(bundle.read("metadata.json")) == metadata
        if args.dist:
            args.dist.mkdir(parents=True, exist_ok=True)
            shutil.copy2(work / f"{UUID}.shell-extension.zip", args.dist)
    print("PASS: strict schema, conservative metadata, CSS preset values and installable package")


if __name__ == "__main__":
    main()
