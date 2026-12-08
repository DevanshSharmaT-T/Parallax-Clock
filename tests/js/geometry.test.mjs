// Runs against the compiled modules: npm test builds first.
import assert from 'node:assert/strict';
import {test} from 'node:test';

import {contrastRatio, pickClockColor, relativeLuminance} from '../../dist/lib/color.js';
import {gridMean, imageToScreen, screenToImage, wallpaperRect} from '../../dist/lib/geometry.js';

const monitor = {x: 0, y: 0, width: 1920, height: 1080};
const screen = {width: 1920, height: 1080};

test('zoom fills the monitor and crops the overflow', () => {
    assert.deepEqual(wallpaperRect('zoom', {width: 2844, height: 1600}, monitor, screen),
        {x: 0, y: 0, width: 1920, height: 1080});
    assert.deepEqual(wallpaperRect('zoom', {width: 1000, height: 2000}, monitor, screen),
        {x: 0, y: -1380, width: 1920, height: 3840});
});

test('scaled fits inside the monitor', () => {
    assert.deepEqual(wallpaperRect('scaled', {width: 1000, height: 2000}, monitor, screen),
        {x: 690, y: 0, width: 540, height: 1080});
});

test('stretched and spanned', () => {
    assert.deepEqual(wallpaperRect('stretched', {width: 10, height: 10}, monitor, screen), monitor);
    const right = {x: 1920, y: 0, width: 1920, height: 1080};
    const spanned = wallpaperRect('spanned', {width: 10, height: 10}, right, {width: 3840, height: 1080});
    assert.deepEqual({...spanned, y: spanned.y + 0}, {x: -1920, y: 0, width: 3840, height: 1080}); // -0 vs 0
});

test('unsupported options return null', () => {
    for (const option of ['none', 'wallpaper', 'centered'])
        assert.equal(wallpaperRect(option, {width: 10, height: 10}, monitor, screen), null);
});

test('screen and image coordinates round-trip', () => {
    const placement = {x: 0, y: -1380, width: 1920, height: 3840};
    const image = {width: 1000, height: 2000};
    const rect = {x: 100, y: 50, width: 300, height: 200};
    const back = imageToScreen(screenToImage(rect, placement, image), placement, image);
    for (const key of Object.keys(rect))
        assert.ok(Math.abs(back[key] - rect[key]) < 1e-9);
});

test('gridMean weights cells by overlap', () => {
    const grid = {cols: 2, rows: 1, values: [0, 1]};
    const image = {width: 100, height: 10};
    assert.equal(gridMean(grid, image, {x: 0, y: 0, width: 50, height: 10}), 0);
    assert.equal(gridMean(grid, image, {x: 25, y: 0, width: 50, height: 10}), 0.5);
    // Only the part inside the image counts: 10 px of cell 0, 50 px of cell 1.
    assert.equal(gridMean(grid, image, {x: 40, y: 0, width: 100, height: 10}), 50 / 60);
    assert.equal(gridMean(grid, image, {x: 200, y: 0, width: 10, height: 10}), null);
});

test('clock color contrasts with the background', () => {
    const accent = {h: 0.6, s: 0.5};
    for (const background of [0, 0.05, 0.2, 0.5, 0.9, 1]) {
        const hex = pickClockColor(background, accent);
        const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
        assert.ok(contrastRatio(relativeLuminance(rgb), background) >= 3, `${hex} on ${background}`);
    }
    assert.equal(pickClockColor(0.02, null), '#ededed');
});
