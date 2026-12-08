import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import type {ClockLayer} from './clock.js';

const IDLE_TIMEOUT_SECONDS = 120;
const SCROLL_STEP = 1.06;

export interface MonitorInfo {
    index: number;
    x: number;
    y: number;
    width: number;
    height: number;
}

/**
 * Full-screen modal view for placing the clock.
 *
 * Windows and desktop icons (DING) cover the real desktop and swallow its
 * clicks, so this shows the wallpaper, clock and subject above everything
 * while the user drags to move and scrolls to resize.
 */
export class EditSession {
    private readonly _overlay: St.Widget;
    private readonly _bgManager: Background.BackgroundManager;
    private _grab: Clutter.Grab | null = null;
    private _drag: {x: number; y: number; alignX: number; alignY: number} | null = null;
    private _timeoutId = 0;
    private _sessionModeId = 0;

    /** If the modal grab fails, `onDone` runs from the main loop right after construction. */
    constructor(
        monitor: MonitorInfo,
        private readonly _stack: St.Widget,
        private readonly _clock: ClockLayer,
        private readonly _onDone: () => void,
    ) {
        this._overlay = new St.Widget({
            reactive: true,
            can_focus: true,
            x: monitor.x,
            y: monitor.y,
            width: monitor.width,
            height: monitor.height,
        });
        const backdrop = new St.Widget({width: monitor.width, height: monitor.height});
        this._overlay.add_child(backdrop);
        this._bgManager = new Background.BackgroundManager({
            container: backdrop,
            monitorIndex: monitor.index,
            controlPosition: false,
        });
        this._overlay.add_child(_stack);
        _stack.set_position(0, 0);
        this._overlay.add_child(this._buildHint());
        _clock.actor.add_style_class_name('parallax-clock-editing');

        this._overlay.connect('button-press-event', (_actor, event: Clutter.Event) => this._onButtonPress(event));
        this._overlay.connect('motion-event', (_actor, event: Clutter.Event) => this._onMotion(event));
        this._overlay.connect('button-release-event', (_actor, event: Clutter.Event) => this._onButtonRelease(event));
        this._overlay.connect('scroll-event', (_actor, event: Clutter.Event) => this._onScroll(event));
        this._overlay.connect('key-press-event', (_actor, event: Clutter.Event) => this._onKeyPress(event));
        this._sessionModeId = Main.sessionMode.connect('updated', () => {
            if (Main.sessionMode.isLocked)
                this._onDone();
        });

        Main.layoutManager.addTopChrome(this._overlay);
        const grab = Main.pushModal(this._overlay, {actionMode: Shell.ActionMode.POPUP});
        if (grab.get_seat_state() === Clutter.GrabState.ALL) {
            this._grab = grab;
            this._overlay.grab_key_focus();
            this._restartTimeout(IDLE_TIMEOUT_SECONDS);
        } else {
            // Another grab is active; without input this view would be a trap.
            Main.popModal(grab);
            this._restartTimeout(0);
        }
    }

    destroy() {
        if (this._timeoutId) {
            GLib.source_remove(this._timeoutId);
            this._timeoutId = 0;
        }
        if (this._sessionModeId) {
            Main.sessionMode.disconnect(this._sessionModeId);
            this._sessionModeId = 0;
        }
        if (this._grab) {
            Main.popModal(this._grab);
            this._grab = null;
        }
        this._clock.actor.remove_style_class_name('parallax-clock-editing');
        this._overlay.remove_child(this._stack);
        this._bgManager.destroy();
        Main.layoutManager.removeChrome(this._overlay);
        this._overlay.destroy();
    }

    private _buildHint(): St.Widget {
        const hint = new St.BoxLayout({style_class: 'parallax-clock-editor-hint'});
        hint.add_child(new St.Label({
            text: 'Drag to move · Scroll to resize · Esc when done',
            y_align: Clutter.ActorAlign.CENTER,
        }));
        const done = new St.Button({label: 'Done', style_class: 'parallax-clock-editor-done', can_focus: true});
        done.connect('clicked', () => this._onDone());
        hint.add_child(done);
        hint.add_constraint(new Clutter.AlignConstraint({
            source: this._overlay,
            align_axis: Clutter.AlignAxis.X_AXIS,
            factor: 0.5,
        }));
        hint.add_constraint(new Clutter.AlignConstraint({
            source: this._overlay,
            align_axis: Clutter.AlignAxis.Y_AXIS,
            factor: 0.94,
        }));
        return hint;
    }

    /** Finishes after `seconds` without input. */
    private _restartTimeout(seconds: number) {
        if (this._timeoutId)
            GLib.source_remove(this._timeoutId);
        this._timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, seconds, () => {
            this._timeoutId = 0;
            this._onDone();
            return GLib.SOURCE_REMOVE;
        });
    }

    private _onButtonPress(event: Clutter.Event) {
        this._restartTimeout(IDLE_TIMEOUT_SECONDS);
        if (event.get_button() !== Clutter.BUTTON_PRIMARY)
            return Clutter.EVENT_PROPAGATE;
        const [x, y] = event.get_coords();
        const [alignX, alignY] = this._clock.alignment;
        this._drag = {x, y, alignX, alignY};
        return Clutter.EVENT_STOP;
    }

    private _onMotion(event: Clutter.Event) {
        if (!this._drag)
            return Clutter.EVENT_PROPAGATE;
        this._restartTimeout(IDLE_TIMEOUT_SECONDS);
        const [x, y] = event.get_coords();
        const {width, height} = this._clock.bounds;
        // Alignment factors spread over the space the clock does not cover.
        const freeX = this._overlay.width - width;
        const freeY = this._overlay.height - height;
        this._clock.setAlignment(
            freeX > 0 ? this._drag.alignX + (x - this._drag.x) / freeX : 0.5,
            freeY > 0 ? this._drag.alignY + (y - this._drag.y) / freeY : 0.5);
        return Clutter.EVENT_STOP;
    }

    private _onButtonRelease(event: Clutter.Event) {
        if (event.get_button() !== Clutter.BUTTON_PRIMARY || !this._drag)
            return Clutter.EVENT_PROPAGATE;
        this._drag = null;
        return Clutter.EVENT_STOP;
    }

    private _onScroll(event: Clutter.Event) {
        this._restartTimeout(IDLE_TIMEOUT_SECONDS);
        // Wheels also send smooth events; skip the emulated discrete copies.
        if (event.is_pointer_emulated())
            return Clutter.EVENT_STOP;
        let steps: number;
        switch (event.get_scroll_direction()) {
        case Clutter.ScrollDirection.UP:
            steps = 1;
            break;
        case Clutter.ScrollDirection.DOWN:
            steps = -1;
            break;
        case Clutter.ScrollDirection.SMOOTH:
            steps = -event.get_scroll_delta()[1];
            break;
        default:
            return Clutter.EVENT_PROPAGATE;
        }
        this._clock.setScale(this._clock.scale * SCROLL_STEP ** steps);
        return Clutter.EVENT_STOP;
    }

    private _onKeyPress(event: Clutter.Event) {
        const key = event.get_key_symbol();
        if (key === Clutter.KEY_Escape || key === Clutter.KEY_Return || key === Clutter.KEY_KP_Enter) {
            this._onDone();
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }
}
