import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import Pango from 'gi://Pango';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {DIGITLESS_FACES, FADING_FACES, STACKABLE_FACES, type FaceName} from './lib/faceNames.js';
import {cacheDir} from './lib/paths.js';

export default class ParallaxClockPreferences extends ExtensionPreferences {
    override fillPreferencesWindow(window: Adw.PreferencesWindow) {
        const settings = this.getSettings();
        const installer = GLib.build_filenamev([this.path, 'worker', 'install_backend.py']);
        window.add(stylePage(settings));
        window.add(clockPage(settings));
        window.add(depthPage(window, settings, installer));
    }
}

function stylePage(settings: Gio.Settings): Adw.PreferencesPage {
    const page = new Adw.PreferencesPage({title: 'Style', icon_name: 'preferences-desktop-appearance-symbolic'});

    const face = new Adw.PreferencesGroup({title: 'Face'});
    face.add(comboRow(settings, 'clock-face', 'Face', CLOCK_FACES));
    const stack = switchRow(settings, 'stack-digits', 'Stack digits', 'Hours above minutes');
    followFace(settings, stack, name => STACKABLE_FACES.includes(name));
    face.add(stack);
    face.add(comboRow(settings, 'text-align', 'Alignment',
        [['left', 'Left'], ['center', 'Center'], ['right', 'Right']]));
    page.add(face);

    const fonts = new Adw.PreferencesGroup({title: 'Fonts'});
    fonts.add(fontRow(settings, 'clock-font', 'Font'));
    fonts.add(fontRow(settings, 'small-font', 'Small text font', 'Date, weekday and other small lines',
        'clock-font'));
    page.add(fonts);

    const colors = new Adw.PreferencesGroup({title: 'Colors'});
    colors.add(switchRow(settings, 'auto-color', 'Color from wallpaper',
        'A readable tint of the wallpaper, picked for where the clock sits'));
    colors.add(colorRow(settings, 'clock-color', 'Color', 'Used when the color does not come from the wallpaper'));
    colors.add(colorRow(settings, 'accent-color', 'Second color',
        'Used by two-color faces when the colors do not come from the wallpaper'));
    page.add(colors);

    const size = new Adw.PreferencesGroup({title: 'Size and opacity'});
    size.add(percentRow(settings, 'clock-scale', 'Size', 30, 300));
    size.add(percentRow(settings, 'clock-opacity', 'Opacity', 10, 100));
    page.add(size);

    const tuning = new Adw.PreferencesGroup({title: 'Fine tuning', description: 'For the time, the biggest part of the clock'});
    tuning.add(percentRow(settings, 'letter-spacing', 'Letter spacing', -10, 50, 'Percent of the font size'));
    const fade = percentRow(settings, 'fade', 'Fade', 0, 100, 'Bold fade and poster faces');
    followFace(settings, fade, name => FADING_FACES.includes(name));
    tuning.add(fade);
    tuning.add(percentRow(settings, 'time-opacity', 'Time opacity', 10, 100));
    page.add(tuning);

    return page;
}

function clockPage(settings: Gio.Settings): Adw.PreferencesPage {
    const page = new Adw.PreferencesPage({title: 'Clock', icon_name: 'preferences-system-time-symbolic'});

    const time = new Adw.PreferencesGroup({title: 'Time'});
    const format = comboRow(settings, 'time-format', 'Time format',
        [['system', 'Follow system'], ['12h', '12-hour'], ['24h', '24-hour']]);
    followFace(settings, format, name => !DIGITLESS_FACES.includes(name));
    time.add(format);
    time.add(comboRow(settings, 'date-position', 'Date',
        [['above', 'Above the time'], ['below', 'Below the time'], ['hidden', 'Hidden']]));
    for (const row of dateFormatRows(settings))
        time.add(row);
    for (const row of greetingRows(settings))
        time.add(row);
    page.add(time);

    const position = new Adw.PreferencesGroup({
        title: 'Position',
        description: '0 % puts the clock against the left or top edge, 100 % against the right or bottom edge.',
    });
    position.add(presetRow(settings));
    position.add(percentRow(settings, 'clock-x', 'Horizontal', 0, 100));
    position.add(percentRow(settings, 'clock-y', 'Vertical', 0, 100));
    page.add(position);

    return page;
}

