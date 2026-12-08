import Gio from 'gi://Gio';

import type {PictureOption} from './geometry.js';

export interface Wallpaper {
    /** Local path of the image GNOME shows, or null if there is no single image. */
    path: string | null;
    option: PictureOption;
}

/**
 * Tracks the desktop wallpaper, choosing it the way GNOME's BackgroundSource
 * does. `onChanged(true)` means the image file itself was rewritten.
 */
export class WallpaperWatcher {
    private readonly _background = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
    private readonly _interface = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
    private _signals: [Gio.Settings, number][] = [];
    private _fileMonitor: Gio.FileMonitor | null = null;
    private _watchedPath: string | null = null;

    constructor(private readonly _onChanged: (fileRewritten: boolean) => void) {
        for (const key of ['picture-uri', 'picture-uri-dark', 'picture-options'])
            this._signals.push([this._background, this._background.connect(`changed::${key}`, () => _onChanged(false))]);
        this._signals.push([this._interface, this._interface.connect('changed::color-scheme', () => _onChanged(false))]);
    }

    /** Returns the current wallpaper and watches its file for rewrites. */
    current(): Wallpaper {
        const option = this._background.get_string('picture-options') as PictureOption;
        let path: string | null = null;
        if (option !== 'none') {
            // GNOME has no fallback: in dark mode an empty picture-uri-dark means no image.
            const dark = this._interface.get_string('color-scheme') === 'prefer-dark';
            const uri = this._background.get_string(dark ? 'picture-uri-dark' : 'picture-uri');
            path = uri ? Gio.File.new_for_commandline_arg(uri).get_path() : null;
        }
        // XML slideshows are animated by GNOME itself; there is no single image to segment.
        if (path?.toLowerCase().endsWith('.xml'))
            path = null;
        this._watch(path);
        return {path, option};
    }

    destroy() {
        this._watch(null);
        for (const [settings, id] of this._signals)
            settings.disconnect(id);
        this._signals = [];
    }

    /** GNOME reloads a wallpaper rewritten in place, so the cutout must follow. */
    private _watch(path: string | null) {
        if (path === this._watchedPath)
            return;
        this._fileMonitor?.cancel();
        this._fileMonitor = null;
        this._watchedPath = path;
        if (!path)
            return;
        try {
            this._fileMonitor = Gio.File.new_for_path(path).monitor_file(Gio.FileMonitorFlags.NONE, null);
        } catch {
            return; // Unmonitorable files still work; they just are not followed.
        }
        // A rewrite ends with CHANGES_DONE_HINT; an atomic replace shows as CREATED.
        this._fileMonitor.connect('changed', (_monitor, _file, _other, event: Gio.FileMonitorEvent) => {
            if (event === Gio.FileMonitorEvent.CHANGES_DONE_HINT || event === Gio.FileMonitorEvent.CREATED)
                this._onChanged(true);
        });
    }
}
