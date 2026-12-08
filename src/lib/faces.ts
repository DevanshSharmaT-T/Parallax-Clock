import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';
import St from 'gi://St';

import type {FaceName} from './faceNames.js';
import {clamp} from './geometry.js';
import {timeInWords} from './words.js';

// Font sizes as a fraction of FaceStyle.unit.
const TIME_SIZE = 0.2;
const STACKED_TIME_SIZE = 0.17;
// Pango line_height factor that pulls stacked hours and minutes together.
const STACKED_LINE_HEIGHT = 0.8;
// The mixed face's hours, against the font's own weight for the minutes.
const THIN_WEIGHT = 200;
// Outline stroke width as a fraction of the font size.
const OUTLINE_WIDTH = 0.025;
const WORDS_SIZE = 0.11;
const WORDS_LINE_HEIGHT = 0.9;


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
    case 'outline':
        return new OutlineFace();
    case 'words':
        return new WordsFace();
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
        this.actor.clutter_text.set_markup(digitsMarkup(time, style.stacked, this._mixed));
    }
}

/** The time in words, such as EIGHT above FORTY-TWO. */
class WordsFace implements ClockFace {
    readonly actor = new St.Label({style_class: 'parallax-clock-time'});

    constructor() {
        this.actor.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
    }

    render(time: FaceTime, style: FaceStyle) {
        const size = Math.round(style.unit * WORDS_SIZE);
        this.actor.style = `${cssFont(style.font)} font-size: ${size}px; color: ${style.color};`;
        this.actor.clutter_text.line_alignment = style.align;
        const text = timeInWords(time.hour, time.minute).join('\n').toUpperCase();
        this.actor.clutter_text.set_markup(`<span line_height="${WORDS_LINE_HEIGHT}">${text}</span>`);
    }
}

/** The parts of a GJS cairo context the faces use; its types declare none. */
interface CairoContext {
    moveTo(x: number, y: number): void;
    setSourceRGBA(red: number, green: number, blue: number, alpha: number): void;
    setLineWidth(width: number): void;
    setLineJoin(join: number): void;
    stroke(): void;
    $dispose(): void;
}

/** The digits as hollow shapes: only the outline of each glyph is drawn. */
class OutlineFace implements ClockFace {
    readonly actor = new St.DrawingArea({style_class: 'parallax-clock-time'});
    private _font = new Pango.FontDescription();
    private _markup = '';
    private _align = Pango.Alignment.CENTER;
    private _color: [number, number, number] = [1, 1, 1];
    private _stroke = 1;

    constructor() {
        this.actor.connect('repaint', () => this._paint());
    }

    render(time: FaceTime, style: FaceStyle) {
        const size = style.unit * (style.stacked ? STACKED_TIME_SIZE : TIME_SIZE);
        this._font = style.font.copy() ?? new Pango.FontDescription();
        if (!(this._font.get_set_fields() & Pango.FontMask.WEIGHT))
            this._font.set_weight(Pango.Weight.BOLD);
        this._font.set_absolute_size(size * Pango.SCALE);
        this._markup = digitsMarkup(time, style.stacked, false);
        this._align = style.align;
        this._color = parseColor(style.color);
        this._stroke = Math.max(1, size * OUTLINE_WIDTH);

        // The stroke is centered on the glyph edges, so half of it spills out.
        const [width, height] = this._configure(this.actor.create_pango_layout(null)).get_pixel_size();
        this.actor.set_size(Math.ceil(width + this._stroke), Math.ceil(height + this._stroke));
        this.actor.queue_repaint();
    }

    private _configure(layout: Pango.Layout): Pango.Layout {
        layout.set_font_description(this._font);
        layout.set_alignment(this._align);
        layout.set_markup(this._markup, -1);
        return layout;
    }

    private _paint() {
        const cr = this.actor.get_context();
        const layout = this._configure(PangoCairo.create_layout(cr));
        const context = cr as unknown as CairoContext;
        context.moveTo(this._stroke / 2, this._stroke / 2);
        PangoCairo.layout_path(cr, layout);
        context.setSourceRGBA(...this._color, 1);
        context.setLineWidth(this._stroke);
        context.setLineJoin(Cairo.LineJoin.ROUND);
        context.stroke();
        context.$dispose();
    }
}

/** Pango markup for the digits; `mixed` makes the hours thin. */
function digitsMarkup(time: FaceTime, stacked: boolean, mixed: boolean): string {
    const hour = displayHour(time);
    let hours = stacked || time.use24h ? pad(hour) : `${hour}`;
    hours += stacked ? '\n' : ':';
    if (mixed)
        hours = `<span weight="${THIN_WEIGHT}">${hours}</span>`;
    return stacked
        ? `<span line_height="${STACKED_LINE_HEIGHT}">${hours}${pad(time.minute)}</span>`
        : `${hours}${pad(time.minute)}`;
}

/** Components from 0 to 1 of a CSS color such as '#rrggbb'. */
function parseColor(color: string): [number, number, number] {
    const [ok, parsed] = Clutter.color_from_string(color);
    return ok ? [parsed.red / 255, parsed.green / 255, parsed.blue / 255] : [1, 1, 1];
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
