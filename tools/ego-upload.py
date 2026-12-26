#!/usr/bin/env python3
"""Upload an extension zip to extensions.gnome.org via its official REST API.

Credentials come from EGO_USERNAME / EGO_PASSWORD. Every upload is still
reviewed manually by extensions.gnome.org staff.
"""

import json
import os
from pathlib import Path
import sys
import urllib.error
import urllib.request
import uuid

API = os.environ.get("EGO_API", "https://extensions.gnome.org/api/v1")


class ApiError(Exception):
    pass


def post(path, data, headers):
    req = urllib.request.Request(f"{API}{path}", data=data, method="POST", headers={
        "User-Agent": "transparent-top-bar-release", "Accept": "application/json", **headers})
    try:
        with urllib.request.urlopen(req, timeout=120) as response:
            body = response.read()
            return json.loads(body) if body else {}
    except urllib.error.HTTPError as error:
        detail = error.read().decode(errors="replace")[:1000]
        raise ApiError(f"POST {path} failed: HTTP {error.code}: {detail}") from None


def multipart(fields, file_field, file_path):
    boundary = uuid.uuid4().hex
    parts = [f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode()
             for name, value in fields.items()]
    parts.append((f'--{boundary}\r\nContent-Disposition: form-data; name="{file_field}"; '
                  f'filename="{file_path.name}"\r\nContent-Type: application/zip\r\n\r\n').encode())
    parts.append(file_path.read_bytes())
    parts.append(f"\r\n--{boundary}--\r\n".encode())
    return b"".join(parts), f"multipart/form-data; boundary={boundary}"


def main():
    if len(sys.argv) != 2:
        sys.exit("usage: ego-upload.py EXTENSION.shell-extension.zip")
    bundle = Path(sys.argv[1])
    username, password = os.environ.get("EGO_USERNAME"), os.environ.get("EGO_PASSWORD")
    if not username or not password:
        sys.exit("EGO_USERNAME and EGO_PASSWORD must be set")

    try:
        login = post("/accounts/login/", json.dumps({"login": username, "password": password}).encode(),
                     {"Content-Type": "application/json"})
    except ApiError as error:
        sys.exit(str(error))
    token = login.get("token")
    if not token:
        sys.exit("Login response did not include a token")
    auth = {"Authorization": f"Token {token}"}

    try:
        body, content_type = multipart({"shell_license_compliant": "true", "tos_compliant": "true"},
                                       "source", bundle)
        result = post("/extensions", body, {**auth, "Content-Type": content_type})
        print(f"Uploaded {bundle.name} for review: {json.dumps(result)}")
    except ApiError as error:
        sys.exit(str(error))
    finally:
        try:
            post("/accounts/logout/", b"{}", {**auth, "Content-Type": "application/json"})
        except ApiError:
            pass


if __name__ == "__main__":
    main()
