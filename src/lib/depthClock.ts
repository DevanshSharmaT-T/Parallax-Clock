import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Meta from 'gi://Meta';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {isNotFound} from './async.js';
import {ClockLayer} from './clock.js';
import {pickAccentColor, pickClockColor} from './color.js';
import {EditSession, type MonitorInfo} from './editMode.js';
import {ForegroundLayer} from './foreground.js';
import {ALIGNABLE_OPTIONS, gridMean, screenToImage, wallpaperRect, type Rect} from './geometry.js';
import {BackendMissingError, Segmenter, type Segmentation} from './segmenter.js';
import {WallpaperWatcher, type Wallpaper} from './wallpaper.js';

// When the subject would hide more than this share of the clock, the
// legibility guard draws the whole clock instead.
const GUARD_COVERAGE = 0.5;
const WALLPAPER_DEBOUNCE_MS = 300;

function backgroundGroup(): Meta.BackgroundGroup {
    // LayoutManager keeps the desktop wallpaper actors here, below all windows.
    return (Main.layoutManager as unknown as {_backgroundGroup: Meta.BackgroundGroup})._backgroundGroup;
}

/**
 * The depth clock on the primary monitor: a layer stack placed just above the
 * wallpaper, holding the clock and, above it, the wallpaper's subject.
 */
export class DepthClock {
    private readonly _stack = new St.Widget({clip_to_allocation: true});
    private readonly _clock: ClockLayer;
    private readonly _foreground = new ForegroundLayer();
    private readonly _wallpaper: WallpaperWatcher;
    private readonly _segmenter: Segmenter;
    private _signals: [GObject.Object, number][] = [];
    private _monitor: MonitorInfo | null = null;
    private _current: Wallpaper | null = null;
    private _segmentation: Segmentation | null = null;
    private _segmentingFor: string | null = null;
    private _segmentedFor: string | null = null;
    private _placement: Rect | null = null;
    private _editor: EditSession | null = null;
    private _wallpaperTimeoutId = 0;
    private _appearanceIdleId = 0;
    private _reportedMissingBackend = false;
    private _destroyed = false;

    constructor(private readonly _settings: Gio.Settings, extensionPath: string) {
        this._segmenter = new Segmenter(GLib.build_filenamev([extensionPath, 'worker', 'segment.py']));
        this._wallpaper = new WallpaperWatcher(fileRewritten => {
            if (fileRewritten) {
                // Same path, new pixels: the old result no longer applies.
                this._segmentingFor = null;
                this._segmentedFor = null;
            }
            this._queueWallpaperUpdate();
        });
        this._clock = new ClockLayer(_settings, this._stack);
        this._stack.add_child(this._clock.actor);
        this._stack.add_child(this._foreground.actor);

        const group = backgroundGroup();
        group.add_child(this._stack);
        this._raise();

        this._connect(group, 'child-added', () => this._raise());
        this._connect(Main.layoutManager, 'monitors-changed', () => {
            this._stopEditing();
            this._relayout();
            this._queueWallpaperUpdate();
        });
        this._connect(this._clock.actor, 'notify::allocation', () => this._queueAppearance());
        this._connect(_settings, 'changed', (_settings: Gio.Settings, key: string) => this._onSettingChanged(key));

        // Left over if the shell stopped while editing.
        if (_settings.get_boolean('edit-mode'))
            _settings.set_boolean('edit-mode', false);

        this._relayout();
        this._updateWallpaper();
    }

    destroy() {
        this._destroyed = true;
        this._stopEditing();
        if (this._wallpaperTimeoutId)
            GLib.source_remove(this._wallpaperTimeoutId);
        if (this._appearanceIdleId)
            GLib.source_remove(this._appearanceIdleId);
        for (const [object, id] of this._signals)
            object.disconnect(id);
        this._signals = [];
        this._segmenter.cancel();
        this._wallpaper.destroy();
        this._clock.destroy();
        this._foreground.destroy();
        this._stack.destroy();
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    private _connect(object: GObject.Object, signal: string, callback: (...args: any[]) => void) {
        this._signals.push([object, object.connect(signal, callback)]);
    }

    /** Keeps the stack above wallpaper actors GNOME adds later. */
    private _raise() {
        const group = backgroundGroup();
        if (this._stack.get_parent() === group && group.get_last_child() !== this._stack)
            group.set_child_above_sibling(this._stack, null);
    }

    private _relayout() {
        const monitor = Main.layoutManager.primaryMonitor;
        if (!monitor)
            return;
        this._monitor = monitor;
        if (!this._editor)
            this._stack.set_position(monitor.x, monitor.y);
        this._stack.set_size(monitor.width, monitor.height);
        this._clock.setMonitorHeight(monitor.height);
        this._updatePlacement();
    }

    private _onSettingChanged(key: string) {
        switch (key) {
        case 'enable-depth':
        case 'auto-color':
            // Either one needs the worker's results.
            this._queueWallpaperUpdate();
            this._queueAppearance();
            break;
        case 'legibility-guard':
        case 'clock-color':
        case 'accent-color':
            this._queueAppearance();
            break;
        case 'model':
            this._queueWallpaperUpdate();
            break;
        case 'backend-revision':
            // The backend was just installed: retry even if this image failed before.
            this._segmentedFor = null;
            this._reportedMissingBackend = false;
            this._queueWallpaperUpdate();
            break;
        case 'edit-mode':
            if (this._settings.get_boolean('edit-mode'))
                this._startEditing();
            else
                this._stopEditing();
            break;
        }
    }

    private _queueWallpaperUpdate() {
        if (this._wallpaperTimeoutId)
            GLib.source_remove(this._wallpaperTimeoutId);
        this._wallpaperTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, WALLPAPER_DEBOUNCE_MS, () => {
            this._wallpaperTimeoutId = 0;
            this._updateWallpaper();
            return GLib.SOURCE_REMOVE;
        });
    }

