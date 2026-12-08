import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GnomeDesktop from 'gi://GnomeDesktop';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import type {FaceName} from './faceNames.js';
import {createFace, cssFont, type ClockFace} from './faces.js';
import {clamp, type Rect} from './geometry.js';
import {formatDate} from './timeFormat.js';
import {partOfDay} from './words.js';

// Date font size as a fraction of the monitor height, before clock-scale.
const DATE_SIZE = 0.026;
// Letter spacing of the greeting, in em.
const GREETING_SPACING = 0.3;

const MIN_SCALE = 0.3;
const MAX_SCALE = 3.0;

/** The date and a clock face, aligned inside the container passed to the constructor. */
export class ClockLayer {
    readonly actor: St.Widget;
    private readonly _date: St.Label;
    private readonly _greeting: St.Label;
    private _face: ClockFace;
    private _faceName: FaceName;
    private readonly _xAlign: Clutter.AlignConstraint;
    private readonly _yAlign: Clutter.AlignConstraint;
    private readonly _wallClock = new GnomeDesktop.WallClock();
    private readonly _interface = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
    private _signals: [GObject.Object, number][] = [];
    private _monitorHeight = 1080;
    private _scale: number;
    private _color = '#ffffff';
    private _accent = '#ff9a3c';

    constructor(private readonly _settings: Gio.Settings, container: Clutter.Actor) {
        this.actor = new St.Widget({
            style_class: 'parallax-clock',
            layout_manager: new Clutter.BoxLayout({orientation: Clutter.Orientation.VERTICAL}),
        });
        this._date = new St.Label({style_class: 'parallax-clock-date'});
        this._date.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        this.actor.add_child(this._date);
        this._greeting = new St.Label({style_class: 'parallax-clock-greeting'});
        this._greeting.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        this.actor.add_child(this._greeting);
        this._faceName = _settings.get_string('clock-face') as FaceName;
        this._face = createFace(this._faceName);
        this.actor.add_child(this._face.actor);

        // Alignment factors keep the whole clock on screen: 0 is the left or
        // top edge of the container, 1 the right or bottom edge.
        this._xAlign = new Clutter.AlignConstraint({source: container, align_axis: Clutter.AlignAxis.X_AXIS});
        this._yAlign = new Clutter.AlignConstraint({source: container, align_axis: Clutter.AlignAxis.Y_AXIS});
        this.actor.add_constraint(this._xAlign);
        this.actor.add_constraint(this._yAlign);

        this._scale = _settings.get_double('clock-scale');
        this._signals.push(
            [_settings, _settings.connect('changed', (_s, key: string) => this._onSettingChanged(key))],
            [this._interface, this._interface.connect('changed::clock-format', () => this._render())],
            [this._wallClock, this._wallClock.connect('notify::clock', () => this._render())],
        );

        this._applyAlignment();
        this._applyLayout();
        this._render();
    }

    /** Clock bounds inside the container. */
    get bounds(): Rect {
        const box = this.actor.get_allocation_box();
        return {x: box.x1, y: box.y1, width: box.get_width(), height: box.get_height()};
    }

    get alignment(): [number, number] {
        return [this._xAlign.factor, this._yAlign.factor];
    }

    get scale(): number {
        return this._scale;
    }

    /** Font sizes follow the monitor height. */
    setMonitorHeight(height: number) {
        if (height !== this._monitorHeight) {
            this._monitorHeight = height;
            this._render();
        }
    }

    /** The clock color, and the second color of two-color faces. */
    setColors(color: string, accent: string) {
        if (color !== this._color || accent !== this._accent) {
            this._color = color;
            this._accent = accent;
            this._render();
        }
    }

    /** Previews a position without saving it; see saveLayout(). */
    setAlignment(x: number, y: number) {
        this._xAlign.factor = clamp(x, 0, 1);
        this._yAlign.factor = clamp(y, 0, 1);
    }

    /** Previews a size without saving it; see saveLayout(). */
    setScale(scale: number) {
        this._scale = clamp(scale, MIN_SCALE, MAX_SCALE);
        this._render();
    }

    saveLayout() {
        const round = (value: number) => Math.round(value * 1000) / 1000;
        this._settings.set_double('clock-x', round(this._xAlign.factor));
        this._settings.set_double('clock-y', round(this._yAlign.factor));
        this._settings.set_double('clock-scale', round(this._scale));
    }

    destroy() {
        for (const [object, id] of this._signals)
            object.disconnect(id);
        this._signals = [];
        // Stops the wall clock's timer now rather than whenever it is collected.
        this._wallClock.run_dispose();
        this.actor.destroy();
    }

