#!/usr/bin/env bash
# Compiles the TypeScript and assembles the extension directory in dist/.
set -euo pipefail
cd "$(dirname "$0")/.."

rm -rf dist
npx tsc
cp metadata.json src/stylesheet.css dist/
mkdir -p dist/schemas dist/worker dist/fonts
cp schemas/*.gschema.xml dist/schemas/
glib-compile-schemas dist/schemas
cp worker/segment.py worker/install_backend.py worker/models.json worker/requirements.txt dist/worker/
cp fonts/Antonio-VariableFont_wght.ttf fonts/OFL.txt dist/fonts/