function depthPage(window: Adw.PreferencesWindow, settings: Gio.Settings, installer: string): Adw.PreferencesPage {
    const page = new Adw.PreferencesPage({title: 'Depth', icon_name: 'image-x-generic-symbolic'});

    const effect = new Adw.PreferencesGroup({title: 'Depth effect'});
    effect.add(switchRow(settings, 'enable-depth', 'Subject in front of the clock'));
    effect.add(switchRow(settings, 'legibility-guard', 'Keep the clock readable',
        'Shows the whole clock when the subject would hide most of it'));
    page.add(effect);

    const backend = new Adw.PreferencesGroup({
        title: 'AI backend',
        description: 'Finds the subject of your wallpaper on this computer. Images never leave it.',
    });
    const backendRow = new BackendRow(window, settings, installer);
    backend.add(backendRow.row);
    backend.add(cacheRow(window));
    page.add(backend);

    return page;
}

const CLOCK_FACES: [string, string][] = [
    ['classic', 'Classic'],
    ['mixed', 'Mixed weight'],
    ['outline', 'Outline'],
    ['words', 'Words'],
    ['analog', 'Analog'],
    ['bold', 'Bold fade'],
    ['twotone', 'Two-tone stack'],
    ['poster', 'Poster'],
    ['script', 'Script'],
    ['tech', 'Tech'],
    ['split', 'Split'],
    ['info', 'Info line'],
    ['segment', 'Seven-segment'],
    ['dots', 'Dot matrix'],
    ['binary', 'Binary'],
    ['rings', 'Rings'],
    ['flip', 'Flip cards'],
    ['roman', 'Roman numerals'],
];

// Patterns offered for the date; '' lets each face use its own.
const DATE_FORMATS = ['', '%A, %B %-d', '%A, %-d %B', '%a %-d %b', '%-d %B %Y', '%d/%m/%Y', '%m/%d/%Y', '%Y-%m-%d'];

/** A list of date patterns shown as today's date, and an entry for a pattern of your own. */
function dateFormatRows(settings: Gio.Settings): [Adw.ComboRow, Adw.EntryRow] {
    const now = GLib.DateTime.new_now_local();
    const labels = DATE_FORMATS.map(format => format ? now.format(format) ?? format : 'Face default');
    const combo = new Adw.ComboRow({title: 'Date format', model: Gtk.StringList.new([...labels, 'Custom'])});
    const entry = new Adw.EntryRow({title: 'Pattern, such as %a %-d %b', show_apply_button: true});

    const sync = () => {
        const value = settings.get_string('date-format');
        const index = DATE_FORMATS.indexOf(value);
        combo.selected = index >= 0 ? index : DATE_FORMATS.length;
        entry.text = value;
        entry.visible = index < 0;
    };
    sync();
    const id = settings.connect('changed::date-format', sync);
    combo.connect('destroy', () => settings.disconnect(id));
    combo.connect('notify::selected', () => {
        const format = DATE_FORMATS[combo.selected];
        if (format === undefined)
            entry.visible = true;
        else if (format !== settings.get_string('date-format'))
            settings.set_string('date-format', format);
    });
    entry.connect('apply', () => settings.set_string('date-format', entry.text));
    return [combo, entry];
}

