import Pango from 'gi://Pango';

import {alignOffset, Canvas, column, parseColor, type Block, type ColumnItem, type PlacedText} from './canvas.js';
import type {ClockFace, FaceStyle, FaceTime} from './faces.js';
import {roman} from './glyphs.js';
import {displayHour, formatDate, meridiem, pad, timeText} from './timeFormat.js';
import {partOfDay} from './words.js';

// Sizes as a fraction of FaceStyle.unit.
const BOLD = {time: 0.2, date: 0.028, gap: 0.022};
const TWO_TONE = {digits: 0.19, gap: 0.025};
// monthAt: where the month's glyphs start, as a fraction down the day number's.
// weekdayAt: where the weekday's middle sits, as a fraction down the time's glyphs.
const SCRIPT = {time: 0.22, weekday: 0.1, date: 0.022, gap: 0.02, timeAlpha: 0.45, weekdayAt: 0.8};
// Installed with the backend; see worker/install_backend.py.
const SCRIPT_FONT = Pango.FontDescription.from_string('Dancing Script');
// Spacing in em for the small spaced lines.
const TECH = {weekday: 0.085, text: 0.016, rule: 0.07, gap: 0.014, spacing: 0.45};
const TECH_FONT = Pango.FontDescription.from_string('Orbitron');
const SPLIT = {time: 0.2, text: 0.03, gap: 0.025, lineGap: 0.012};
const INFO = {time: 0.2, text: 0.024, gap: 0.02};
// rule is the length of the line between hours and minutes.
const ROMAN = {hours: 0.16, minutes: 0.045, gap: 0.022, rule: 0.07};
const POSTER = {day: 0.42, month: 0.075, time: 0.024, weekday: 0.018, gap: 0.016, monthAt: 0.58};

/** A small letter-spaced date above a heavy time that fades towards its bottom. */
export class BoldFace implements ClockFace {
    private readonly _canvas = new Canvas();
    readonly actor = this._canvas.actor;
    readonly drawsDate = true;

