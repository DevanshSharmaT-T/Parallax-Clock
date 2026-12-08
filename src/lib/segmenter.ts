import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {communicate, isCancelled, isNotFound, loadContents, queryInfo} from './async.js';
import type {Accent} from './color.js';
import type {Grid, Rect, Size} from './geometry.js';
import {cacheDir, modelsDir, venvPython} from './paths.js';

// Keep in sync with FORMAT_VERSION and the exit codes in worker/segment.py.
const FORMAT_VERSION = 1;
const EXIT_MODEL_MISSING = 3;

const CACHE_KEEP = 24;
const WORKER_TIMEOUT_SECONDS = 300;

export interface Segmentation {
    source: Size;
    /** Full-size RGBA image holding only the subject, or null if none was found. */
    cutout: string | null;
    /** Mean linear-light luminance per grid cell. */
    luminance: Grid;
    /** Mean subject coverage (0..1) per grid cell. */
    foreground: Grid;
    accent: Accent | null;
}

interface WorkerResult {
    version: number;
    source: Size;
    subject: Rect | null;
    grid: {cols: number; rows: number; luminance: number[]; foreground: number[]};
    accent: Accent | null;
}

/** The Python backend or its model is not installed. */
export class BackendMissingError extends Error {}

/** Runs worker/segment.py on wallpapers, caching results per image and model. */
export class Segmenter {
    private _cancellable: Gio.Cancellable | null = null;

    constructor(private readonly _workerScript: string) {}

    /** Resolves to null when cancel() or a newer request supersedes this one. */
    async segment(imagePath: string, model: string): Promise<Segmentation | null> {
        this.cancel();
        const cancellable = new Gio.Cancellable();
        this._cancellable = cancellable;
        try {
            const key = await cacheKey(imagePath, model, cancellable);
            const base = GLib.build_filenamev([cacheDir(), key]);
            let result = await readResult(`${base}.json`, cancellable);
            if (!result) {
                await this._runWorker(imagePath, model, `${base}.png`, cancellable);
                result = await readResult(`${base}.json`, cancellable);
                if (!result)
                    throw new Error('worker exited without writing its result');
            }
            return {
                source: result.source,
                cutout: result.subject ? `${base}.png` : null,
                luminance: {cols: result.grid.cols, rows: result.grid.rows, values: result.grid.luminance},
                foreground: {cols: result.grid.cols, rows: result.grid.rows, values: result.grid.foreground},
                accent: result.accent,
            };
        } catch (e) {
            if (isCancelled(e))
                return null;
            throw e;
        } finally {
            if (this._cancellable === cancellable)
                this._cancellable = null;
        }
    }

    cancel() {
        this._cancellable?.cancel();
        this._cancellable = null;
    }

    private async _runWorker(imagePath: string, model: string, output: string, cancellable: Gio.Cancellable) {
        const python = venvPython();
        if (!GLib.file_test(python, GLib.FileTest.IS_EXECUTABLE))
            throw new BackendMissingError(`no Python environment at ${python}`);
        GLib.mkdir_with_parents(cacheDir(), 0o700);
        cancellable.set_error_if_cancelled();

        const proc = Gio.Subprocess.new([
            python, this._workerScript,
            '--model', model,
            '--models-dir', modelsDir(),
            '--input', imagePath,
            '--output', output,
            '--cache-keep', `${CACHE_KEEP}`,
        ], Gio.SubprocessFlags.STDOUT_SILENCE | Gio.SubprocessFlags.STDERR_PIPE);

        const cancelId = cancellable.connect(() => proc.force_exit());
        let timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, WORKER_TIMEOUT_SECONDS, () => {
            timeoutId = 0;
            proc.force_exit();
            return GLib.SOURCE_REMOVE;
        });
        try {
            const stderr = await communicate(proc, cancellable);
            if (proc.get_successful())
                return;
            const reason = stderr.trim().split('\n').pop() || 'no output';
            if (proc.get_if_exited() && proc.get_exit_status() === EXIT_MODEL_MISSING)
                throw new BackendMissingError(reason);
            throw new Error(timeoutId ? `worker failed: ${reason}` : 'worker timed out');
        } finally {
            cancellable.disconnect(cancelId);
            if (timeoutId)
                GLib.source_remove(timeoutId);
        }
    }
}

async function cacheKey(imagePath: string, model: string, cancellable: Gio.Cancellable): Promise<string> {
    const info = await queryInfo(Gio.File.new_for_path(imagePath), 'time::modified,standard::size', cancellable);
    const parts = [FORMAT_VERSION, model, imagePath, info.get_attribute_uint64('time::modified'), info.get_size()];
    return GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, parts.join('\n'), -1) ?? '';
}

async function readResult(path: string, cancellable: Gio.Cancellable): Promise<WorkerResult | null> {
    let bytes;
    try {
        bytes = await loadContents(Gio.File.new_for_path(path), cancellable);
    } catch (e) {
        if (isNotFound(e))
            return null;
        throw e;
    }
    try {
        const result = JSON.parse(new TextDecoder().decode(bytes)) as WorkerResult;
        return result.version === FORMAT_VERSION ? result : null;
    } catch {
        return null; // Truncated or foreign file: run the worker again.
    }
}
