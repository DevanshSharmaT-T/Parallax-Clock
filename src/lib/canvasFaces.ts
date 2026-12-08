import {Canvas, column, parseColor} from './canvas.js';
import type {ClockFace, FaceStyle, FaceTime} from './faces.js';
import {displayHour, pad, timeText} from './timeFormat.js';

// Sizes as a fraction of FaceStyle.unit.
const BOLD = {time: 0.2, date: 0.028, gap: 0.022, fade: 0.35};
const TWO_TONE = {digits: 0.19, gap: 0.025};

/** A small letter-spaced date above a heavy time that fades towards its bottom. */
export class BoldFace implements ClockFace {
    private readonly _canvas = new Canvas();
    readonly actor = this._canvas.actor;
    readonly drawsDate = true;

    render(time: FaceTime, style: FaceStyle) {
        const {unit, font} = style;
        const color = parseColor(style.color);
        const items = [];
        if (style.showDate) {
            const date = (time.now.format('%a %-d %b') ?? '').toUpperCase();
            items.push({block: this._canvas.text(date, font, {size: unit * BOLD.date, weight: 600, spacing: 0.38}),
                color, alpha: 0.9});
        }
        items.push({
            block: this._canvas.text(timeText(time), font, {size: unit * BOLD.time, weight: 900, spacing: -0.02}),
            color, fade: BOLD.fade, gap: unit * BOLD.gap,
        });
        this._canvas.show(column(items, style.align));
    }
}

/** Hours above minutes in two colors, crossed like a checkerboard. */
export class TwoToneFace implements ClockFace {
    private readonly _canvas = new Canvas();
    readonly actor = this._canvas.actor;
    readonly drawsDate = false;

    render(time: FaceTime, style: FaceStyle) {
        const {unit, color, accent} = style;
        const row = (digits: string, first: string, second: string) => this._canvas.text(
            `<span foreground="${first}">${digits[0]}</span><span foreground="${second}">${digits[1]}</span>`,
            style.font, {size: unit * TWO_TONE.digits, weight: 900, spacing: -0.02, markup: true});
        this._canvas.show(column([
            {block: row(pad(displayHour(time)), color, accent), color: parseColor(color)},
            {block: row(pad(time.minute), accent, color), color: parseColor(color), gap: unit * TWO_TONE.gap},
        ], style.align));
    }
}