/** The greeting: off, by the time of day, or a text of your own in an entry shown for it. */
function greetingRows(settings: Gio.Settings): [Adw.ComboRow, Adw.EntryRow] {
    const combo = comboRow(settings, 'greeting', 'Greeting',
        [['off', 'Off'], ['auto', 'Good morning, afternoon…'], ['custom', 'Custom']]);
    const entry = new Adw.EntryRow({title: 'Greeting text', show_apply_button: true});
    entry.text = settings.get_string('greeting-text');
    const sync = () => {
        entry.visible = settings.get_string('greeting') === 'custom';
    };
    sync();
    const ids = [
        settings.connect('changed::greeting', sync),
        settings.connect('changed::greeting-text', () => {
            entry.text = settings.get_string('greeting-text');
        }),
    ];
    entry.connect('destroy', () => ids.forEach(id => settings.disconnect(id)));
    entry.connect('apply', () => settings.set_string('greeting-text', entry.text));
    return [combo, entry];
}

// Spots that suit common wallpapers: [label, clock-x, clock-y, text-align].
const POSITION_PRESETS: [string, number, number, string][] = [
    ['Top left', 0.06, 0.12, 'left'],
    ['Top center', 0.5, 0.2, 'center'],
    ['Center', 0.5, 0.5, 'center'],
    ['Bottom left', 0.06, 0.88, 'left'],
];

function presetRow(settings: Gio.Settings): Adw.ActionRow {
    const box = new Gtk.Box({css_classes: ['linked'], valign: Gtk.Align.CENTER});
    for (const [label, x, y, align] of POSITION_PRESETS) {
        const button = new Gtk.Button({label});
        button.connect('clicked', () => {
            settings.set_double('clock-x', x);
            settings.set_double('clock-y', y);
            settings.set_string('text-align', align);
        });
        box.append(button);
    }
    const row = new Adw.ActionRow({title: 'Presets'});
    row.add_suffix(box);
    return row;
}

/** Makes `row` usable only while the chosen face passes `applies`. */
function followFace(settings: Gio.Settings, row: Gtk.Widget, applies: (face: FaceName) => boolean) {
    const sync = () => {
        row.sensitive = applies(settings.get_string('clock-face') as FaceName);
    };
    sync();
    const id = settings.connect('changed::clock-face', sync);
    row.connect('destroy', () => settings.disconnect(id));
}

function switchRow(settings: Gio.Settings, key: string, title: string, subtitle?: string): Adw.SwitchRow {
    const row = new Adw.SwitchRow({title, subtitle: subtitle ?? ''});
    settings.bind(key, row, 'active', Gio.SettingsBindFlags.DEFAULT);
    return row;
}

function comboRow(settings: Gio.Settings, key: string, title: string, choices: [string, string][]): Adw.ComboRow {
    const row = new Adw.ComboRow({title, model: Gtk.StringList.new(choices.map(([, label]) => label))});
    const sync = () => {
        row.selected = Math.max(0, choices.findIndex(([value]) => value === settings.get_string(key)));
    };
    sync();
    const id = settings.connect(`changed::${key}`, sync);
    row.connect('notify::selected', () => {
        const value = choices[row.selected]?.[0];
        if (value && value !== settings.get_string(key))
            settings.set_string(key, value);
    });
    row.connect('destroy', () => settings.disconnect(id));
    return row;
}

/** Shows a double setting as a whole percentage. */
function percentRow(
    settings: Gio.Settings, key: string, title: string, min: number, max: number, subtitle = '',
): Adw.SpinRow {
    const row = Adw.SpinRow.new_with_range(min, max, 1);
    row.title = title;
    row.subtitle = subtitle;
    const percent = () => Math.round(settings.get_double(key) * 100);
    row.value = percent();
    const id = settings.connect(`changed::${key}`, () => {
        row.value = percent();
    });
    row.connect('notify::value', () => {
        // Compare in whole percent so finer values the shell saved survive.
        if (row.value !== percent())
            settings.set_double(key, row.value / 100);
    });
    row.connect('destroy', () => settings.disconnect(id));
    return row;
}

