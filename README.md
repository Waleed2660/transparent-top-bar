<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.png">
    <img src="docs/banner-light.png" alt="Transparent Top Bar" width="520">
  </picture>
</h1>

<p align="center">
  A lightweight GNOME Shell extension that makes the top bar transparent, with an optional
  <b>adaptive mode</b> that turns it solid when a window touches it.
</p>

Built for **Ubuntu 26.04 / GNOME Shell 50**. No dependencies, no blur, no polling.

![Transparent top bar on Ubuntu 26.04](docs/screenshot.jpg)

## Features

- **Fully transparent** top bar by default, including in the overview
- **Custom tint**: choose any color and opacity (0–100%)
- **Adaptive mode**: solid when a window touches the bar, such as a maximized window,
  and transparent on an empty desktop
- **Text and icon shadow** for readability on bright wallpapers
- **Smooth fades** with an adjustable duration
- **Reset All** restores this extension's defaults
- **Clean disable**: the top bar returns exactly to its original look

## Install

From source:

```sh
git clone https://github.com/Waleed2660/transparent-top-bar.git
cd transparent-top-bar
gnome-extensions pack --force --extra-source=LICENSE .
gnome-extensions install --force transparent-top-bar@waleed2660.github.io.shell-extension.zip
```

Log out and back in (required on Wayland), then enable it:

```sh
gnome-extensions enable transparent-top-bar@waleed2660.github.io
```

## Settings

Open **Extensions → Transparent Top Bar → ⚙**, or run:

```sh
gnome-extensions prefs transparent-top-bar@waleed2660.github.io
```

| Page | Setting | Default |
|---|---|---|
| Appearance | Color | Black |
| Appearance | Opacity | 0% (fully transparent) |
| Appearance | Text and icon shadow | Off |
| Behavior | Adaptive mode | Off |
| Behavior | Opacity with a window | 100% |
| Behavior | Fade duration | 250 ms |

Changes apply instantly. After updating the extension, log out and back in to load the new
version.

## Compatibility

GNOME Shell **50** only. Other versions are not declared until they have been tested.
Other extensions that also style the top bar background may conflict.

## Development

```sh
python3 tests/run.py --preferences
```

The tests use only Python, GJS and the GLib tools shipped with GNOME. They check the
lifecycle with mocked Shell objects, the real GTK/libadwaita settings window, the
settings schema and the packaged bundle. Your desktop settings are not touched.

### Releasing

Releases use [semantic versioning](https://semver.org) (`MAJOR.MINOR.PATCH`).

1. In `metadata.json`, set `version-name` to the new semantic version and increase the
   whole-number `version` by one.
2. Commit, tag and push:

   ```sh
   git tag v1.0.1 && git push origin main v1.0.1
   ```

The **Release** workflow tests and packages the extension, then publishes a GitHub release
with the zip. If the `EGO_USERNAME` and `EGO_PASSWORD` repository secrets are set, it also
uploads the zip to [extensions.gnome.org](https://extensions.gnome.org) for review.

## License

[MIT](LICENSE)
