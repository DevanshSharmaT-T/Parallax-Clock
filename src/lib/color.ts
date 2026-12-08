// Clock color selection. No GNOME imports, so tests can run it under Node.

import {clamp} from './geometry.js';

/** Dominant wallpaper hue and saturation (HSL, both 0..1), from the worker. */
export interface Accent {
    h: number;
    s: number;
}

type Rgb = [number, number, number];

// Light digits read better than WCAG ratios predict on mid-tone photos, so a
// dark color must beat the light one by this factor before it is chosen.
const LIGHT_PREFERENCE = 1.25;

export function hslToRgb(h: number, s: number, l: number): Rgb {
    if (s === 0)
        return [l, l, l];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const channel = (t: number) => {
        t = ((t % 1) + 1) % 1;
        if (t < 1 / 6)
            return p + (q - p) * 6 * t;
        if (t < 1 / 2)
            return q;
        if (t < 2 / 3)
            return p + (q - p) * (2 / 3 - t) * 6;
        return p;
    };
    return [channel(h + 1 / 3), channel(h), channel(h - 1 / 3)];
}

/** WCAG 2 relative luminance of an sRGB color with 0..1 components. */
export function relativeLuminance([r, g, b]: Rgb): number {
    const linear = (c: number) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function contrastRatio(a: number, b: number): number {
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function toHex(rgb: Rgb): string {
    return `#${rgb.map(c => Math.round(clamp(c, 0, 1) * 255).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Picks the clock color for a background of the given relative luminance:
 * a pale or a deep tint of the wallpaper's accent hue, whichever reads better.
 */
export function pickClockColor(backgroundLuminance: number, accent: Accent | null): string {
    const hue = accent?.h ?? 0;
    const saturation = accent?.s ?? 0;
    const light = hslToRgb(hue, Math.min(0.45, saturation * 0.6), 0.93);
    const dark = hslToRgb(hue, Math.min(0.55, saturation * 0.8), 0.16);
    const lightContrast = contrastRatio(relativeLuminance(light), backgroundLuminance);
    const darkContrast = contrastRatio(relativeLuminance(dark), backgroundLuminance);
    return toHex(darkContrast > lightContrast * LIGHT_PREFERENCE ? dark : light);
}

/**
 * The second color of two-color faces: the wallpaper's hue, more saturated,
 * and light or dark like the clock color so both read on the same background.
 */
export function pickAccentColor(clockColor: string, accent: Accent | null): string {
    const light = relativeLuminance(hexToRgb(clockColor)) > 0.4;
    // A grey wallpaper has no hue worth saturating.
    const saturation = accent && accent.s > 0.08 ? Math.max(0.55, accent.s) : 0;
    return toHex(hslToRgb(accent?.h ?? 0, saturation, light ? 0.72 : 0.32));
}

export function hexToRgb(hex: string): Rgb {
    return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
}
