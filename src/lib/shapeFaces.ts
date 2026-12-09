import Cairo from 'cairo';
import Pango from 'gi://Pango';

import {
    alignOffset, Canvas, column, parseColor, type CairoContext, type ColumnItem, type PlacedText, type Rgb,
} from './canvas.js';
import type {ClockFace, FaceStyle, FaceTime} from './faces.js';
import {bits, DOT_GLYPHS, SEGMENTS} from './glyphs.js';
import {digitRows, displayHour, meridiem, pad, timeText} from './timeFormat.js';

// Sizes as a fraction of FaceStyle.unit, or of the digit height where noted.
// width, thickness and rowGap are fractions of the digit height; slant leans
// the digits right by that much of their height; off is the unlit opacity.
const SEGMENT = {height: 0.2, stackedHeight: 0.17, width: 0.5, thickness: 0.11, gap: 0.16, rowGap: 0.2,
    slant: 0.08, off: 0.07};
// radius is a fraction of the dot pitch; a digit is 7 pitches high.
const DOTS = {height: 0.2, stackedHeight: 0.17, radius: 0.38, off: 0.08};
// pitch and labels are fractions of the dot diameter.
const BINARY = {dot: 0.05, pitch: 1.45, groupGap: 0.9, label: 0.62, ring: 0.09};
// ring is the line width, inner the inner ring's radius, both against the outer radius.
const RINGS = {size: 0.32, ring: 0.075, inner: 0.76, track: 0.16, time: 0.2, meridiem: 0.055};
// Fractions of the digit size: padding around the digits, the gap between cards, the corner radius.
const FLIP = {digits: 0.17, padX: 0.16, padY: 0.2, gap: 0.08, radius: 0.09, slit: 0.022, meridiem: 0.09};

/** Hours and minutes in the lit segments of a calculator display, the unlit ones faintly. */
export class SegmentFace implements ClockFace {
    private readonly _canvas = new Canvas();
    readonly actor = this._canvas.actor;
    readonly drawsDate = false;

    render(time: FaceTime, style: FaceStyle) {
        const h = style.unit * (style.stacked ? SEGMENT.stackedHeight : SEGMENT.height);
        const w = h * SEGMENT.width;
        const t = h * SEGMENT.thickness;
        const gap = h * (SEGMENT.gap + style.letterSpacing);
        const lean = h * SEGMENT.slant;
        const rows = digitRows(time, style.stacked);
        const charWidth = (char: string) => char === ':' ? t : w;
        const rowWidth = (row: string) => [...row].reduce((sum, char) => sum + charWidth(char), 0) +
            gap * (row.length - 1);
        const width = Math.max(...rows.map(rowWidth));
        const rowGap = h * SEGMENT.rowGap;
        const color = parseColor(style.color);
        const [on, off] = [style.timeOpacity, style.timeOpacity * SEGMENT.off];

        this._canvas.show({
            width: width + lean,
            height: rows.length * h + (rows.length - 1) * rowGap,
            texts: [],
            paint: cr => {
                rows.forEach((row, index) => {
                    const top = index * (h + rowGap);
                    let x = alignOffset(style.align, width, rowWidth(row));
                    for (const char of row) {
                        // Leans each point right by how far it is above the row's bottom.
                        const at = (px: number, py: number): [number, number] =>
                            [x + px + (h - py) * SEGMENT.slant, top + py];
                        if (char === ':') {
                            for (const y of [0.32, 0.68])
                                polygon(cr, [[0, y * h - t / 2], [t, y * h - t / 2], [t, y * h + t / 2], [0, y * h + t / 2]]
                                    .map(([px, py]) => at(px, py)), color, on);
                        } else {
                            for (const [name, from, to] of segmentLines(w, h, t))
                                polygon(cr, segment(from, to, t).map(([px, py]) => at(px, py)), color,
                                    SEGMENTS[char].includes(name) ? on : off);
                        }
                        x += charWidth(char) + gap;
                    }
                });
            },
        });
    }
}

