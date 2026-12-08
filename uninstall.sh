#!/usr/bin/env bash
# Removes Parallax Clock for the current user: the extension, its settings, the
# AI backend (Python environment and model), cached results and the clock font
# the backend installed.
#
#   ./uninstall.sh        asks before removing anything
#   ./uninstall.sh -y     does not ask
#
# Honors XDG_DATA_HOME and XDG_CACHE_HOME.
set -euo pipefail
cd "$(dirname "$0")"

assume_yes=false
case "$*" in
    '') ;;
    -y | --yes) assume_yes=true ;;
    -h | --help)
        echo "usage: $0 [-y]"
        exit 0
        ;;
    *)
        echo "usage: $0 [-y]" >&2
        exit 2
        ;;
esac

if [[ $EUID -eq 0 ]]; then
    echo 'uninstall.sh: run this as your normal user, not as root' >&2
    exit 1
fi

uuid=$(python3 -c 'import json; print(json.load(open("metadata.json"))["uuid"])')
data_home=${XDG_DATA_HOME:-$HOME/.local/share}
cache_home=${XDG_CACHE_HOME:-$HOME/.cache}
extension_dir=$data_home/gnome-shell/extensions/$uuid
# Shared with src/lib/paths.ts and worker/install_backend.py.
data_dir=$data_home/parallax-clock
cache_dir=$cache_home/parallax-clock
fonts_dir=$data_home/fonts/parallax-clock
settings_path=/org/gnome/shell/extensions/parallax-clock/

if ! $assume_yes; then
    echo 'This removes Parallax Clock and everything it stored:'
    for path in "$extension_dir" "$data_dir" "$cache_dir" "$fonts_dir"; do
        if [[ -e $path ]]; then
            echo "  $path ($(du -sh "$path" | cut -f1))"
        fi
    done
    echo "  the settings under $settings_path"
    answer=
    read -r -p 'Continue? [y/N] ' answer || true
    if [[ $answer != [yY]* ]]; then
        echo 'Nothing was removed.'
        exit 1
    fi
fi

# GNOME Shell disables the extension and deletes it. It cannot when it is not
# reachable or has not loaded the extension yet, so then delete the files.
still_loaded=false
if [[ -d $extension_dir ]] && ! gnome-extensions uninstall "$uuid" 2>/dev/null; then
    rm -rf -- "$extension_dir"
    still_loaded=true
fi

if command -v dconf >/dev/null; then
    dconf reset -f "$settings_path"
else
    echo "dconf not found, so the settings under $settings_path were kept." >&2
fi

rm -rf -- "$data_dir" "$cache_dir"
if [[ -d $fonts_dir ]]; then
    rm -rf -- "$fonts_dir"
    if command -v fc-cache >/dev/null; then
        fc-cache "$data_home/fonts" || true
    fi
fi

echo 'Parallax Clock was removed.'
if $still_loaded; then
    echo 'If the clock is still on screen, log out and back in.'
fi
