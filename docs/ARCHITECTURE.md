# Architecture

Parallax Clock has two parts:

- a GNOME Shell extension for versions 46 to 50, written in TypeScript and compiled by `tsc` to
  the ES modules GNOME Shell loads
- a Python worker that finds the subject of a wallpaper with an ONNX model, run
  as a separate process in a private virtual environment

The extension never loads the model itself. Extensions run inside the GNOME
Shell process, so a slow or crashing model would freeze or kill the desktop.
The worker runs once per new wallpaper, at low CPU priority, and exits.

## Layers on the desktop

```
windows, desktop icons
─────────────────────────────  Main.layoutManager._backgroundGroup
stack (St.Widget, clipped to the primary monitor)
├── ClockLayer      the date, greeting and face
└── ForegroundLayer the subject cutout, painted over the clock
wallpaper actors (GNOME's own)
```

The stack is added to the shell's background group, above the wallpaper actors
and below everything else, and is raised again when GNOME adds wallpaper actors
later. The cutout is the wallpaper at full size with everything but the subject
made transparent. `wallpaperRect()` in `src/lib/geometry.ts` places it where
mutter's `get_texture_area()` paints the wallpaper, including its integer
truncation, and with the same trilinear filtering. The subject's pixels then
land on the wallpaper's own pixels, so no seam shows.

## Source map

```
src
├── extension.ts         enable() and disable(): creates and destroys DepthClock
├── prefs.ts             the preferences window (Style, Clock and Depth pages)
├── stylesheet.css       empty: clock styles are set inline
└── lib
    ├── depthClock.ts    owns the layer stack; reacts to wallpaper, monitor and
    │                    setting changes; picks colors; runs the legibility guard
    ├── clock.ts         ClockLayer: position, size, date line, greeting, and
    │                    the current face
    ├── faces.ts         the face interface, createFace(), and the faces drawn
    │                    with St labels or plain Cairo (classic, mixed weight,
    │                    outline, words, analog)
    ├── canvas.ts        Canvas: measures text with Pango and paints it with
    │                    Cairo (fades, rotated text, rules); column() layout
    ├── canvasFaces.ts   the faces drawn on a Canvas (bold fade, two-tone stack,
    │                    poster, script, tech, split, info line, Roman numerals)
    ├── shapeFaces.ts    the faces drawn as shapes on a Canvas (seven-segment,
    │                    dot matrix, binary, rings, flip cards)
    ├── glyphs.ts        seven-segment and dot-matrix digits, binary, Roman
    │                    numerals
    ├── faceNames.ts     face names and lists, shared with the preferences
    ├── timeFormat.ts    hour, AM/PM and date text
    ├── words.ts         the time in English words, and the part of the day
    ├── foreground.ts    ForegroundLayer: loads and fades the cutout
    ├── segmenter.ts     runs the worker and keeps its results in the cache
    ├── wallpaper.ts     follows the wallpaper settings and the image file
    ├── color.ts         clock and second color from the wallpaper (WCAG)
    ├── geometry.ts      wallpaper placement and grid lookups
    ├── paths.ts         data and cache folders (XDG)
    └── async.ts         promise wrappers for the GIO calls used
worker
├── segment.py           runs the model on one wallpaper, writes PNG + JSON
├── install_backend.py   creates the venv, downloads the model, installs fonts
├── models.json          the models that can be used, with checksums and URLs
└── requirements.txt     onnxruntime, numpy, pillow
```

`faceNames.ts`, `glyphs.ts`, `timeFormat.ts`, `words.ts`, `color.ts` and
`geometry.ts` import nothing from GNOME. The preferences window can import them, because it runs in
a separate GTK process where St and Clutter are not available. The tests in
`tests/js` can import them too, because they run under plain Node.

## From wallpaper to depth

1. `WallpaperWatcher` reads `org.gnome.desktop.background`: the light or dark
   picture, depending on the color scheme, and the picture option. It also
   watches the image file, so a wallpaper rewritten in place is processed again.
