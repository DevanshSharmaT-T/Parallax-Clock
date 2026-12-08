#!/usr/bin/env bash
# Builds the installable zip in build/, the format extensions.gnome.org accepts.
set -euo pipefail
cd "$(dirname "$0")/.."

./scripts/build.sh
mkdir -p build
gnome-extensions pack dist --force --out-dir=build \
    --extra-source=lib --extra-source=worker --extra-source=fonts
ls -l build/*.shell-extension.zip
