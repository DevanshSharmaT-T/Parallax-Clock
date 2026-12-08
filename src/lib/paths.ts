import GLib from 'gi://GLib';

// Shared with worker/install_backend.py, which uses the same XDG locations.
const APP_DIR = 'parallax-clock';

export function dataDir(): string {
    return GLib.build_filenamev([GLib.get_user_data_dir(), APP_DIR]);
}

export function cacheDir(): string {
    return GLib.build_filenamev([GLib.get_user_cache_dir(), APP_DIR]);
}

export function modelsDir(): string {
    return GLib.build_filenamev([dataDir(), 'models']);
}

export function venvPython(): string {
    return GLib.build_filenamev([dataDir(), 'venv', 'bin', 'python3']);
}