/** A font setting; with `fallbackKey`, an empty value follows that key's font. */
function fontRow(settings: Gio.Settings, key: string, title: string, subtitle = '', fallbackKey?: string): Adw.ActionRow {
    const button = new Gtk.FontDialogButton({
        dialog: new Gtk.FontDialog({title}),
        level: Gtk.FontLevel.FACE,
        use_font: true,
        valign: Gtk.Align.CENTER,
    });
    const row = new Adw.ActionRow({title, subtitle, activatable_widget: button});
    const reset = new Gtk.Button({
        icon_name: 'edit-undo-symbolic',
        tooltip_text: 'Use the clock font',
        valign: Gtk.Align.CENTER,
        css_classes: ['flat'],
    });
    if (fallbackKey) {
        reset.connect('clicked', () => settings.set_string(key, ''));
        row.add_suffix(reset);
    }
    row.add_suffix(button);

    let syncing = false;
    const sync = () => {
        const value = settings.get_string(key);
        syncing = true;
        button.font_desc = Pango.FontDescription.from_string(value || settings.get_string(fallbackKey ?? key));
        syncing = false;
        reset.visible = value !== '';
    };
    sync();
    const ids = [key, fallbackKey].filter(k => k).map(k => settings.connect(`changed::${k}`, sync));
    row.connect('destroy', () => ids.forEach(id => settings.disconnect(id)));
    button.connect('notify::font-desc', () => {
        const desc = button.font_desc;
        if (syncing || !desc)
            return;
        desc.unset_fields(Pango.FontMask.SIZE);
        const value = desc.to_string();
        if (value !== settings.get_string(key))
            settings.set_string(key, value);
    });
    return row;
}

function colorRow(settings: Gio.Settings, key: string, title: string, subtitle: string): Adw.ActionRow {
    const button = new Gtk.ColorDialogButton({
        dialog: new Gtk.ColorDialog({title, with_alpha: false}),
        valign: Gtk.Align.CENTER,
    });
    const sync = () => {
        const rgba = new Gdk.RGBA();
        if (rgba.parse(settings.get_string(key)))
            button.rgba = rgba;
    };
    sync();
    const id = settings.connect(`changed::${key}`, sync);
    button.connect('notify::rgba', () => {
        const {red, green, blue} = button.rgba;
        const hex = `#${[red, green, blue].map(c => Math.round(c * 255).toString(16).padStart(2, '0')).join('')}`;
        if (hex !== settings.get_string(key))
            settings.set_string(key, hex);
    });
    const row = new Adw.ActionRow({title, subtitle, activatable_widget: button});
    row.add_suffix(button);
    row.connect('destroy', () => settings.disconnect(id));
    settings.bind('auto-color', row, 'sensitive', Gio.SettingsBindFlags.GET | Gio.SettingsBindFlags.INVERT_BOOLEAN);
    return row;
}

function cacheRow(window: Adw.PreferencesWindow): Adw.ActionRow {
    const button = new Gtk.Button({label: 'Clear', valign: Gtk.Align.CENTER});
    const row = new Adw.ActionRow({title: 'Cached results', activatable_widget: button});
    row.add_suffix(button);

    // Preferences run in their own process, so blocking file calls are fine here.
    const files = (): Gio.File[] => {
        const dir = Gio.File.new_for_path(cacheDir());
        const found: Gio.File[] = [];
        try {
            const children = dir.enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
            for (let info = children.next_file(null); info; info = children.next_file(null))
                found.push(dir.get_child(info.get_name()));
        } catch {
            // No cache directory yet.
        }
        return found;
    };
    const sync = () => {
        const count = files().filter(file => file.get_basename()?.endsWith('.json')).length;
        row.subtitle = count === 1 ? '1 wallpaper' : `${count} wallpapers`;
        button.sensitive = count > 0;
    };
    button.connect('clicked', () => {
        for (const file of files())
            file.delete(null);
        sync();
        window.add_toast(new Adw.Toast({title: 'Cache cleared. Wallpapers are processed again when shown.'}));
    });
    sync();
    return row;
}