2. `Segmenter` builds a cache key from the format version, the model, and the
   image's path, modification time and size. A result already in
   `~/.cache/parallax-clock/` is used at once.
3. Otherwise it runs `worker/segment.py` with the venv's Python. The worker
   lowers its own priority (`os.nice(10)`), gives up after 300 seconds, and
   writes `<key>.png` (the cutout) and then `<key>.json`. The JSON
   holds the image size, the subject's bounds, a 32x32 grid of luminance and
   subject coverage, and the accent hue. The JSON is written last, so its
   presence means the result is complete. The newest 24 results are kept.
4. `DepthClock` places the cutout and, each time the clock moves or changes,
   looks up the grid cells behind the clock:
   - With automatic color on, `pickClockColor()` picks a pale or a deep tint of
     the accent hue by WCAG contrast, and `pickAccentColor()` picks the second
     color on the same side.
   - If the subject would cover more than half of the clock, the legibility
     guard hides the cutout.

Exit code 3 from the worker means the model is missing. The extension then logs
one warning and waits until the preferences install the backend, which bumps the
internal `backend-revision` key.

## Faces

A face implements `ClockFace` in `faces.ts`: an actor, and
`render(time, style)`, which `ClockLayer` calls every minute and after every
setting change. `FaceStyle` holds everything the settings decide: fonts, a size
unit (monitor height × clock size), both colors, alignment, the date pattern,
letter spacing, fade, opacity and a custom greeting.

A face that lays out its own date sets `drawsDate`, so `ClockLayer` hides its
date line. Tech sets `drawsGreeting` for the same reason.

The canvas faces build a `Scene`: texts and lines with positions, colors,
opacity, fade and rotation. `Canvas` measures each text with a Pango layout from
the PangoCairo font map that also paints it, so sizes match. Texts are placed by
their glyph bounds rather than their line boxes, so gaps stay even in any font.
Text is painted as filled outlines (`layout_path()` and `fill()`), not with
`show_layout()`. GJS's cairo has no font options, and `show_layout()` on a
transparent surface would use subpixel antialiasing, with colored fringes.

A scene can also carry a `paint` function, which draws shapes with Cairo before
the lines and texts: segments, dots, rings and cards. A text marked `knockout`
is cut out of what is below it (Cairo's `DEST_OUT` operator) instead of being
painted, which is how flip cards show the wallpaper through their digits.

To add a face:

1. Add its name to `FaceName` in `faceNames.ts`, and to the lists there if it
   stacks digits, ignores the time format or fades.
2. Write the class in `faces.ts`, `canvasFaces.ts` or `shapeFaces.ts`, and add
   it to `createFace()`.
3. Add the nick to the `ClockFace` enum in the schema, and a label to
   `CLOCK_FACES` in `prefs.ts`.

## Settings

All keys are in `schemas/org.gnome.shell.extensions.parallax-clock.gschema.xml`.
One is internal: `backend-revision`. The preferences bump it after installing
the backend, so the shell retries a wallpaper that failed before.

## Build

`scripts/build.sh` compiles `src/` into `dist/`, then copies in the metadata,
stylesheet, schema (compiled for the dev shell), worker and fonts.
`scripts/pack.sh` zips `dist/` the way `gnome-extensions pack` does; the
compiled schema stays out, because `gnome-extensions install` compiles it.

The `@girs` type packages are pinned to one generation (4.0.0-beta.6, matching
GNOME 46) with npm `overrides`, because mixed generations do not type-check.
`src/cogl.d.ts` maps `gi://Cogl` to Cogl 14, the version GNOME Shell 46 loads.
The types stay on GNOME 46 while the extension runs on 46 to 50: the few
APIs that changed since are typed by hand where they are used. GNOME 48
changed `St.ImageContent.set_bytes()` to take the Cogl context first, so
`src/lib/foreground.ts` picks the call by the shell's major version.
