import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import Gio from 'gi://Gio';
import type GLib from 'gi://GLib';
import St from 'gi://St';
import * as Config from 'resource:///org/gnome/shell/misc/config.js';

import {isCancelled, loadPixbuf} from './async.js';
import type {Rect} from './geometry.js';

const FADE_IN_MS = 600;
const FADE_OUT_MS = 300;

const SHELL_MAJOR = parseInt(Config.PACKAGE_VERSION, 10);

// GNOME Shell 48 removed Clutter.Image, and St.ImageContent.set_bytes() now
// takes the Cogl context first. The types describe GNOME 46, so this call and
// the stage's context are typed by hand.
type SetBytes48 = (
    context: Cogl.Context, data: GLib.Bytes, format: Cogl.PixelFormat,
    width: number, height: number, rowstride: number) => boolean;

function setImageBytes(
    content: St.ImageContent, data: GLib.Bytes, format: Cogl.PixelFormat,
    width: number, height: number, rowstride: number) {
    if (SHELL_MAJOR >= 48) {
        const stage = global.stage as unknown as {context: Clutter.Context};
        const context = stage.context.get_backend().get_cogl_context();
        (content.set_bytes as unknown as SetBytes48).call(content, context, data, format, width, height, rowstride);
    } else {
        content.set_bytes(data, format, width, height, rowstride);
    }
}

/**
 * The wallpaper's subject, painted over the clock.
 *
 * The cutout has the wallpaper's pixel size and is placed exactly where GNOME
 * paints the wallpaper, with the same trilinear filtering, so the subject's
 * pixels land on the wallpaper's own pixels and no seam shows.
 */
export class ForegroundLayer {
    readonly actor = new Clutter.Actor({opacity: 0, visible: false});
    private _cancellable: Gio.Cancellable | null = null;
    private _loaded = false;
    private _wanted = true;

    constructor() {
        this.actor.set_content_scaling_filters(Clutter.ScalingFilter.TRILINEAR, Clutter.ScalingFilter.LINEAR);
    }

    /** Loads a cutout image; resolves to false if clear() superseded it. */
    async load(path: string): Promise<boolean> {
        this.clear(false);
        const cancellable = new Gio.Cancellable();
        this._cancellable = cancellable;
        try {
            const pixbuf = await loadPixbuf(Gio.File.new_for_path(path), cancellable);
            const content = St.ImageContent.new_with_preferred_size(pixbuf.width, pixbuf.height) as St.ImageContent;
            setImageBytes(
                content,
                pixbuf.read_pixel_bytes(),
                pixbuf.has_alpha ? Cogl.PixelFormat.RGBA_8888 : Cogl.PixelFormat.RGB_888,
                pixbuf.width,
                pixbuf.height,
                pixbuf.rowstride);
            this.actor.set_content(content);
            this._loaded = true;
            this._sync();
            return true;
        } catch (e) {
            if (isCancelled(e))
                return false;
            throw e;
        } finally {
            if (this._cancellable === cancellable)
                this._cancellable = null;
        }
    }

    /** Where the wallpaper image is painted, in container coordinates. */
    setRect(rect: Rect) {
        this.actor.set_position(rect.x, rect.y);
        this.actor.set_size(rect.width, rect.height);
    }

    /** Shows or hides a loaded subject without dropping it. */
    setWanted(wanted: boolean) {
        if (wanted !== this._wanted) {
            this._wanted = wanted;
            this._sync();
        }
    }

    clear(animate: boolean) {
        this._cancellable?.cancel();
        this._cancellable = null;
        this._loaded = false;
        this.actor.remove_all_transitions();
        if (animate && this.actor.visible && this.actor.opacity > 0) {
            this.actor.ease({
                opacity: 0,
                duration: FADE_OUT_MS,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                onComplete: () => this._dropContent(),
            });
        } else {
            this.actor.opacity = 0;
            this._dropContent();
        }
    }

    destroy() {
        this._cancellable?.cancel();
        this._cancellable = null;
        this.actor.destroy();
    }

    private _sync() {
        const show = this._loaded && this._wanted;
        this.actor.remove_all_transitions();
        if (show)
            this.actor.show();
        this.actor.ease({
            opacity: show ? 255 : 0,
            duration: show ? FADE_IN_MS : FADE_OUT_MS,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
            onComplete: () => {
                if (!show)
                    this.actor.hide();
            },
        });
    }

    private _dropContent() {
        if (this._loaded)
            return;
        this.actor.hide();
        this.actor.set_content(null);
    }
}