    render(time: FaceTime, style: FaceStyle) {
        const {unit} = style;
        const color = parseColor(style.color);
        const items: ColumnItem[] = [];
        if (style.showDate) {
            const date = formatDate(time.now, style.dateFormat, '%a %-d %b').toUpperCase();
            items.push({
                block: this._canvas.text(date, style.smallFont, {size: unit * BOLD.date, defaultWeight: 600, spacing: 0.38}),
                color, alpha: 0.9,
            });
        }
        items.push({
            block: this._canvas.text(timeText(time), style.font,
                {size: unit * BOLD.time, weight: 900, spacing: -0.02 + style.letterSpacing}),
            color, alpha: style.timeOpacity, fade: 1 - style.fade, gap: unit * BOLD.gap,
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
        const {unit} = style;
        const [color, accent] = [parseColor(style.color), parseColor(style.accent)];
        const text = (digits: string) => this._canvas.text(digits, style.font,
            {size: unit * TWO_TONE.digits, weight: 900, spacing: -0.02 + style.letterSpacing});
        const rows = [pad(displayHour(time)), pad(time.minute)];
        // Each row is placed whole, then painted one digit at a time in its color.
        const scene = column(rows.map((digits, index) => ({block: text(digits), color, gap: index ? unit * TWO_TONE.gap : 0})),
            style.align);
        const alpha = style.timeOpacity;
        const texts = scene.texts.flatMap(({block: row, x, y}, index) => {
            const [first, second] = [...rows[index]].map(text);
            const colors = index ? [accent, color] : [color, accent];
            return [
                {block: first, x, y, color: colors[0], alpha},
                {block: second, x: x + row.width - second.width, y, color: colors[1], alpha},
            ];
        });
        this._canvas.show({...scene, texts});
    }
}

/**
 * A giant day number fading out towards its bottom, the month across it in
 * the second color, the time below, and the weekday running up the side.
 */
export class PosterFace implements ClockFace {
    private readonly _canvas = new Canvas();
    readonly actor = this._canvas.actor;
    readonly drawsDate = true;

    render(time: FaceTime, style: FaceStyle) {
        const {unit} = style;
        const [color, accent] = [parseColor(style.color), parseColor(style.accent)];
        const text = (value: string, size: number, weight: number, spacing = 0) =>
            this._canvas.text(value, style.smallFont, {size: unit * size, defaultWeight: weight, spacing});
        const day = this._canvas.text(`${time.now.get_day_of_month()}`, style.font,
            {size: unit * POSTER.day, weight: 900, spacing: -0.03 + style.letterSpacing});
        const month = text((time.now.format('%B') ?? '').toUpperCase(), POSTER.month, 800, 0.06);
        const clock = text(`${timeText(time)} ${meridiem(time)}`.trim(), POSTER.time, 700, 0.04);
        const weekday = text((time.now.format('%A') ?? '').toUpperCase(), POSTER.weekday, 600, 0.45);

        // The weekday is turned to read upwards, so its line height becomes its width.
        const left = weekday.height + unit * POSTER.gap;
        const monthTop = day.ink.height * POSTER.monthAt;
        const clockTop = monthTop + month.ink.height + unit * POSTER.gap;
        const bottom = Math.max(day.ink.height, clockTop + clock.ink.height, weekday.width);
        const at = (block: typeof day, top: number) => ({block, x: left - block.ink.x, y: top - block.ink.y});
        const texts: PlacedText[] = [
            {...at(day, 0), color, alpha: style.timeOpacity, fade: (1 - style.fade) / 3},
            {...at(month, monthTop), color: accent},
            {...at(clock, clockTop), color: accent, alpha: 0.9},
            {block: weekday, x: 0, y: bottom - weekday.width, color: accent, alpha: 0.8, rotate: true},
        ];
        const width = left + Math.max(day.ink.width, month.ink.width, clock.ink.width);
        this._canvas.show({width, height: bottom, texts});
    }
}

/** A thin faded time with the weekday written across it, and a spaced date line below. */
export class ScriptFace implements ClockFace {
    private readonly _canvas = new Canvas();
    readonly actor = this._canvas.actor;
    readonly drawsDate = true;

    render(time: FaceTime, style: FaceStyle) {
        const {unit, align} = style;
        const [color, accent] = [parseColor(style.color), parseColor(style.accent)];
        const clock = this._canvas.text(timeText(time), style.font,
            {size: unit * SCRIPT.time, weight: 200, spacing: style.letterSpacing});
        const weekday = this._canvas.text((time.now.format('%A') ?? '').toLowerCase(), SCRIPT_FONT,
            {size: unit * SCRIPT.weekday, weight: 700});
        const date = style.showDate
            ? this._canvas.text(formatDate(time.now, style.dateFormat, '%-d %B %Y').toUpperCase(), style.smallFont,
                {size: unit * SCRIPT.date, defaultWeight: 500, spacing: 0.3})
            : null;

        const width = Math.max(clock.ink.width, weekday.ink.width, date?.ink.width ?? 0);
        const at = (block: Block, top: number) =>
            ({block, x: alignOffset(align, width, block.ink.width) - block.ink.x, y: top - block.ink.y});
        const weekdayTop = Math.max(0, clock.ink.height * SCRIPT.weekdayAt - weekday.ink.height / 2);
        let bottom = Math.max(clock.ink.height, weekdayTop + weekday.ink.height);
        const texts: PlacedText[] = [
            {...at(clock, 0), color, alpha: SCRIPT.timeAlpha * style.timeOpacity},
            {...at(weekday, weekdayTop), color: accent},
        ];
        if (date) {
            bottom += unit * SCRIPT.gap;
            texts.push({...at(date, bottom), color, alpha: 0.75});
            bottom += date.ink.height;
        }
        this._canvas.show({width, height: bottom, texts});
    }
}

/**
 * A greeting, a big futuristic weekday, then the date and time, between two
 * thin rules.
 */
export class TechFace implements ClockFace {
    private readonly _canvas = new Canvas();
    readonly actor = this._canvas.actor;
    readonly drawsDate = true;
    readonly drawsGreeting = true;

    render(time: FaceTime, style: FaceStyle) {
        const {unit} = style;
        const [color, accent] = [parseColor(style.color), parseColor(style.accent)];
        const gap = unit * TECH.gap;
        const small = (text: string) => ({
            block: this._canvas.text(text.toUpperCase(), style.smallFont,
                {size: unit * TECH.text, defaultWeight: 600, spacing: TECH.spacing}),
            color: accent, alpha: 0.9, gap,
        });
        const greeting = style.customGreeting ? [style.customGreeting] : ['good', partOfDay(time.hour)];
        const items = [
            ...greeting.map(small),
            {
                block: this._canvas.text((time.now.format('%a') ?? '').toUpperCase(), TECH_FONT,
                    {size: unit * TECH.weekday, weight: 900, spacing: 0.08 + style.letterSpacing}),
                color, alpha: style.timeOpacity, gap: gap * 1.6,
            },
        ];
        if (style.showDate)
            items.push({...small(time.now.format('%-d %B') ?? ''), gap: gap * 1.6});
        items.push(small(`${timeText(time, true)} ${meridiem(time)}`.trim()));

        const rule = unit * TECH.rule;
        const scene = column(items, style.align, 0, rule + gap);
        const x = alignOffset(style.align, scene.width, 0) + (style.align === Pango.Alignment.LEFT ? 1 : 0);
        const bottom = rule + gap + scene.height + gap;
        const line = {x1: x, x2: x, width: Math.max(1, unit * 0.0015), color: accent, alpha: 0.7};
        this._canvas.show({
            width: scene.width,
            height: bottom + rule,
            texts: scene.texts,
            lines: [{...line, y1: 0, y2: rule}, {...line, y1: bottom, y2: bottom + rule}],
        });
    }
}

/** A big time with the weekday, date and AM or PM stacked beside it, past a thin rule. */
export class SplitFace implements ClockFace {
    private readonly _canvas = new Canvas();
    readonly actor = this._canvas.actor;
    readonly drawsDate = true;

    render(time: FaceTime, style: FaceStyle) {
        const {unit} = style;
        const [color, accent] = [parseColor(style.color), parseColor(style.accent)];
        const clock = this._canvas.text(timeText(time), style.font,
            {size: unit * SPLIT.time, defaultWeight: 800, spacing: -0.01 + style.letterSpacing});
        const small = (text: string, weight: number) => this._canvas.text(text.toUpperCase(), style.smallFont,
            {size: unit * SPLIT.text, defaultWeight: weight, spacing: 0.14});
        const lines = [];
        if (style.showDate) {
            lines.push({block: small(time.now.format('%A') ?? '', 700), color});
            lines.push({block: small(time.now.format('%-d %B') ?? '', 500), color: accent, alpha: 0.85});
        }
        if (meridiem(time))
            lines.push({block: small(meridiem(time), 500), color: accent, alpha: 0.6});

        const texts: PlacedText[] = [{block: clock, x: -clock.ink.x, y: -clock.ink.y, color, alpha: style.timeOpacity}];
        if (!lines.length) {
            this._canvas.show({width: clock.ink.width, height: clock.ink.height, texts});
            return;
        }
        const gap = unit * SPLIT.gap;
        const rule = clock.ink.width + gap;
        const side = column(lines.map((line, index) => ({...line, gap: index ? unit * SPLIT.lineGap : 0})),
            Pango.Alignment.LEFT, rule + gap);
        // The side column is centered on the digits.
        const shift = (clock.ink.height - side.height) / 2;
        texts.push(...side.texts.map(text => ({...text, y: text.y + shift})));
        this._canvas.show({
            width: rule + gap + side.width,
            height: clock.ink.height,
            texts,
            lines: [{x1: rule, y1: 0, x2: rule, y2: clock.ink.height,
                width: Math.max(1, unit * 0.002), color: accent, alpha: 0.5}],
        });
    }
}

/** A big time over one line of details: AM | Thursday | 12 November 2026. */
export class InfoFace implements ClockFace {
    private readonly _canvas = new Canvas();
    readonly actor = this._canvas.actor;
    readonly drawsDate = true;

    render(time: FaceTime, style: FaceStyle) {
        const {unit} = style;
        const items: ColumnItem[] = [{
            block: this._canvas.text(timeText(time), style.font,
                {size: unit * INFO.time, defaultWeight: 800, spacing: style.letterSpacing}),
            color: parseColor(style.color), alpha: style.timeOpacity,
        }];
        const details = [meridiem(time)];
        if (style.showDate)
            details.push(formatDate(time.now, style.dateFormat, '%A  |  %-d %B %Y'));
        const line = details.filter(detail => detail).join('  |  ');
        if (line) {
            items.push({
                block: this._canvas.text(line, style.smallFont,
                    {size: unit * INFO.text, defaultWeight: 600, spacing: 0.12}),
                color: parseColor(style.accent), alpha: 0.9, gap: unit * INFO.gap,
            });
        }
        this._canvas.show(column(items, style.align));
    }
}

/** The hours in Roman numerals, a short rule, and the minutes in small spaced numerals. */
export class RomanFace implements ClockFace {
    private readonly _canvas = new Canvas();
    readonly actor = this._canvas.actor;
    readonly drawsDate = false;

    render(time: FaceTime, style: FaceStyle) {
        const {unit} = style;
        const [color, accent] = [parseColor(style.color), parseColor(style.accent)];
        const gap = unit * ROMAN.gap;
        const scene = column([
            {
                block: this._canvas.text(roman(displayHour(time)), style.font,
                    {size: unit * ROMAN.hours, defaultWeight: 300, spacing: 0.06 + style.letterSpacing}),
                color, alpha: style.timeOpacity,
            },
            {
                block: this._canvas.text(roman(time.minute), style.smallFont,
                    {size: unit * ROMAN.minutes, defaultWeight: 600, spacing: 0.35}),
                color: accent, alpha: 0.9, gap: 3 * gap,
            },
        ], style.align);
        const hours = scene.texts[0].block.ink;
        const ruleY = hours.height + 1.5 * gap;
        const rule = Math.min(unit * ROMAN.rule, scene.width);
        const x = alignOffset(style.align, scene.width, rule);
        this._canvas.show({
            ...scene,
            lines: [{x1: x, y1: ruleY, x2: x + rule, y2: ruleY, width: Math.max(1, unit * 0.002), color: accent, alpha: 0.7}],
        });
    }
}
