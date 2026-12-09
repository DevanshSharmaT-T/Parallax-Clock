#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Find the subject of a wallpaper for Parallax Clock.

Writes up to two files for --output PATH.png:

  PATH.png   the wallpaper at full size with everything except the subject
             made transparent; only written when a subject is found
  PATH.json  image size, subject bounds, a coarse grid of luminance and
             subject coverage, and the dominant accent color

The JSON is written last, so its presence means the result is complete.
"""

import argparse
import json
import os
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image

# Keep in sync with FORMAT_VERSION and EXIT_MODEL_MISSING in src/lib/segmenter.ts.
FORMAT_VERSION = 1
EXIT_BAD_INPUT = 2
EXIT_MODEL_MISSING = 3

GRID = 32
# Ramp from model probability to alpha. Removes the faint halo the model
# leaves around subjects while keeping soft edges.
ALPHA_LOW = 0.25
ALPHA_HIGH = 0.75
# Leftover temporary files older than this are removed when pruning.
STALE_TEMP_SECONDS = 3600

REGISTRY = Path(__file__).with_name('models.json')


def load_model_spec(name):
    models = json.loads(REGISTRY.read_text())['models']
    if name not in models:
        fail(EXIT_MODEL_MISSING, f'unknown model {name!r}; known: {", ".join(models)}')
    return models[name]


def predict_mask(spec, model_path, image):
    """Returns the subject mask as an 8-bit image the size of `image`."""
    import onnxruntime as ort  # Slow to import; only needed here.

    options = ort.SessionOptions()
    options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    session = ort.InferenceSession(str(model_path), options, providers=['CPUExecutionProvider'])

    width, height = spec['input_size']
    pixels = np.asarray(image.resize((width, height), Image.Resampling.BILINEAR), dtype=np.float32) / 255.0
    pixels = (pixels - np.float32(spec['mean'])) / np.float32(spec['std'])
    output = session.run(None, {session.get_inputs()[0].name: pixels.transpose(2, 0, 1)[np.newaxis]})[0]

    probability = output.reshape(output.shape[-2:])
    if spec['output'] == 'logits':
        probability = 1.0 / (1.0 + np.exp(-probability))
    alpha = np.clip((probability - ALPHA_LOW) / (ALPHA_HIGH - ALPHA_LOW), 0.0, 1.0)
    mask = Image.fromarray(np.round(alpha * 255).astype(np.uint8))
    return mask.resize(image.size, Image.Resampling.BILINEAR)


def linear_luminance(rgb):
    """WCAG relative luminance of sRGB values in 0..1, last axis RGB."""
    linear = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    return linear @ np.float32([0.2126, 0.7152, 0.0722])


def grid_means(values):
    rows, cols = values.shape
    return values.reshape(GRID, rows // GRID, GRID, cols // GRID).mean(axis=(1, 3))


def grid_statistics(image, mask):
    """Per-cell luminance and subject coverage over a GRID x GRID split of the image."""
    # 8x8 samples per cell are plenty for means and keep huge images cheap.
    size = (GRID * 8, GRID * 8)
    rgb = np.asarray(image.resize(size, Image.Resampling.BOX), dtype=np.float32) / 255.0
    coverage = np.asarray(mask.resize(size, Image.Resampling.BOX), dtype=np.float32) / 255.0
    return {
        'cols': GRID,
        'rows': GRID,
        'luminance': rounded(grid_means(linear_luminance(rgb))),
        'foreground': rounded(grid_means(coverage)),
    }


def rounded(values):
    return [round(float(v), 4) for v in values.ravel()]


def accent_color(image):
    """Dominant vivid hue as HSL hue and saturation (0..1), or None for muted images."""
    rgb = np.asarray(image.resize((64, 64), Image.Resampling.BOX), dtype=np.float32).reshape(-1, 3) / 255.0
    high = rgb.max(axis=1)
    low = rgb.min(axis=1)
    chroma = high - low
    lightness = (high + low) / 2
    with np.errstate(divide='ignore', invalid='ignore'):
        saturation = np.where(chroma > 0, chroma / (1 - np.abs(2 * lightness - 1)), 0.0).clip(0, 1)

    vivid = (lightness > 0.2) & (lightness < 0.8) & (saturation > 0.2)
    if vivid.sum() < len(rgb) // 100:
        return None
    hue = hsl_hue(rgb[vivid], high[vivid], chroma[vivid])
    weight = saturation[vivid]

    # Peak of a saturation-weighted hue histogram, then a circular mean around it.
    bins = (hue * 36).astype(int) % 36
    histogram = np.bincount(bins, weights=weight, minlength=36)
    peak = int(np.argmax(histogram + np.roll(histogram, 1) + np.roll(histogram, -1)))
    near = np.abs((bins - peak + 18) % 36 - 18) <= 1
    angle = hue[near] * 2 * np.pi
    mean = np.arctan2((np.sin(angle) * weight[near]).sum(), (np.cos(angle) * weight[near]).sum())
    return {
        'h': round(float(mean / (2 * np.pi) % 1.0), 4),
        's': round(float(np.median(weight[near])), 4),
    }


def hsl_hue(rgb, high, chroma):
    r, g, b = rgb.T
    hue = np.zeros_like(high)
    red = high == r
    green = (high == g) & ~red
    blue = ~red & ~green
    hue[red] = ((g - b)[red] / chroma[red]) % 6
    hue[green] = (b - r)[green] / chroma[green] + 2
    hue[blue] = (r - g)[blue] / chroma[blue] + 4
    return hue / 6


def write_atomic(path, data):
    temporary = path.with_name(path.name + '.tmp')
    temporary.write_bytes(data)
    os.replace(temporary, path)


def png_bytes(pixels):
    from io import BytesIO

    buffer = BytesIO()
    Image.fromarray(pixels).save(buffer, format='PNG', compress_level=1)
    return buffer.getvalue()


def prune(directory, keep):
    """Keeps the `keep` newest results and removes abandoned temporary files."""
    results = sorted(directory.glob('*.json'), key=lambda p: p.stat().st_mtime, reverse=True)
    for stale in results[keep:]:
        stale.with_suffix('.png').unlink(missing_ok=True)
        stale.unlink(missing_ok=True)
    now = time.time()
    for temporary in directory.glob('*.tmp'):
        if now - temporary.stat().st_mtime > STALE_TEMP_SECONDS:
            temporary.unlink(missing_ok=True)


def fail(code, message):
    print(f'parallax-clock worker: {message}', file=sys.stderr)
    sys.exit(code)


def run(args):
    spec = load_model_spec(args.model)
    model_path = Path(args.models_dir) / spec['file']
    if not model_path.is_file():
        fail(EXIT_MODEL_MISSING, f'model {args.model} is not installed at {model_path}')

    try:
        image = Image.open(args.input)
        image.load()
    except (OSError, Image.DecompressionBombError) as error:
        fail(EXIT_BAD_INPUT, f'cannot read {args.input}: {error}')
    # No EXIF rotation: GNOME paints the stored pixels as they are.
    image = image.convert('RGB')

    started = time.monotonic()
    mask = predict_mask(spec, model_path, image)
    bounds = mask.getbbox()

    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    if bounds:
        cutout = np.dstack([np.asarray(image), np.asarray(mask)])
        cutout[cutout[..., 3] == 0] = 0  # Fully transparent pixels compress to almost nothing.
        write_atomic(output, png_bytes(cutout))

    result = {
        'version': FORMAT_VERSION,
        'model': args.model,
        'source': {'width': image.width, 'height': image.height},
        'subject': None if bounds is None else {
            'x': bounds[0],
            'y': bounds[1],
            'width': bounds[2] - bounds[0],
            'height': bounds[3] - bounds[1],
        },
        'grid': grid_statistics(image, mask),
        'accent': accent_color(image),
        'seconds': round(time.monotonic() - started, 2),
    }
    write_atomic(output.with_suffix('.json'), json.dumps(result).encode())
    if args.cache_keep:
        prune(output.parent, args.cache_keep)
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    parser.add_argument('--model', required=True, help='model name from models.json')
    parser.add_argument('--models-dir', required=True, help='directory holding the model files')
    parser.add_argument('--input', required=True, help='wallpaper image')
    parser.add_argument('--output', required=True, help='cutout PNG path; the JSON goes next to it')
    parser.add_argument('--cache-keep', type=int, default=0,
                        help='prune the output directory to this many results (0 keeps all)')
    args = parser.parse_args(argv)

    try:
        os.nice(10)  # Stay out of the desktop's way while the model runs.
    except OSError:
        pass
    result = run(args)
    print(json.dumps({key: result[key] for key in ('source', 'subject', 'accent', 'seconds')}))


if __name__ == '__main__':
    main()
