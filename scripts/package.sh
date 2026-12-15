#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
ares-package --no-minify -o "$work" app
ares-package -i "$work"/*.ipk
cp "$work"/*.ipk dist/rewind.ipk
