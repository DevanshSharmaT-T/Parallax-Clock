// Promise wrappers for the few async GIO calls we need. Written out instead of
// Gio._promisify() so the types stay checked and no prototypes are patched.

import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

export function isCancelled(error: unknown): boolean {
    return error instanceof GLib.Error && error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED);
}

export function isNotFound(error: unknown): boolean {
    return error instanceof GLib.Error && error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND);
}

export function loadContents(file: Gio.File, cancellable: Gio.Cancellable): Promise<Uint8Array> {
    return new Promise((resolve, reject) => {
        file.load_contents_async(cancellable, (_file, result) => {
            try {
                resolve(file.load_contents_finish(result)[1]);
            } catch (e) {
                reject(e);
            }
        });
    });
}

export function queryInfo(file: Gio.File, attributes: string, cancellable: Gio.Cancellable): Promise<Gio.FileInfo> {
    return new Promise((resolve, reject) => {
        file.query_info_async(attributes, Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, cancellable,
            (_file, result) => {
                try {
                    resolve(file.query_info_finish(result));
                } catch (e) {
                    reject(e);
                }
            });
    });
}

/** Waits for the process to exit and returns its stderr. */
export function communicate(proc: Gio.Subprocess, cancellable: Gio.Cancellable): Promise<string> {
    return new Promise((resolve, reject) => {
        proc.communicate_utf8_async(null, cancellable, (_proc, result) => {
            try {
                resolve(proc.communicate_utf8_finish(result)[2] ?? '');
            } catch (e) {
                reject(e);
            }
        });
    });
}

/** Decodes an image file off the main thread. */
export function loadPixbuf(file: Gio.File, cancellable: Gio.Cancellable): Promise<GdkPixbuf.Pixbuf> {
    return new Promise((resolve, reject) => {
        file.read_async(GLib.PRIORITY_DEFAULT, cancellable, (_file, readResult) => {
            let stream: Gio.FileInputStream;
            try {
                stream = file.read_finish(readResult);
            } catch (e) {
                reject(e);
                return;
            }
            GdkPixbuf.Pixbuf.new_from_stream_async(stream, cancellable, (_source, result) => {
                try {
                    resolve(GdkPixbuf.Pixbuf.new_from_stream_finish(result));
                } catch (e) {
                    reject(e);
                } finally {
                    stream.close_async(GLib.PRIORITY_DEFAULT, null, null);
                }
            });
        });
    });
}
