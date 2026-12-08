#!/usr/bin/env bash
# Installs Parallax Clock for the current user from this checkout: builds the
# extension zip if needed, installs it, then sets up the AI backend (a private
# Python environment, the segmentation model and the clock font).
#
#   ./install.sh
#
# Honors XDG_DATA_HOME. Run it as your normal user, not with sudo.
set -euo pipefail
cd "$(dirname "$0")"

die() {
    echo "install.sh: $*" >&2
    exit 1
}

[[ $EUID -ne 0 ]] || die 'run this as your normal user, not as root'
[[ -f metadata.json ]] || die 'run this from a Parallax Clock checkout'

command -v python3 >/dev/null || die 'Python 3.10 or newer is required'
python3 -c 'import sys; sys.exit(sys.version_info < (3, 10))' ||
    die "Python 3.10 or newer is required; found $(python3 --version 2>&1)"

uuid=$(python3 -c 'import json; print(json.load(open("metadata.json"))["uuid"])')
supported=$(python3 -c 'import json; print(*json.load(open("metadata.json"))["shell-version"])')

command -v gnome-shell >/dev/null || die 'GNOME Shell is not installed'
shell_version=$(gnome-shell --version)  # "GNOME Shell 46.0"
shell_major=${shell_version##* }
shell_major=${shell_major%%.*}
[[ " $supported " == *" $shell_major "* ]] ||
    die "GNOME Shell $supported is required; found ${shell_version#GNOME Shell }"
command -v gnome-extensions >/dev/null || die 'gnome-extensions not found; it comes with GNOME Shell'

# Rebuild when the zip is missing or older than its sources, e.g. after a git pull.
zip=build/$uuid.shell-extension.zip
if [[ ! -f $zip || -n $(find metadata.json package.json package-lock.json tsconfig.json \
        src schemas worker fonts scripts -name __pycache__ -prune -o -newer "$zip" -print -quit) ]]; then
    command -v npm >/dev/null || die 'building the extension needs Node.js and npm'
    echo 'Building the extension...'
    npm ci --no-audit --no-fund
    ./scripts/pack.sh
fi

echo 'Installing the extension...'
gnome-extensions install --force "$zip"

data_home=${XDG_DATA_HOME:-$HOME/.local/share}
installer=$data_home/gnome-shell/extensions/$uuid/worker/install_backend.py
[[ -f $installer ]] || die "the extension is not where it should be: $installer is missing"

# install_backend.py prints JSON lines for the preferences window; show them as text.
read -r -d '' show_progress <<'EOF' || true
import json
import sys

open_line = False
for line in sys.stdin:
    try:
        event = json.loads(line)
        kind = event['event']
    except (ValueError, TypeError, KeyError):
        event, kind = {'message': line.rstrip('\n')}, 'output'  # pip chatter
    if kind == 'progress':
        if sys.stdout.isatty():
            print(f"\r  {event['message']} {event['fraction']:.0%}", end='', flush=True)
            open_line = True
        continue
    if open_line:
        print()
        open_line = False
    if kind in ('step', 'output'):
        print('  ' + event['message'], flush=True)
    elif kind == 'error':
        print('  Error: ' + event['message'], flush=True)
if open_line:
    print()
EOF

echo 'Setting up the AI backend. The first run downloads the Python packages and the model...'
backend_ready=true
python3 "$installer" install | python3 -c "$show_progress" || backend_ready=false

enabled() {
    gsettings get org.gnome.shell enabled-extensions 2>/dev/null | grep -qF "'$1'"
}

echo
echo 'Parallax Clock is installed.'
if ! $backend_ready; then
    cat <<'EOF'

The AI backend is not set up; see the error above. The clock still works, but
without the depth effect or colors from the wallpaper. Fix the problem, then
run ./install.sh again or click Install on the Depth page of the preferences.
EOF
fi

if [[ ${XDG_SESSION_TYPE:-} == x11 ]]; then
    reload='Restart GNOME Shell: press Alt+F2, type r, press Enter.'
else
    reload='Log out and back in. GNOME Shell on Wayland loads extension code only at login.'
fi
echo
if enabled "$uuid"; then
    echo "Next step: $reload"
else
    echo 'Next steps:'
    echo "  1. $reload"
    echo "  2. gnome-extensions enable $uuid"
    echo "  3. Optional, to place the clock and pick its look: gnome-extensions prefs $uuid"
fi

other=depth-clock@suraj-yadav0.github.io
if enabled "$other"; then
    cat <<EOF

Depth Clock ($other) is enabled too, so two clocks will show.
To keep only Parallax Clock: gnome-extensions disable $other
EOF
fi

$backend_ready || exit 1
