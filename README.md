# Parallax Clock

A large clock that sits behind the subject of your wallpaper, like the iOS
depth effect, for GNOME Shell 46 to 50. A local AI model finds the subject on your
computer; nothing is uploaded.

![The stacked clock, 20 above 42, with the numbat's head in front of the minutes](assets/screenshot-stacked.jpg)

## How it works

- The extension adds a layer stack to GNOME Shell's background, just above the
  wallpaper and below windows and desktop icons. The stack holds the clock and,
  above it, a cutout of the wallpaper's subject.
- When the wallpaper changes, `worker/segment.py` runs once at low CPU priority,
  using the backend's private Python environment. It runs the BRIA RMBG-1.4
  model on the CPU with ONNX Runtime at 1024x1024 and writes two files to
  `~/.cache/parallax-clock/`:
  - a full-size PNG of the wallpaper with everything but the subject made
    transparent
  - a JSON file with the image size, the subject's bounds, a 32x32 grid of
    luminance and subject coverage, and the wallpaper's accent hue
- Results are keyed by the image's path, modification time and size, and by the
  model, so each wallpaper is processed once. The newest 24 results are kept.
- The cutout is placed exactly where GNOME paints the wallpaper, so the subject
  covers its own pixels and no seam shows.
- With automatic color on, the clock gets a pale or a deep tint of the
  wallpaper's accent hue, chosen by its WCAG contrast with the part of the
  wallpaper behind the clock. The pale tint wins unless the deep one reads
  clearly better.
- The legibility guard shows the whole clock when the subject would cover more
  than 50% of it.

![The clock 20:42 behind the buttes of Monument Valley](assets/screenshot-inline.jpg)

## Requirements

- GNOME Shell 46 to 50, for example on Ubuntu 24.04 LTS or newer, or Fedora 40
  or newer.
- Python 3.10 or newer with the `venv` module. On Debian and Ubuntu, install it
  with `sudo apt install python3-venv`.
- For the AI backend: about 400 MB of disk space, and an internet connection
  during setup to download about 60 MB of Python packages and the 176 MB model.
- To build from source: Node.js 18 or newer with npm, and `glib-compile-schemas`.

## Install

### From a release

1. Download `parallax-clock@devanshsharmat-t.github.io.shell-extension.zip`
   from the latest release on the
   [Releases page](https://github.com/DevanshSharmaT-T/Parallax-Clock/releases).
2. Install it:

   ```sh
   gnome-extensions install --force parallax-clock@devanshsharmat-t.github.io.shell-extension.zip
   ```

3. Log out and back in, then enable the extension:

   ```sh
   gnome-extensions enable parallax-clock@devanshsharmat-t.github.io
   ```

4. Set up the AI backend: open the preferences, go to the Depth page and click
   Install under AI backend (see below for what it installs).

### With the install script

```sh
git clone https://github.com/DevanshSharmaT-T/Parallax-Clock.git
cd Parallax-Clock
./install.sh
```

The script checks the GNOME Shell and Python versions. It builds the extension
zip if the zip is missing or older than the sources (this runs `npm ci`),
installs the zip with `gnome-extensions install`, then sets up the AI backend.
After it finishes:

1. Log out and back in. On X11 you can restart GNOME Shell instead: press
   Alt+F2, type `r`, press Enter.
2. Enable the extension:

   ```sh
   gnome-extensions enable parallax-clock@devanshsharmat-t.github.io
   ```

### From a source zip

```sh
npm ci
npm run pack
gnome-extensions install --force build/parallax-clock@devanshsharmat-t.github.io.shell-extension.zip
```

Install the zip with `gnome-extensions install` rather than unpacking it by
hand: the tool also compiles the settings schema. Log out and back in, then
enable the extension.

Then set up the AI backend: open the preferences, go to the Depth page and click
Install under AI backend. The extension starts using the backend as soon as the
install finishes. The button runs the same installer as this command:

```sh
python3 ~/.local/share/gnome-shell/extensions/parallax-clock@devanshsharmat-t.github.io/worker/install_backend.py install
```

The command works too, but if the extension is already running, the clock only
picks up the backend at the next wallpaper change or login.

The installer:

- creates a virtual environment in `~/.local/share/parallax-clock/venv` and
  installs `worker/requirements.txt` into it
- downloads the model to `~/.local/share/parallax-clock/models/` and checks its
  SHA-256 checksum
- installs the clock fonts (Antonio, Dancing Script and Orbitron) to
  `~/.local/share/fonts/parallax-clock/`, skipping any that are already
  installed

These paths follow `XDG_DATA_HOME` when it is set. Run `install_backend.py
status` to see what is missing.

Without the backend the clock still shows, in the color set in the preferences,
but nothing is drawn in front of it.

### Uninstall

```sh
./uninstall.sh
```

The script asks first; `-y` skips the question. It removes the extension, its
settings, the AI backend, the cache, and the fonts the backend installed.

## Usage

Open the preferences from the Extensions app or with
`gnome-extensions prefs parallax-clock@devanshsharmat-t.github.io`.

**Style page**: the face, stacked digits (hours above minutes), left, center
or right alignment, the clock font and a font for small text such as the date,
color from the wallpaper or two colors you choose, size (30% to 300%) and
opacity. Fine tuning sets the letter spacing, fade and opacity of the time.

The faces are:

![All eighteen faces on the same wallpaper](assets/faces.jpg)

- **Classic**: bold digits.
- **Mixed weight**: thin hours and bold minutes.
- **Outline**: hollow digits; only the outline of each digit is drawn.
- **Words**: the time spelled out on a 12-hour clock, such as EIGHT above
  FORTY-TWO.
- **Analog**: a dial with hour marks and two hands.
- **Bold fade**: a small letter-spaced date above a heavy time that fades
  towards its bottom.
- **Two-tone stack**: hours above minutes in two colors, crossed like a
  checkerboard.
- **Poster**: a giant fading day number with the month across it, the time
  below and the weekday running up the side.
- **Script**: a thin faded time with the weekday handwritten across it and a
  spaced date line below. Uses Dancing Script.
- **Tech**: a greeting, a big weekday in Orbitron and the date and time,
  between two thin rules.
- **Split**: a big time with the weekday, date and AM or PM beside it.
- **Info line**: a big time over one line such as AM | Thursday | 8 December
  2026.
- **Seven-segment**: slanted calculator-display digits, with the unlit
  segments showing faintly.
- **Dot matrix**: digits made of round dots on a 5 by 7 grid, with the unlit
  dots showing faintly.
- **Binary**: each digit of the time as a column of dots read as a binary
  number from the bottom (1, 2, 4, 8), with the digit written small below it.
  Hours are in the clock color, minutes in the second color.
- **Rings**: the time inside two rings that fill up clockwise: the outer one
  over the hour for the minutes, the inner one over 12 hours.
- **Flip cards**: hours and minutes on two solid cards with a slit across, the
  digits cut out so the wallpaper shows through them.
- **Roman numerals**: the hours in large Roman numerals, a short rule, and the
  minutes below. Zero, which Roman numerals lack, is written N.

Notes on the faces:

- Stacked digits apply to the classic, mixed weight, outline, seven-segment,
  dot matrix and flip cards faces.
- Words and analog ignore the time format.
- Analog, seven-segment, dot matrix and binary ignore the clock font.
- The second color is used by two-tone stack, poster, script, tech, split, info
  line, binary, rings, Roman numerals and the greeting. With color from the wallpaper on, it is a stronger
  tint of the wallpaper's hue.
- The fade setting applies to bold fade and poster.
- Poster and split are laid out left to right and ignore the alignment
  setting.
- Faces from bold fade on lay out their own date: putting the date above or
  below the time does not move it, but hiding the date does hide it.

**Clock page**: time format (follow system, 12-hour or 24-hour), the date
above or below the time or hidden, the date format, the greeting and the
position. Position presets put the clock at the top left, top center, center
or bottom left in one click.

The greeting sits above the clock in the second color. It can be off, follow
the time of day (GOOD MORNING, AFTERNOON, EVENING or NIGHT), or show a text of
your own: choose Custom, type the text and press Enter or the apply button. The
tech face always greets; a custom text replaces its own greeting.

The date format offers common patterns, or a pattern of your own in GLib's
[`g_date_time_format()`](https://docs.gtk.org/glib/method.DateTime.format.html)
codes, such as `%a %-d %b` for Tue 8 Dec. Face default lets each face use its
own pattern. Poster, tech and split show the date in parts and ignore it.

**Depth page**: whether the subject is drawn in front of the clock, the
legibility guard, the AI backend status with its Install button, and a button
that clears cached results.

## Development

See [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) for the commit style and the
release steps, and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the
code fits together. Changes per version are in [CHANGELOG.md](CHANGELOG.md).

```sh
npm install
npm run build    # compile src/ into dist/ and assemble the extension
npm run check    # tsc --noEmit and eslint
npm test         # build, then run tests/js with node --test
npm run pack     # build/parallax-clock@devanshsharmat-t.github.io.shell-extension.zip
npm run dev      # scripts/dev-shell.sh: a test GNOME Shell in a window
```

The worker tests need the backend's Python. A separate backend under `.dev/`
keeps your own installation clean:

```sh
XDG_DATA_HOME=$PWD/.dev/data python3 worker/install_backend.py install
venv=.dev/data/parallax-clock/venv
$venv/bin/python -m pip install pytest
PARALLAX_CLOCK_MODELS_DIR=.dev/data/parallax-clock/models $venv/bin/python -m pytest tests/worker
```

Without `PARALLAX_CLOCK_MODELS_DIR`, the test that runs the real model is
skipped.

`scripts/dev-shell.sh` (or `npm run dev`) runs a separate GNOME Shell with only
this extension enabled. Its settings, data and cache live under `.dev/`, and it runs on its
own Wayland display, so your session is untouched. Windows it starts, such as
the preferences, open inside it. The extension's settings are reset on every
run. It loads the extension from `dist/` and the backend from
`.dev/data/parallax-clock`, so run `npm run build` after each change.

```sh
npm run dev                                 # nested shell in a window
scripts/dev-shell.sh --screenshot shot.png  # headless: save a screenshot, then exit
WALLPAPER=~/Pictures/photo.jpg CLOCK_KEYS="clock-y=0.1 stack-digits=true" npm run dev
```

Environment variables:

- `WALLPAPER`: the image to show (default: a stock Ubuntu wallpaper).
- `CLOCK_KEYS`: extension settings to apply after the reset.
- `SHELL_MODE`: the session mode (default `user`; `ubuntu` adds the dock and
  desktop icons).
- `AFTER_START`: shell commands to run once the desktop shows (screenshot mode
  only).
- `WAIT_SECONDS`: extra seconds to wait before the screenshot (default 3).

Extension messages go to the GNOME Shell log:

```sh
journalctl -f -o cat /usr/bin/gnome-shell
```

## Model license

The default model, BRIA RMBG-1.4, is licensed for non-commercial use only. Read
its [model card](https://huggingface.co/briaai/RMBG-1.4) before any commercial
use. The model is not part of this repository: the installer downloads it from
Hugging Face, and it keeps its own license, separate from this project's GPL.
The preferences show the model's license next to the backend status.

Models are listed in `worker/models.json`, so a model with a permissive license
can be added there.

## Privacy

Everything runs on your computer, and wallpapers are never uploaded. The only
network access is during backend setup:

- pip downloads the Python packages from PyPI.
- The installer downloads the model from Hugging Face and checks its SHA-256
  checksum. If Hugging Face cannot be reached, it tries the hf-mirror.com
  mirror.

The cache in `~/.cache/parallax-clock/` holds a full-size cutout of the subject
of each recent wallpaper. Clear it from the Depth page, or delete the folder.

## Limitations

- GNOME Shell 46 to 50 is supported. Newer versions are added once tested.
- The clock shows on the primary monitor only.
- The depth effect and wallpaper colors need the wallpaper's picture option to
  be zoom (GNOME's default), scaled, stretched or spanned. With centered, tiled
  or no picture, or with an XML slideshow, the clock shows in its set color
  with nothing in front.
- For a new 4K wallpaper, the worker takes about 4 to 6 seconds and up to about
  1 GB of RAM on a 4-core laptop CPU, then exits. The subject fades in when it
  is done. Wallpapers that were processed before load from the cache at once.
- How well the subject is found depends on the model and the wallpaper.

## Third-party components

These keep their own licenses, which require the notices below.

- Fonts in `fonts/`, each under the SIL Open Font License 1.1 with its
  copyright notice in the file next to it: Antonio (`fonts/OFL.txt`), Dancing
  Script (`fonts/DancingScript-OFL.txt`) and Orbitron
  (`fonts/Orbitron-OFL.txt`).
- The subject model, BRIA RMBG-1.4, is downloaded by the installer and is not
  part of this repository; see Model license. It runs with ONNX Runtime, NumPy
  and Pillow.
- The wallpapers in the screenshots in `assets/` come from Ubuntu's wallpaper
  collection under CC BY-SA 4.0: "Little numbat boy" by azskalt and "Monument
  valley" by OrbiteLambda. The screenshots are shared under the same license.

## License

GPL-3.0-or-later; see `LICENSE`. The fonts in `fonts/` are under the SIL Open
Font License 1.1, the screenshots in `assets/` are under CC BY-SA 4.0, and the model
has its own license (see Model license).
