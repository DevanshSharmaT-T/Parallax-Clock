import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {clamp} from './geometry.js';

// Font sizes as a fraction of FaceStyle.unit.
const TIME_SIZE = 0.2;
const STACKED_TIME_SIZE = 0.17;
// Pango line_height factor that pulls stacked hours and minutes together.
const STACKED_LINE_HEIGHT = 0.8;
// The mixed face's hours, against the font's own weight for the minutes.
const THIN_WEIGHT = 200;

export type FaceName = 'classic' | 'mixed';

export interface FaceTime {
    /** 0 to 23, whatever the time format. */
    hour: number;
    minute: number;
    use24h: boolean;
}

export interface FaceStyle {
    /** Family, weight and style of the clock font; the size is unset. */
    font: Pango.FontDescription;
    /** Monitor height times clock-scale, in pixels. */
    unit: number;
    color: string;
    stacked: boolean;
    align: Pango.Alignment;
}

/** One way of drawing the time. The clock layer places the actor and the date. */
export interface ClockFace {
    readonly actor: Clutter.Actor;
    render(time: FaceTime, style: FaceStyle): void;
}

export function createFace(name: FaceName): ClockFace {
    switch (name) {
    case 'mixed':
        return new DigitsFace(true);
    default:
        return new DigitsFace(false);
    }
}

/** Hours and minutes as text, on one line or stacked; `mixed` makes the hours thin. */
class DigitsFace implements ClockFace {
    readonly actor = new St.Label({style_class: 'parallax-clock-time'});

    constructor(private readonly _mixed: boolean) {
        this.actor.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
    }

    render(time: FaceTime, style: FaceStyle) {
        const size = Math.round(style.unit * (style.stacked ? STACKED_TIME_SIZE : TIME_SIZE));
        this.actor.style = `${cssFont(style.font)} font-size: ${size}px; color: ${style.color};`;
        this.actor.clutter_text.line_alignment = style.align;
        const hour = displayHour(time);
        let hours = style.stacked || time.use24h ? pad(hour) : `${hour}`;
        hours += style.stacked ? '\n' : ':';
        if (this._mixed)
            hours = `<span weight="${THIN_WEIGHT}">${hours}</span>`;
        this.actor.clutter_text.set_markup(style.stacked
            ? `<span line_height="${STACKED_LINE_HEIGHT}">${hours}${pad(time.minute)}</span>`
            : `${hours}${pad(time.minute)}`);
    }
}

/** CSS for a font description; `maxWeight` caps the weight, e.g. for small text. */
export function cssFont(desc: Pango.FontDescription, maxWeight = 900): string {
    const fields = desc.get_set_fields();
    const family = fields & Pango.FontMask.FAMILY ? desc.get_family() : null;
    const weight = fields & Pango.FontMask.WEIGHT ? desc.get_weight() : Pango.Weight.BOLD;
    const italic = fields & Pango.FontMask.STYLE && desc.get_style() !== Pango.Style.NORMAL;
    return [
        family ? `font-family: "${family.replace(/["\\]/g, '\\$&')}";` : '',
        `font-weight: ${cssWeight(Math.min(weight, maxWeight))};`,
        `font-style: ${italic ? 'italic' : 'normal'};`,
    ].join(' ');
}

/** St only accepts multiples of 100 for font-weight. */
function cssWeight(weight: number): number {
    return clamp(Math.round(weight / 100) * 100, 100, 900);
}

function displayHour({hour, use24h}: FaceTime): number {
    return use24h ? hour : hour % 12 || 12;
}

function pad(value: number): string {
    return `${value}`.padStart(2, '0');
}
