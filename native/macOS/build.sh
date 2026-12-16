#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
[ -f frontend/build/native/index.html ] || { echo "Run npm run build:native in frontend first." >&2; exit 1; }
out="${1:-$PWD/native/macOS/build}"
app="$out/CyberUI.app"
[ ! -e "$app" ] || { echo "Output exists. Choose a fresh output directory." >&2; exit 1; }
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
swiftc -O -target "$(uname -m)-apple-macosx14.0" -parse-as-library \
  native/apple/Shared/WebAssets.swift native/macOS/CyberUI.swift -o "$app/Contents/MacOS/CyberUI"
cp native/macOS/Info.plist "$app/Contents/"
cp native/macOS/CyberUI.icns "$app/Contents/Resources/"
cp -R frontend/build/native "$app/Contents/Resources/Web"
codesign -s - --force "$app"
codesign --verify --strict "$app"
printf 'Built %s\n' "$app"
