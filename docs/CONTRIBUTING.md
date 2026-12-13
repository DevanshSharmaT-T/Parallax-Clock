# Contributing

## Branches

| Branch | Holds | Changes arrive by |
|---|---|---|
| `develop` | day-to-day work | commits |
| `package/releases` | what is released; each push can publish a release | merging `develop` |
| `master` | the latest released version | merging `package/releases` after a release |

## Setting up

You need GNOME Shell 46 to 50, Node.js 18 or newer with npm, `glib-compile-schemas`
(package `libglib2.0-bin` on Debian and Ubuntu) and Python 3.10 or newer with
`venv`.

```sh
git clone https://github.com/DevanshSharmaT-T/Parallax-Clock.git
cd Parallax-Clock
npm install
npm run check    # tsc --noEmit and eslint
npm test         # build, then the JavaScript tests
npm run dev      # a test GNOME Shell in a window, see below
```

The JavaScript tests in `tests/js` import the compiled GNOME-free modules from
`dist/lib` and run under plain Node.

### A backend for development

Install a separate backend under `.dev/`, so your own installation stays
untouched:

```sh
XDG_DATA_HOME=$PWD/.dev/data python3 worker/install_backend.py install
venv=.dev/data/parallax-clock/venv
$venv/bin/python -m pip install pytest
PARALLAX_CLOCK_MODELS_DIR=.dev/data/parallax-clock/models $venv/bin/python -m pytest tests/worker
```

Without `PARALLAX_CLOCK_MODELS_DIR`, the test that runs the real model is
skipped.

### The dev shell

`scripts/dev-shell.sh` (`npm run dev`) runs a separate GNOME Shell with only
this extension enabled:

- Its settings, data and cache live under `.dev/`.
- It runs on its own Wayland display, `parallax-clock-dev`, and on a private
  session bus, so your session is untouched. Windows it starts, such as the
  preferences, open inside it.
- It loads the extension from `dist/`, so run `npm run build` after each
  change.
- The extension's settings are reset on every run.

```sh
npm run dev                                 # nested shell in a window
scripts/dev-shell.sh --screenshot shot.png  # headless: save a screenshot, then exit
WALLPAPER=~/Pictures/photo.jpg CLOCK_KEYS="clock-face='poster' clock-y=0.3" npm run dev
```

`CLOCK_KEYS` is split on spaces, so it cannot hold a value with a space in it,
such as a font name. Set such values from `AFTER_START`:

```sh
AFTER_START="gsettings --schemadir dist/schemas set org.gnome.shell.extensions.parallax-clock small-font 'Ubuntu Light'" \
    scripts/dev-shell.sh --screenshot shot.png
```

The other variables (`SHELL_MODE`, `WAIT_SECONDS`) are described at the top of
the script. Extension messages go to the GNOME Shell log:
`journalctl -f -o cat /usr/bin/gnome-shell`.

## Commits

Keep commits small, one change each, with a message of the form
`Category: Subject`:

| Category | For |
|---|---|
| `New:` | a feature |
| `Update:` | a change to an existing feature, a refactor, a dependency |
| `Fix:` | a bug fix |
| `Docs:` | documentation only |
| `Removed:` | removing a feature or file |

Add a body only when the change needs explaining. Before committing, run
`npm run check` and `npm test`. For a visible change, also check it in the dev
shell.

Add user-visible changes to the `Unreleased` section of
[CHANGELOG.md](../CHANGELOG.md).

## Releasing

A release is a GitHub release `v<version>` with the extension zip attached.
`.github/workflows/release.yml` makes it when `package/releases` is pushed.

1. On `develop`, set the version in both files:
   - `version-name` in `metadata.json`
   - `package.json` and `package-lock.json`:
     `npm version <version> --no-git-tag-version`
2. In `CHANGELOG.md`, rename `Unreleased` to `<version> - <date>` and add an
   empty `Unreleased` section above it.
3. Commit (`Update: Version bumped for the release`) and push `develop`.
4. Merge into `package/releases` and push it:

   ```sh
   git switch package/releases
   git merge develop
   git push Github package/releases
   ```

   The workflow checks that the two version numbers match and that no
   `v<version>` tag exists yet. It then runs the checks and tests, builds the
   zip, and creates the release, with the version's CHANGELOG section as its
   notes. If the tag already exists, the push publishes nothing.
5. Merge the release into `master`:

   ```sh
   git switch master
   git merge package/releases
   git push Github master
   git switch develop
   ```

To publish on extensions.gnome.org as well, read its
[review guidelines](https://gjs.guide/extensions/review-guidelines/review-guidelines.html),
then upload the zip from the release at <https://extensions.gnome.org/upload/>.

## Supporting a new GNOME Shell version

1. Add the version to `shell-version` in `metadata.json`.
2. Check the APIs that changed between versions, in particular
   `St.ImageContent.set_bytes()` in `src/lib/foreground.ts`, whose arguments
   changed in GNOME 47.
3. Update the `@girs` packages and the `overrides` in `package.json` to the
   generation that matches.
