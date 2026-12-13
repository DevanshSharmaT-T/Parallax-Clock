# Changelog

All notable changes to Parallax Clock. Versions follow
[Semantic Versioning](https://semver.org).

## Unreleased

## 0.2.0 - 2026-12-13

GNOME Shell 47 to 50, as well as 46.

- Supports GNOME Shell 47, 48, 49 and 50 as well as 46. The wallpaper's
  subject loads with the newer image API on GNOME 48 and later.
- `npm run dev` opens the test shell with `--devkit` on GNOME 49 and later.

## 0.1.2 - 2026-12-09

Six new faces, a greeting of your own, and the on-desktop placing view
removed. Still for GNOME Shell 46.

### Faces

- Six faces, eighteen in all:
  - **Seven-segment**: slanted calculator-display digits, with the unlit
    segments showing faintly.
  - **Dot matrix**: digits made of round dots on a 5 by 7 grid, with the
    unlit dots showing faintly.
  - **Binary**: each digit of the time as a column of dots read as a binary
    number from the bottom (1, 2, 4, 8), with the digit written small below.
    Hours are in the clock color, minutes in the second color.
  - **Rings**: the time inside two rings that fill up clockwise, the outer one
    for the minutes and the inner one for the hours of a 12-hour dial. On a
    12-hour clock, AM or PM shows under the time.
  - **Flip cards**: hours and minutes on two solid cards with a slit across,
    the digits cut out so the wallpaper shows through. On a 12-hour clock, AM
    or PM is cut out of the hours card.
  - **Roman numerals**: the hours in large Roman numerals, a short rule, and
    the minutes below in the second color. Zero is written N.
- Stacked digits (hours above minutes) now also work with seven-segment, dot
  matrix and flip cards.
- Seven-segment, dot matrix and binary draw their own digits, so they ignore
  the clock font.
- The face gallery in the README shows all eighteen faces.

### Greeting

- The greeting can be off, follow the time of day (GOOD MORNING, AFTERNOON,
  EVENING or NIGHT), or show a text of your own. Choose Custom on the Clock
  page, type the text, and press Enter or the apply button.
- The tech face always greets; a custom text replaces its own greeting.
- The greeting switch is replaced by this choice. If you had the greeting on,
  turn it on again after updating.

### Removed

- The full-screen view for dragging and resizing the clock on the desktop
  (Place on desktop on the Clock page). Set the position with the presets and
  the Horizontal and Vertical values, and the size on the Style page.

### Settings

For scripts that set the keys with `gsettings`:

- New: `greeting` (`off`, `auto` or `custom`) and `greeting-text`.
- New values of `clock-face`: `segment`, `dots`, `binary`, `rings`, `flip`
  and `roman`.
- Removed: `show-greeting` and the internal `edit-mode`.

## 0.1.0 - 2026-12-09

The first release, for GNOME Shell 46.

### Depth effect

- A large clock above the wallpaper and below windows and desktop icons, with
  the wallpaper's subject drawn in front of it.
- The subject is found on your computer by the BRIA RMBG-1.4 model, run with
  ONNX Runtime in a separate, low-priority Python process. Results are cached
  per wallpaper.
- Follows wallpaper changes, light and dark wallpapers, and an image file
  rewritten in place.
- Automatic colors: a readable tint of the wallpaper for the clock, and a
  stronger tint as the second color.
- The legibility guard shows the whole clock when the subject would hide more
  than half of it.

### Faces

- Twelve faces: classic, mixed weight, outline, words, analog, bold fade,
  two-tone stack, poster, script, tech, split and info line.
- Stacked digits (hours above minutes) for the classic, mixed weight and
  outline faces.

### Layout and style

- Left, center or right alignment.
- The date above or below the time, or hidden, in a pattern you choose.
- An optional greeting: GOOD MORNING, AFTERNOON, EVENING or NIGHT.
- Position presets, and a full-screen view to drag and resize the clock on the
  desktop.
- A clock font and a font for small text; a clock color and a second color.
- Size, opacity, and fine tuning of the time's letter spacing, fade and
  opacity.

### Setup

- The preferences install the AI backend with one click: a private Python
  environment, the model (checked against its SHA-256 checksum) and the clock
  fonts.
- `install.sh` and `uninstall.sh` for installing from a checkout.
