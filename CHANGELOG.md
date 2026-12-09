# Changelog

All notable changes to Parallax Clock. Versions follow
[Semantic Versioning](https://semver.org).

## Unreleased

### Added

- Six faces: seven-segment, dot matrix, binary, rings, flip cards and Roman
  numerals. Seven-segment, dot matrix and flip cards can stack the digits.

- A greeting of your own: the greeting can be off, follow the time of day, or
  show a custom text. The setting replaces the greeting switch, so turn the
  greeting on again after updating.

### Removed

- The full-screen view for dragging and resizing the clock on the desktop
  (Place on desktop). Set the position with the presets and the Horizontal and
  Vertical values, and the size on the Style page.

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
