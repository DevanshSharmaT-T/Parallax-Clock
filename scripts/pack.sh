#!/usr/bin/env bash
# Builds the installable zip in build/, the format extensions.gnome.org accepts.
set -euo pipefail
cd "$(dirname "$0")/.."

./scripts/build.sh
mkdir -p build
if command -v gnome-extensions >/dev/null; then
    gnome-extensions pack dist --force --out-dir=build \
        --extra-source=lib --extra-source=worker --extra-source=fonts
else
    # Without GNOME Shell, as on CI: the same files gnome-extensions packs.
    # gnome-extensions install compiles the schema, so the compiled one stays out.
    uuid=$(node -p "require('./metadata.json').uuid")
    zip=$PWD/build/$uuid.shell-extension.zip
    rm -f "$zip"
    (cd dist && zip -qr "$zip" . -x schemas/gschemas.compiled)
fi
ls -l build/*.shell-extension.zip
