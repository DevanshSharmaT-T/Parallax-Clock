import Cairo from 'cairo';
import Clutter from 'gi://Clutter';
import type GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import PangoCairo from 'gi://PangoCairo';
import St from 'gi://St';

import {parseColor, type CairoContext} from './canvas.js';
import {
    BoldFace, InfoFace, PosterFace, RomanFace, ScriptFace, SplitFace, TechFace, TwoToneFace,
} from './canvasFaces.js';
import type {FaceName} from './faceNames.js';
import {clamp} from './geometry.js';
import {BinaryFace, DotsFace, FlipFace, RingsFace, SegmentFace} from './shapeFaces.js';
import {displayHour, pad, type ClockTime} from './timeFormat.js';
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
// Analog dial diameter, and its parts as a fraction of the radius.
const ANALOG_SIZE = 0.32;
const HOUR_HAND = {length: 0.5, width: 0.07};
const MINUTE_HAND = {length: 0.78, width: 0.045};
const HUB_RADIUS = 0.07;

export interface FaceTime extends ClockTime {
    now: GLib.DateTime;
}

export interface FaceStyle {
    /** Family, weight and style of the clock font; the size is unset. */
    font: Pango.FontDescription;
    /** Font of small lines such as the date. Without a weight of its own, faces pick one. */
    smallFont: Pango.FontDescription;
    /** Monitor height times clock-scale, in pixels. */
    unit: number;
    color: string;
    /** Second color, for faces with two. */
    accent: string;
    stacked: boolean;
    align: Pango.Alignment;
    /** False when the date is set to hidden. */
    showDate: boolean;
    /** The date pattern chosen in the settings; empty for the face's own. */
    dateFormat: string;
    /** Extra space between the letters of the time, in em. */
    letterSpacing: number;
    /** How much faces that fade the time fade it towards its bottom, 0 to 1. */
    fade: number;
    /** Opacity of the time, or of what stands for it, such as the analog hands. */
    timeOpacity: number;
    /** A greeting of the user's own; empty to greet by the time of day. */
    customGreeting: string;
}

/** One way of drawing the time. The clock layer places the actor and the date. */
export interface ClockFace {
    readonly actor: Clutter.Actor;
    /** The face lays out the date itself, so the clock layer shows none. */
    readonly drawsDate: boolean;
    /** The face greets by itself, so the clock layer shows no greeting. */
    readonly drawsGreeting?: boolean;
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
    case 'analog':
        return new AnalogFace();
    case 'bold':
        return new BoldFace();
    case 'twotone':
        return new TwoToneFace();
    case 'poster':
        return new PosterFace();
    case 'script':
        return new ScriptFace();
    case 'tech':
        return new TechFace();
    case 'split':
        return new SplitFace();
    case 'info':
        return new InfoFace();
    case 'segment':
        return new SegmentFace();
    case 'dots':
        return new DotsFace();
    case 'binary':
        return new BinaryFace();
    case 'rings':
        return new RingsFace();
    case 'flip':
        return new FlipFace();
    case 'roman':
        return new RomanFace();
    default:
        return new DigitsFace(false);
    }
}

/** Hours and minutes as text, on one line or stacked; `mixed` makes the hours thin. */
class DigitsFace implements ClockFace {
    readonly actor = new St.Label({style_class: 'parallax-clock-time'});
    readonly drawsDate = false;

    constructor(private readonly _mixed: boolean) {
        this.actor.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
    }

    render(time: FaceTime, style: FaceStyle) {
        const size = Math.round(style.unit * (style.stacked ? STACKED_TIME_SIZE : TIME_SIZE));
        this.actor.style = labelStyle(style, size);
        this.actor.opacity = Math.round(style.timeOpacity * 255);
        this.actor.clutter_text.set_markup(digitsMarkup(time, style.stacked, this._mixed));
    }
}

/** The time in words, such as EIGHT above FORTY-TWO. */
class WordsFace implements ClockFace {
    readonly actor = new St.Label({style_class: 'parallax-clock-time'});
    readonly drawsDate = false;

    constructor() {
        this.actor.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
    }

    render(time: FaceTime, style: FaceStyle) {
        const size = Math.round(style.unit * WORDS_SIZE);
        this.actor.style = labelStyle(style, size);
        this.actor.opacity = Math.round(style.timeOpacity * 255);
        const text = timeInWords(time.hour, time.minute).join('\n').toUpperCase();
        this.actor.clutter_text.set_markup(`<span line_height="${WORDS_LINE_HEIGHT}">${text}</span>`);
    }
}

