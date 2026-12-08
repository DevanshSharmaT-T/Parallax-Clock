// Pure geometry helpers. No GNOME imports, so tests can run them under Node.

export interface Size {
    width: number;
    height: number;
}

export interface Rect extends Size {
    x: number;
    y: number;
}

/** Nicks of the picture-options key in org.gnome.desktop.background. */
export type PictureOption =
    'none' | 'wallpaper' | 'centered' | 'scaled' | 'stretched' | 'zoom' | 'spanned';

/** Options for which wallpaperRect() can place the cutout. */
export const ALIGNABLE_OPTIONS: readonly PictureOption[] = ['zoom', 'scaled', 'stretched', 'spanned'];

/** Per-cell means over an image, row-major, as written by the worker. */
export interface Grid {
    cols: number;
    rows: number;
    values: number[];
}

/**
 * Where GNOME paints the wallpaper image, in monitor-local coordinates.
 *
 * Mirrors get_texture_area() in mutter's meta-background.c, including its
 * integer truncation, so the cutout lands on the same pixels as the wallpaper.
 * Returns null for options the cutout cannot follow (tiled, centered, none).
 */
export function wallpaperRect(
    option: PictureOption, image: Size, monitor: Rect, screen: Size,
): Rect | null {
    switch (option) {
    case 'zoom':
    case 'scaled': {
        const scaleX = monitor.width / image.width;
        const scaleY = monitor.height / image.height;
        const fitWidth = option === 'zoom' ? scaleX > scaleY : scaleX < scaleY;
        if (fitWidth) {
            const height = Math.trunc(image.height * scaleX);
            return {
                x: 0,
                y: Math.trunc(monitor.height / 2) - Math.trunc(height / 2),
                width: monitor.width,
                height,
            };
        }
        const width = Math.trunc(image.width * scaleY);
        return {
            x: Math.trunc(monitor.width / 2) - Math.trunc(width / 2),
            y: 0,
            width,
            height: monitor.height,
        };
    }
    case 'stretched':
        return {x: 0, y: 0, width: monitor.width, height: monitor.height};
    case 'spanned':
        return {x: -monitor.x, y: -monitor.y, width: screen.width, height: screen.height};
    default:
        return null;
    }
}

/** Maps a rect in image pixels to where it is painted, given the image placement. */
export function imageToScreen(rect: Rect, placement: Rect, image: Size): Rect {
    const sx = placement.width / image.width;
    const sy = placement.height / image.height;
    return {
        x: placement.x + rect.x * sx,
        y: placement.y + rect.y * sy,
        width: rect.width * sx,
        height: rect.height * sy,
    };
}

/** Inverse of imageToScreen(). */
export function screenToImage(rect: Rect, placement: Rect, image: Size): Rect {
    const sx = image.width / placement.width;
    const sy = image.height / placement.height;
    return {
        x: (rect.x - placement.x) * sx,
        y: (rect.y - placement.y) * sy,
        width: rect.width * sx,
        height: rect.height * sy,
    };
}

/**
 * Area-weighted mean of the grid cells under `region` (image pixels).
 * Returns null when the region misses the image entirely.
 */
export function gridMean(grid: Grid, image: Size, region: Rect): number | null {
    const cellW = image.width / grid.cols;
    const cellH = image.height / grid.rows;
    const x0 = Math.max(0, region.x);
    const y0 = Math.max(0, region.y);
    const x1 = Math.min(image.width, region.x + region.width);
    const y1 = Math.min(image.height, region.y + region.height);
    if (x1 <= x0 || y1 <= y0)
        return null;

    let sum = 0;
    let weight = 0;
    const lastCol = Math.min(grid.cols - 1, Math.floor(x1 / cellW));
    const lastRow = Math.min(grid.rows - 1, Math.floor(y1 / cellH));
    for (let row = Math.floor(y0 / cellH); row <= lastRow; row++) {
        const overlapH = Math.min(y1, (row + 1) * cellH) - Math.max(y0, row * cellH);
        if (overlapH <= 0)
            continue;
        for (let col = Math.floor(x0 / cellW); col <= lastCol; col++) {
            const overlapW = Math.min(x1, (col + 1) * cellW) - Math.max(x0, col * cellW);
            if (overlapW <= 0)
                continue;
            const w = overlapW * overlapH;
            sum += grid.values[row * grid.cols + col] * w;
            weight += w;
        }
    }
    return weight > 0 ? sum / weight : null;
}

export function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}