    private async _updateWallpaper() {
        const wallpaper = this._wallpaper.current();
        this._current = wallpaper;
        const model = this._settings.get_string('model');
        const needed = this._settings.get_boolean('enable-depth') || this._settings.get_boolean('auto-color');
        const key = needed && wallpaper.path && ALIGNABLE_OPTIONS.includes(wallpaper.option)
            ? `${model}\n${wallpaper.path}`
            : null;
        if (key === (this._segmentingFor ?? this._segmentedFor)) {
            // Same image, done or in progress; only the picture options may have changed.
            this._updatePlacement();
            return;
        }

        this._segmenter.cancel();
        this._segmentingFor = null;
        this._segmentation = null;
        this._segmentedFor = null;
        this._foreground.clear(true);
        this._updatePlacement();
        if (!key || !wallpaper.path)
            return;

        this._segmentingFor = key;
        try {
            const segmentation = await this._segmenter.segment(wallpaper.path, model);
            if (!segmentation || this._destroyed)
                return;
            this._segmentation = segmentation;
            this._segmentedFor = key;
            this._segmentingFor = null;
            this._updatePlacement();
            if (segmentation.cutout)
                await this._foreground.load(segmentation.cutout);
        } catch (e) {
            this._reportError(e);
        } finally {
            if (this._segmentingFor === key)
                this._segmentingFor = null;
        }
    }

    private _updatePlacement() {
        this._placement = null;
        if (this._segmentation && this._monitor && this._current) {
            const [width, height] = global.display.get_size();
            this._placement = wallpaperRect(
                this._current.option, this._segmentation.source, this._monitor, {width, height});
        }
        if (this._placement)
            this._foreground.setRect(this._placement);
        this._queueAppearance();
    }

    private _queueAppearance() {
        if (this._appearanceIdleId)
            return;
        this._appearanceIdleId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._appearanceIdleId = 0;
            this._updateAppearance();
            return GLib.SOURCE_REMOVE;
        });
    }

    /** Sets the clock color and decides whether the subject covers it. */
    private _updateAppearance() {
        const segmentation = this._segmentation;
        const placement = this._placement;
        let color = this._settings.get_string('clock-color');
        let accent = this._settings.get_string('accent-color');
        let depth = this._settings.get_boolean('enable-depth') && placement !== null;

        if (segmentation && placement) {
            const region = screenToImage(this._clock.bounds, placement, segmentation.source);
            const luminance = gridMean(segmentation.luminance, segmentation.source, region);
            if (this._settings.get_boolean('auto-color') && luminance !== null) {
                color = pickClockColor(luminance, segmentation.accent);
                accent = pickAccentColor(color, segmentation.accent);
            }
            const covered = gridMean(segmentation.foreground, segmentation.source, region) ?? 0;
            if (this._settings.get_boolean('legibility-guard') && covered > GUARD_COVERAGE)
                depth = false;
        }
        this._clock.setColors(color, accent);
        this._foreground.setWanted(depth);
    }

    private _startEditing() {
        if (this._editor)
            return;
        if (!this._monitor) {
            this._settings.set_boolean('edit-mode', false);
            return;
        }
        backgroundGroup().remove_child(this._stack);
        this._editor = new EditSession(this._monitor, this._stack, this._clock,
            () => this._settings.set_boolean('edit-mode', false));
    }

    private _stopEditing() {
        if (!this._editor)
            return;
        const editor = this._editor;
        this._editor = null;
        editor.destroy();
        this._clock.saveLayout();
        backgroundGroup().add_child(this._stack);
        this._raise();
        this._relayout();
        if (this._settings.get_boolean('edit-mode'))
            this._settings.set_boolean('edit-mode', false);
    }

    private _reportError(error: unknown) {
        // A missing wallpaper file is no error: GNOME shows its fallback color.
        if (this._destroyed || isNotFound(error))
            return;
        if (error instanceof BackendMissingError) {
            if (!this._reportedMissingBackend) {
                console.warn(`Parallax Clock: AI backend not ready (${error.message}). ` +
                    'Install it from the extension preferences.');
            }
            this._reportedMissingBackend = true;
            return;
        }
        console.error('Parallax Clock:', error);
    }
}