/** The centre lines of the seven segments in a digit `w` by `h`, `t` thick. */
function segmentLines(w: number, h: number, t: number): [string, [number, number], [number, number]][] {
    const i = t / 2;
    return [
        ['a', [i, i], [w - i, i]],
        ['b', [w - i, i], [w - i, h / 2]],
        ['c', [w - i, h / 2], [w - i, h - i]],
        ['d', [i, h - i], [w - i, h - i]],
        ['e', [i, h / 2], [i, h - i]],
        ['f', [i, i], [i, h / 2]],
        ['g', [i, h / 2], [w - i, h / 2]],
    ];
}

/** A segment from `from` to `to`, `t` thick, with pointed ends that leave a small gap to its neighbours. */
function segment(from: [number, number], to: [number, number], t: number): [number, number][] {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const [ux, uy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
    const [nx, ny] = [-uy, ux];
    const gap = t * 0.12;
    const point = (base: [number, number], along: number, across: number): [number, number] =>
        [base[0] + ux * along + nx * across, base[1] + uy * along + ny * across];
    return [
        point(from, gap, 0),
        point(from, gap + t / 2, t / 2),
        point(to, -gap - t / 2, t / 2),
        point(to, -gap, 0),
        point(to, -gap - t / 2, -t / 2),
        point(from, gap + t / 2, -t / 2),
    ];
}

function polygon(cr: CairoContext, points: [number, number][], color: Rgb, alpha: number) {
    cr.newSubPath();
    for (const [x, y] of points)
        cr.lineTo(x, y);
    cr.closePath();
    cr.setSourceRGBA(...color, alpha);
    cr.fill();
}

/** The digits in round dots on a 5 by 7 grid, the unlit dots faintly. */
export class DotsFace implements ClockFace {
    private readonly _canvas = new Canvas();
    readonly actor = this._canvas.actor;
    readonly drawsDate = false;

    render(time: FaceTime, style: FaceStyle) {
        const h = style.unit * (style.stacked ? DOTS.stackedHeight : DOTS.height);
        const pitch = h / 7;
        const gap = pitch + h * style.letterSpacing;
        const rows = digitRows(time, style.stacked);
        const rowWidth = (row: string) => [...row].reduce((sum, char) => sum + DOT_GLYPHS[char][0].length * pitch, 0) +
            gap * (row.length - 1);
        const width = Math.max(...rows.map(rowWidth));
        const rowGap = pitch * 2;
        const color = parseColor(style.color);
        const [on, off] = [style.timeOpacity, style.timeOpacity * DOTS.off];

        this._canvas.show({
            width,
            height: rows.length * h + (rows.length - 1) * rowGap,
            texts: [],
            paint: cr => {
                rows.forEach((row, index) => {
                    const top = index * (h + rowGap);
                    let x = alignOffset(style.align, width, rowWidth(row));
                    for (const char of row) {
                        const glyph = DOT_GLYPHS[char];
                        glyph.forEach((line, y) => [...line].forEach((dot, column) => {
                            cr.newSubPath();
                            cr.arc(x + (column + 0.5) * pitch, top + (y + 0.5) * pitch, pitch * DOTS.radius, 0, 2 * Math.PI);
                            cr.setSourceRGBA(...color, dot === '1' ? on : off);
                            cr.fill();
                        }));
                        x += glyph[0].length * pitch + gap;
                    }
                });
            },
        });
    }
}

/**
 * Each digit of the time as a column of dots, read as a binary number from
 * the bottom: 1, 2, 4, 8. The digit itself is written small underneath.
 */
export class BinaryFace implements ClockFace {
    private readonly _canvas = new Canvas();
    readonly actor = this._canvas.actor;
    readonly drawsDate = false;

    render(time: FaceTime, style: FaceStyle) {
        const dot = style.unit * BINARY.dot;
        const pitch = dot * BINARY.pitch;
        const [color, accent] = [parseColor(style.color), parseColor(style.accent)];
        const hour = pad(displayHour(time));
        const minute = pad(time.minute);
        // Tens of hours never pass 2 and tens of minutes 5, so they need fewer dots.
        const columns = [
            {digit: hour[0], count: 2, color},
            {digit: hour[1], count: 4, color},
            {digit: minute[0], count: 3, color: accent},
            {digit: minute[1], count: 4, color: accent},
        ].map((column, index) => ({...column, x: (index + (index > 1 ? BINARY.groupGap : 0)) * pitch}));
        const labels = columns.map(({digit}) => this._canvas.text(digit, style.smallFont,
            {size: dot * BINARY.label, defaultWeight: 600}));
        const labelTop = 4 * pitch + dot * 0.3;
        const texts: PlacedText[] = columns.map((column, index) => {
            const label = labels[index];
            return {block: label, x: column.x + (pitch - label.ink.width) / 2 - label.ink.x,
                y: labelTop - label.ink.y, color: column.color, alpha: 0.7};
        });

        this._canvas.show({
            width: columns[3].x + pitch,
            height: labelTop + Math.max(...labels.map(label => label.ink.height)),
            texts,
            paint: cr => {
                const radius = dot / 2;
                const ring = dot * BINARY.ring;
                for (const column of columns) {
                    bits(Number(column.digit), column.count).forEach((lit, bit) => {
                        const [x, y] = [column.x + pitch / 2, (3.5 - bit) * pitch];
                        cr.newSubPath();
                        if (lit) {
                            cr.arc(x, y, radius, 0, 2 * Math.PI);
                            cr.setSourceRGBA(...column.color, style.timeOpacity);
                            cr.fill();
                        } else {
                            cr.arc(x, y, radius - ring / 2, 0, 2 * Math.PI);
                            cr.setSourceRGBA(...column.color, style.timeOpacity * 0.4);
                            cr.setLineWidth(ring);
                            cr.stroke();
                        }
                    });
                }
            },
        });
    }
}

/** Two rings filling up clockwise, for the minutes and the hours of a 12-hour dial, around the time. */
export class RingsFace implements ClockFace {
    private readonly _canvas = new Canvas();
    readonly actor = this._canvas.actor;
    readonly drawsDate = false;

    render(time: FaceTime, style: FaceStyle) {
        const size = style.unit * RINGS.size;
        const center = size / 2;
        const ring = center * RINGS.ring;
        const outer = center - ring / 2;
        const inner = outer * RINGS.inner;
        const [color, accent] = [parseColor(style.color), parseColor(style.accent)];

        // The time is shrunk until it fits well inside the inner ring.
        const fit = (inner - ring) * 1.3;
        const timeOptions = {size: size * RINGS.time, defaultWeight: 700, spacing: style.letterSpacing};
        let clock = this._canvas.text(timeText(time), style.font, timeOptions);
        if (clock.ink.width > fit)
            clock = this._canvas.text(timeText(time), style.font, {...timeOptions, size: timeOptions.size * fit / clock.ink.width});
        const items: ColumnItem[] = [{block: clock, color, alpha: style.timeOpacity}];
        if (meridiem(time)) {
            items.push({
                block: this._canvas.text(meridiem(time), style.smallFont,
                    {size: size * RINGS.meridiem, defaultWeight: 600, spacing: 0.3}),
                color: accent, alpha: 0.85, gap: size * 0.03,
            });
        }
        const middle = column(items, Pango.Alignment.CENTER);
        const texts = middle.texts.map(text => ({
            ...text, x: text.x + center - middle.width / 2, y: text.y + center - middle.height / 2,
        }));

        const minutes = time.minute / 60;
        const hours = (time.hour % 12 + minutes) / 12;
        this._canvas.show({
            width: size,
            height: size,
            texts,
            paint: cr => {
                cr.setLineWidth(ring);
                cr.setLineCap(Cairo.LineCap.ROUND);
                const top = -Math.PI / 2;
                for (const [radius, share, tint] of [[outer, minutes, color], [inner, hours, accent]] as [number, number, Rgb][]) {
                    cr.newSubPath();
                    cr.arc(center, center, radius, 0, 2 * Math.PI);
                    cr.setSourceRGBA(...tint, RINGS.track * style.timeOpacity);
                    cr.stroke();
                    if (share > 0) {
                        cr.newSubPath();
                        cr.arc(center, center, radius, top, top + share * 2 * Math.PI);
                        cr.setSourceRGBA(...tint, style.timeOpacity);
                        cr.stroke();
                    }
                }
            },
        });
    }
}

/** Hours and minutes on two solid cards with a slit across, the digits cut out of them. */
export class FlipFace implements ClockFace {
    private readonly _canvas = new Canvas();
    readonly actor = this._canvas.actor;
    readonly drawsDate = false;

    render(time: FaceTime, style: FaceStyle) {
        const size = style.unit * FLIP.digits;
        const [padX, padY, gap] = [size * FLIP.padX, size * FLIP.padY, size * FLIP.gap];
        const digits = [pad(displayHour(time)), pad(time.minute)].map(text => this._canvas.text(text, style.font,
            {size, defaultWeight: 700, spacing: style.letterSpacing}));
        // Both cards fit the wider pair, and every digit sits on one baseline.
        const cardWidth = Math.max(...digits.map(block => block.ink.width)) + 2 * padX;
        const inkTop = Math.min(...digits.map(block => block.ink.y));
        const inkBottom = Math.max(...digits.map(block => block.ink.y + block.ink.height));
        const cardHeight = inkBottom - inkTop + 2 * padY;
        const cards = digits.map((_, index) => style.stacked
            ? {x: 0, y: index * (cardHeight + gap)}
            : {x: index * (cardWidth + gap), y: 0});

        const texts: PlacedText[] = digits.map((block, index) => ({
            block,
            x: cards[index].x + (cardWidth - block.ink.width) / 2 - block.ink.x,
            y: cards[index].y + padY - inkTop,
            color: [0, 0, 0],
            knockout: true,
        }));
        if (meridiem(time)) {
            const label = this._canvas.text(meridiem(time), style.smallFont,
                {size: size * FLIP.meridiem, defaultWeight: 700, spacing: 0.2});
            texts.push({block: label, x: padX / 2 - label.ink.x, y: padY / 2 - label.ink.y, color: [0, 0, 0], knockout: true});
        }

        const color = parseColor(style.color);
        const last = cards[cards.length - 1];
        this._canvas.show({
            width: last.x + cardWidth,
            height: last.y + cardHeight,
            texts,
            paint: cr => {
                const radius = size * FLIP.radius;
                cr.setSourceRGBA(...color, style.timeOpacity);
                for (const {x, y} of cards) {
                    cr.newSubPath();
                    cr.arc(x + cardWidth - radius, y + radius, radius, -Math.PI / 2, 0);
                    cr.arc(x + cardWidth - radius, y + cardHeight - radius, radius, 0, Math.PI / 2);
                    cr.arc(x + radius, y + cardHeight - radius, radius, Math.PI / 2, Math.PI);
                    cr.arc(x + radius, y + radius, radius, Math.PI, 3 * Math.PI / 2);
                    cr.closePath();
                }
                cr.fill();
                // The slit where a flip clock's leaves fold.
                cr.setOperator(Cairo.Operator.DEST_OUT);
                cr.setSourceRGBA(0, 0, 0, 1);
                const slit = Math.max(1, size * FLIP.slit);
                for (const {x, y} of cards)
                    cr.rectangle(x, y + (cardHeight - slit) / 2, cardWidth, slit);
                cr.fill();
            },
        });
    }
}
