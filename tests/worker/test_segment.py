# SPDX-License-Identifier: GPL-3.0-or-later
"""Tests for worker/segment.py.

Run with the backend's Python, e.g.
    ~/.local/share/parallax-clock/venv/bin/python -m pytest tests/worker
Set PARALLAX_CLOCK_MODELS_DIR to also run the real model.
"""

import json
import os
import sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'worker'))
import segment  # noqa: E402

MODELS_DIR = os.environ.get('PARALLAX_CLOCK_MODELS_DIR')


def solid(width, height, color):
    return Image.new('RGB', (width, height), color)


def square_mask(width, height, box):
    mask = Image.new('L', (width, height), 0)
    mask.paste(255, box)
    return mask


def test_grid_statistics_measure_luminance_and_coverage():
    image = solid(640, 320, (255, 255, 255))
    image.paste((0, 0, 0), (0, 0, 320, 320))
    mask = square_mask(640, 320, (320, 0, 640, 320))

    grid = segment.grid_statistics(image, mask)

    luminance = np.array(grid['luminance']).reshape(grid['rows'], grid['cols'])
    coverage = np.array(grid['foreground']).reshape(grid['rows'], grid['cols'])
    assert luminance[:, :15].max() < 0.01
    assert luminance[:, 17:].min() > 0.99
    assert coverage[:, :15].max() == 0
    assert coverage[:, 17:].min() == 1


def test_accent_finds_dominant_hue():
    image = solid(400, 400, (200, 40, 40))
    image.paste((40, 40, 200), (0, 0, 100, 400))

    accent = segment.accent_color(image)

    assert accent is not None
    assert min(accent['h'], 1 - accent['h']) < 0.02  # red wraps around 0
    assert accent['s'] > 0.5


def test_accent_is_none_for_gray_images():
    assert segment.accent_color(solid(300, 200, (128, 128, 128))) is None


def run_with_fake_model(tmp_path, monkeypatch, image, mask, *extra):
    models = tmp_path / 'models'
    models.mkdir()
    (models / 'rmbg-1.4.onnx').write_bytes(b'')
    source = tmp_path / 'wallpaper.png'
    image.save(source)
    monkeypatch.setattr(segment, 'predict_mask', lambda spec, path, img: mask)
    output = tmp_path / 'cache' / 'result.png'
    segment.main(['--model', 'rmbg-1.4', '--models-dir', str(models),
                  '--input', str(source), '--output', str(output), *extra])
    return output


def test_cutout_keeps_only_the_subject(tmp_path, monkeypatch):
    image = solid(300, 200, (10, 120, 30))
    output = run_with_fake_model(tmp_path, monkeypatch, image, square_mask(300, 200, (100, 50, 200, 150)))

    result = json.loads(output.with_suffix('.json').read_text())
    assert result['version'] == segment.FORMAT_VERSION
    assert result['source'] == {'width': 300, 'height': 200}
    assert result['subject'] == {'x': 100, 'y': 50, 'width': 100, 'height': 100}

    cutout = np.asarray(Image.open(output))
    assert cutout.shape == (200, 300, 4)
    assert (cutout[120, 150] == [10, 120, 30, 255]).all()
    assert (cutout[10, 10] == 0).all()


def test_no_subject_writes_only_json(tmp_path, monkeypatch):
    output = run_with_fake_model(tmp_path, monkeypatch, solid(64, 64, (0, 0, 0)), Image.new('L', (64, 64), 0))

    assert not output.exists()
    assert json.loads(output.with_suffix('.json').read_text())['subject'] is None


def test_cache_is_pruned(tmp_path, monkeypatch):
    cache = tmp_path / 'cache'
    cache.mkdir()
    for index in range(5):
        (cache / f'old{index}.json').write_text('{}')
        (cache / f'old{index}.png').write_bytes(b'')
        os.utime(cache / f'old{index}.json', (index, index))

    run_with_fake_model(tmp_path, monkeypatch, solid(64, 64, (0, 0, 0)),
                        square_mask(64, 64, (0, 0, 8, 8)), '--cache-keep', '3')

    assert sorted(p.name for p in cache.glob('*.json')) == ['old3.json', 'old4.json', 'result.json']
    assert not (cache / 'old0.png').exists()


def test_missing_model_exits_with_code_3(tmp_path):
    source = tmp_path / 'wallpaper.png'
    solid(8, 8, (0, 0, 0)).save(source)
    with pytest.raises(SystemExit) as exit_info:
        segment.main(['--model', 'rmbg-1.4', '--models-dir', str(tmp_path / 'nothing'),
                      '--input', str(source), '--output', str(tmp_path / 'out.png')])
    assert exit_info.value.code == segment.EXIT_MODEL_MISSING


@pytest.mark.skipif(not MODELS_DIR, reason='PARALLAX_CLOCK_MODELS_DIR not set')
def test_real_model_finds_a_centered_subject(tmp_path):
    # A bright disc on a plain background: any salient-object model should find it.
    image = solid(800, 450, (30, 60, 110))
    disc = Image.new('L', (800, 450), 0)
    from PIL import ImageDraw
    ImageDraw.Draw(disc).ellipse((300, 125, 500, 325), fill=255)
    image.paste((250, 200, 40), mask=disc)
    source = tmp_path / 'disc.png'
    image.save(source)
    output = tmp_path / 'out.png'

    segment.main(['--model', 'rmbg-1.4', '--models-dir', MODELS_DIR,
                  '--input', str(source), '--output', str(output)])

    subject = json.loads(output.with_suffix('.json').read_text())['subject']
    assert subject is not None
    assert abs(subject['x'] + subject['width'] / 2 - 400) < 40
    assert abs(subject['y'] + subject['height'] / 2 - 225) < 40