    private _onSettingChanged(key: string) {
        switch (key) {
        case 'clock-x':
        case 'clock-y':
            this._applyAlignment();
            break;
        case 'clock-scale':
            this._scale = this._settings.get_double('clock-scale');
            this._render();
            break;
        case 'clock-face':
            this._replaceFace();
            this._applyLayout();
            this._render();
            break;
        case 'text-align':
        case 'date-position':
        case 'show-greeting':
            this._applyLayout();
            this._render();
            break;
        case 'clock-font':
        case 'small-font':
        case 'date-format':
        case 'letter-spacing':
        case 'fade':
        case 'time-opacity':
        case 'clock-opacity':
        case 'stack-digits':
        case 'time-format':
            this._render();
            break;
        }
    }

    private _applyAlignment() {
        this.setAlignment(this._settings.get_double('clock-x'), this._settings.get_double('clock-y'));
    }

    private _replaceFace() {
        const name = this._settings.get_string('clock-face') as FaceName;
        if (name === this._faceName)
            return;
        this._face.actor.destroy();
        this._faceName = name;
        this._face = createFace(name);
        this.actor.add_child(this._face.actor);
    }

    /** Lines the lines up, puts the date above or below the face and the greeting on top. */
    private _applyLayout() {
        const align = this._settings.get_string('text-align');
        this._date.x_align = this._greeting.x_align = this._face.actor.x_align = actorAlign(align);
        this._date.clutter_text.line_alignment = lineAlign(align);
        if (this._settings.get_string('date-position') === 'below')
            this.actor.set_child_above_sibling(this._date, this._face.actor);
        else
            this.actor.set_child_below_sibling(this._date, this._face.actor);
        this.actor.set_child_at_index(this._greeting, 0);
    }

    private _render() {
        const now = GLib.DateTime.new_now_local();
        const font = Pango.FontDescription.from_string(this._settings.get_string('clock-font'));
        const smallName = this._settings.get_string('small-font');
        const smallFont = smallName ? Pango.FontDescription.from_string(smallName) : font.copy() ?? font;
        if (!smallName)
            smallFont.unset_fields(Pango.FontMask.WEIGHT);
        const showDate = this._settings.get_string('date-position') !== 'hidden';
        const time = {now, hour: now.get_hour(), minute: now.get_minute(), use24h: this._use24h()};
        const style = {
            font,
            smallFont,
            unit: this._monitorHeight * this._scale,
            color: this._color,
            accent: this._accent,
            stacked: this._settings.get_boolean('stack-digits'),
            align: lineAlign(this._settings.get_string('text-align')),
            showDate,
            dateFormat: this._settings.get_string('date-format'),
            letterSpacing: this._settings.get_double('letter-spacing'),
            fade: this._settings.get_double('fade'),
            timeOpacity: this._settings.get_double('time-opacity'),
        };
        this._face.render(time, style);

        this._date.visible = showDate && !this._face.drawsDate;
        if (this._date.visible) {
            const dateSize = Math.max(8, Math.round(this._monitorHeight * DATE_SIZE * this._scale));
            this._date.style = `${cssFont(smallFont, 600)} font-size: ${dateSize}px; color: ${this._color};`;
            this._date.text = formatDate(now, style.dateFormat, '%A, %B %-d');
        }
        this._greeting.visible = this._settings.get_boolean('show-greeting') && !this._face.drawsGreeting;
        if (this._greeting.visible) {
            const size = Math.max(8, Math.round(this._monitorHeight * DATE_SIZE * this._scale));
            this._greeting.style = `${cssFont(smallFont, 600)} font-size: ${size}px; ` +
                `letter-spacing: ${Math.round(size * GREETING_SPACING)}px; color: ${this._accent};`;
            this._greeting.text = `GOOD ${partOfDay(now.get_hour()).toUpperCase()}`;
        }
        this.actor.opacity = Math.round(this._settings.get_double('clock-opacity') * 255);
    }

    private _use24h(): boolean {
        switch (this._settings.get_string('time-format')) {
        case '12h':
            return false;
        case '24h':
            return true;
        default:
            return this._interface.get_string('clock-format') === '24h';
        }
    }
}

function actorAlign(align: string): Clutter.ActorAlign {
    return align === 'left' ? Clutter.ActorAlign.START
        : align === 'right' ? Clutter.ActorAlign.END : Clutter.ActorAlign.CENTER;
}

function lineAlign(align: string): Pango.Alignment {
    return align === 'left' ? Pango.Alignment.LEFT
        : align === 'right' ? Pango.Alignment.RIGHT : Pango.Alignment.CENTER;
}