/** The digits as hollow shapes: only the outline of each glyph is drawn. */
class OutlineFace implements ClockFace {
    readonly actor = new St.DrawingArea({style_class: 'parallax-clock-time'});
    readonly drawsDate = false;
    private _font = new Pango.FontDescription();
    private _markup = '';
    private _align = Pango.Alignment.CENTER;
    private _color: [number, number, number] = [1, 1, 1];
    private _stroke = 1;
    private _spacing = 0;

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
        this._spacing = Math.round(size * style.letterSpacing * Pango.SCALE);
        this.actor.opacity = Math.round(style.timeOpacity * 255);

        // The stroke is centered on the glyph edges, so half of it spills out.
        const [width, height] = this._configure(this.actor.create_pango_layout(null)).get_pixel_size();
        this.actor.set_size(Math.ceil(width + this._stroke), Math.ceil(height + this._stroke));
        this.actor.queue_repaint();
    }

    private _configure(layout: Pango.Layout): Pango.Layout {
        layout.set_font_description(this._font);
        layout.set_alignment(this._align);
        layout.set_markup(this._markup, -1);
        if (this._spacing) {
            const attrs = layout.get_attributes() ?? new Pango.AttrList();
            attrs.insert(Pango.attr_letter_spacing_new(this._spacing));
            layout.set_attributes(attrs);
        }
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

/** A dial with twelve hour marks and two hands. */
class AnalogFace implements ClockFace {
    readonly actor = new St.DrawingArea({style_class: 'parallax-clock-time'});
    readonly drawsDate = false;
    private _hour = 0;
    private _minute = 0;
    private _color: [number, number, number] = [1, 1, 1];

    constructor() {
        this.actor.connect('repaint', () => this._paint());
    }

    render(time: FaceTime, style: FaceStyle) {
        this._hour = time.hour;
        this._minute = time.minute;
        this._color = parseColor(style.color);
        this.actor.opacity = Math.round(style.timeOpacity * 255);
        const size = Math.round(style.unit * ANALOG_SIZE);
        this.actor.set_size(size, size);
        this.actor.queue_repaint();
    }

    private _paint() {
        const cr = this.actor.get_context() as unknown as CairoContext;
        const [width] = this.actor.get_surface_size();
        const center = width / 2;
        // The widest mark is half outside its circle; keep it inside the actor.
        const radius = center / 1.03;
        // Angle 0 points at 12 and grows clockwise.
        const line = (angle: number, from: number, to: number, lineWidth: number) => {
            const [x, y] = [Math.sin(angle), -Math.cos(angle)];
            cr.moveTo(center + x * from * radius, center + y * from * radius);
            cr.lineTo(center + x * to * radius, center + y * to * radius);
            cr.setLineWidth(lineWidth * radius);
            cr.stroke();
        };

        cr.setSourceRGBA(...this._color, 1);
        cr.setLineCap(Cairo.LineCap.ROUND);
        for (let mark = 0; mark < 12; mark++) {
            const quarter = mark % 3 === 0;
            line(mark * Math.PI / 6, quarter ? 0.8 : 0.88, 0.97, quarter ? 0.05 : 0.025);
        }
        const minuteAngle = this._minute * Math.PI / 30;
        line((this._hour % 12) * Math.PI / 6 + minuteAngle / 12, 0, HOUR_HAND.length, HOUR_HAND.width);
        line(minuteAngle, 0, MINUTE_HAND.length, MINUTE_HAND.width);
        cr.arc(center, center, HUB_RADIUS * radius, 0, 2 * Math.PI);
        cr.fill();
        cr.$dispose();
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

/**
 * CSS for a face drawn as an St label, `size` pixels high. The lines are
 * aligned here: St resets line_alignment from text-align on every restyle.
 */
function labelStyle(style: FaceStyle, size: number): string {
    const align = style.align === Pango.Alignment.LEFT ? 'left'
        : style.align === Pango.Alignment.RIGHT ? 'right' : 'center';
    return `${cssFont(style.font)} font-size: ${size}px; color: ${style.color}; ` +
        `letter-spacing: ${Math.round(size * style.letterSpacing)}px; text-align: ${align};`;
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