interface BackendStatus {
    ready: boolean;
    problem: string | null;
    model: {label: string; license: string};
}

type InstallerEvent =
    {event: 'step'; message: string} |
    {event: 'progress'; message: string; fraction: number} |
    {event: 'error'; message: string} |
    {event: 'done'};

/** Shows whether the Python backend is installed and runs its installer. */
class BackendRow {
    readonly row = new Adw.ActionRow({title: 'Status', subtitle: 'Checking…'});
    private readonly _button = new Gtk.Button({label: 'Install', valign: Gtk.Align.CENTER, sensitive: false});
    private readonly _python = GLib.find_program_in_path('python3');
    private _installer: Gio.Subprocess | null = null;
    private _lastError: string | null = null;
    private _closed = false;

    constructor(
        private readonly _window: Adw.PreferencesWindow,
        private readonly _settings: Gio.Settings,
        private readonly _script: string,
    ) {
        this.row.add_suffix(this._button);
        this._button.connect('clicked', () => this._install());
        // An unfinished download is retried from scratch next time.
        _window.connect('close-request', () => {
            this._closed = true;
            this._installer?.force_exit();
            return false;
        });
        this._refresh();
    }

    private _argv(command: string): string[] {
        return [this._python ?? 'python3', this._script, command, '--model', this._settings.get_string('model')];
    }

    private _refresh() {
        if (!this._python) {
            this.row.subtitle = 'Python 3 is not installed';
            return;
        }
        const proc = Gio.Subprocess.new(this._argv('status'),
            Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        proc.communicate_utf8_async(null, null, (_proc, result) => {
            try {
                const [, stdout] = proc.communicate_utf8_finish(result);
                const status = JSON.parse(stdout ?? '') as BackendStatus;
                const model = `${status.model.label} (${status.model.license})`;
                this.row.subtitle = status.ready ? `Ready · ${model}` : `${status.problem} · ${model}`;
                this._button.label = status.ready ? 'Reinstall' : 'Install';
            } catch (e) {
                this.row.subtitle = `Could not check the backend: ${e}`;
            }
            this._button.sensitive = true;
        });
    }

    private _install() {
        this._button.sensitive = false;
        this._lastError = null;
        this.row.subtitle = 'Starting…';
        const proc = Gio.Subprocess.new(this._argv('install'),
            Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_MERGE);
        this._installer = proc;

        const stdout = proc.get_stdout_pipe();
        if (!stdout)
            return;
        const lines = new Gio.DataInputStream({base_stream: stdout, close_base_stream: true});
        const readNext = () => lines.read_line_async(GLib.PRIORITY_DEFAULT, null, (_stream, result) => {
            let line: string | null;
            try {
                [line] = lines.read_line_finish_utf8(result);
            } catch {
                line = null;
            }
            if (line === null)
                return;
            this._onInstallerOutput(line);
            readNext();
        });
        readNext();

        proc.wait_async(null, (_proc, result) => {
            proc.wait_finish(result);
            this._installer = null;
            if (this._closed)
                return;
            if (proc.get_successful()) {
                this._settings.set_int('backend-revision', this._settings.get_int('backend-revision') + 1);
                this._window.add_toast(new Adw.Toast({title: 'AI backend installed'}));
            } else {
                this._window.add_toast(new Adw.Toast({
                    title: `Installation failed: ${this._lastError ?? 'see the log'}`,
                    timeout: 0,
                }));
            }
            this._refresh();
        });
    }

    private _onInstallerOutput(line: string) {
        let event: InstallerEvent;
        try {
            event = JSON.parse(line);
        } catch {
            return; // pip and venv chatter
        }
        switch (event.event) {
        case 'step':
            this.row.subtitle = event.message;
            break;
        case 'progress':
            this.row.subtitle = `${event.message} ${Math.floor(event.fraction * 100)} %`;
            break;
        case 'error':
            this._lastError = event.message;
            this.row.subtitle = event.message;
            break;
        }
    }
}
