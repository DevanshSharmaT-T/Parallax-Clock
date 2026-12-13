#!/usr/bin/env bash
# Runs a separate GNOME Shell with only this extension, using throwaway
# settings, data and cache directories under .dev/. Your session is untouched.
#
#   scripts/dev-shell.sh                      nested shell in a window (--devkit on GNOME 49+)
#   scripts/dev-shell.sh --screenshot FILE    headless: save a screenshot, then exit
#
# Environment:
#   WALLPAPER     image to use (default: a stock Ubuntu wallpaper)
#   CLOCK_KEYS    extension settings, e.g. "clock-y=0.1 stack-digits=true"
#   WAIT_SECONDS  extra seconds before the screenshot (default 3)
#   SHELL_MODE    session mode (default user; ubuntu adds the dock and desktop icons)
#   AFTER_START   shell commands to run once the desktop shows, e.g.
#                 "gsettings --schemadir dist/schemas set org.gnome.shell.extensions.parallax-clock clock-y 0.8"
#
# The AI backend is used from .dev/data/parallax-clock; set it up with
#   XDG_DATA_HOME=$PWD/.dev/data python3 worker/install_backend.py install
set -euo pipefail
cd "$(dirname "$0")/.."

dev=$PWD/.dev
uuid=$(python3 -c 'import json; print(json.load(open("metadata.json"))["uuid"])')
export XDG_DATA_HOME=$dev/data XDG_CONFIG_HOME=$dev/config XDG_CACHE_HOME=$dev/cache

if [[ "${1:-}" != --in-session ]]; then
    [[ -f dist/metadata.json ]] || ./scripts/build.sh
    mkdir -p "$XDG_DATA_HOME/gnome-shell/extensions" "$XDG_CONFIG_HOME" "$XDG_CACHE_HOME"
    ln -sfn "$PWD/dist" "$XDG_DATA_HOME/gnome-shell/extensions/$uuid"
    exec dbus-run-session -- "$0" --in-session "$@"
fi
shift

# Apps this session starts through D-Bus (the preferences window, for one)
# must open on the test display, not on your real one.
host_display=${DISPLAY:-}
test_display=parallax-clock-dev
export WAYLAND_DISPLAY=$test_display GDK_BACKEND=wayland DISPLAY=
dbus-update-activation-environment WAYLAND_DISPLAY GDK_BACKEND DISPLAY

wallpaper=${WALLPAPER:-/usr/share/backgrounds/Monument_valley_by_orbitelambda.jpg}
gsettings set org.gnome.shell enabled-extensions "['$uuid']"
gsettings set org.gnome.shell disable-user-extensions false
gsettings set org.gnome.shell welcome-dialog-last-shown-version "'999'"
gsettings set org.gnome.desktop.background picture-uri "file://$wallpaper"
gsettings set org.gnome.desktop.background picture-options zoom
dconf reset -f /org/gnome/shell/extensions/parallax-clock/
for pair in ${CLOCK_KEYS:-}; do
    gsettings --schemadir dist/schemas set org.gnome.shell.extensions.parallax-clock "${pair%%=*}" "${pair#*=}"
done

shell_version=$(gnome-shell --version)  # "GNOME Shell 46.0"
shell_major=${shell_version##* }
shell_major=${shell_major%%.*}
# GNOME 49 is Wayland-only and replaced --nested with --devkit, so the
# session-type flags are left out there.
session_flags=()
((shell_major < 49)) && session_flags=(--wayland --no-x11)

if [[ "${1:-}" != --screenshot ]]; then
    if ((shell_major >= 49)); then
        exec gnome-shell --devkit --wayland-display="$test_display" --mode="${SHELL_MODE:-user}"
    fi
    # GNOME 46 nests as an X11 client of your session.
    exec env DISPLAY="$host_display" gnome-shell --nested --wayland --no-x11 \
        --wayland-display="$test_display" --mode="${SHELL_MODE:-user}"
fi
output=$(realpath -m "$2")

gnome-shell --headless "${session_flags[@]}" --wayland-display="$test_display" \
    --mode="${SHELL_MODE:-user}" --virtual-monitor 1920x1080 >"$dev/shell.log" 2>&1 &
shell=$!
trap 'kill $shell 2>/dev/null; wait $shell 2>/dev/null || true' EXIT
gdbus wait --session --timeout 30 org.gnome.Shell

# The shell opens the overview when startup finishes, sometimes late, and it
# hides the desktop. Close it until it stays closed.
overview() {
    gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
        --method org.freedesktop.DBus.Properties."$@"
}
close_overview() {
    local closed=0
    for _ in $(seq 20); do
        sleep 1
        if [[ $(overview Get org.gnome.Shell OverviewActive) == *true* ]]; then
            closed=0
            overview Set org.gnome.Shell OverviewActive '<false>' >/dev/null
        elif (( ++closed >= 3 )); then
            return
        fi
    done
}
close_overview
# State 1 is ACTIVE; an "error" entry explains anything else.
gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell \
    --method org.gnome.Shell.Extensions.GetExtensionInfo "$uuid" | grep -oE "'(state|error)': <[^>]*>" || true
eval "${AFTER_START:-}"

# Give the worker time on an uncached wallpaper.
for _ in $(seq 30); do
    compgen -G "$XDG_CACHE_HOME/parallax-clock/*.json" >/dev/null && break
    sleep 1
done
sleep "${WAIT_SECONDS:-3}"
close_overview

# GNOME only serves screenshots to a few trusted bus names. This is a private
# bus, so claim one of them for the duration of the call.
python3 - "$output" <<'EOF'
import sys, time
from gi.repository import Gio, GLib
bus = Gio.bus_get_sync(Gio.BusType.SESSION)
bus.call_sync('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'RequestName',
              GLib.Variant('(su)', ('org.gnome.Screenshot', 0)), GLib.VariantType('(u)'),
              Gio.DBusCallFlags.NONE, -1)
time.sleep(1)
ok, path = bus.call_sync('org.gnome.Shell.Screenshot', '/org/gnome/Shell/Screenshot',
                         'org.gnome.Shell.Screenshot', 'Screenshot',
                         GLib.Variant('(bbs)', (False, False, sys.argv[1])), GLib.VariantType('(bs)'),
                         Gio.DBusCallFlags.NONE, -1).unpack()
print('screenshot:', path if ok else 'failed')
EOF
grep -iE 'parallax|JS ERROR|JS WARNING' "$dev/shell.log" || echo 'no extension messages in .dev/shell.log'
