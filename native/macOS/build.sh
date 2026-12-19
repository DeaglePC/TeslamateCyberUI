#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
[ -f frontend/build/native/index.html ] || { echo "Run npm run build:native in frontend first." >&2; exit 1; }
out="${1:-$PWD/native/macOS/build}"
app="$out/Watt a Drive.app"
[ ! -e "$app" ] || { echo "Output exists. Choose a fresh output directory." >&2; exit 1; }
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
compile() {
  swiftc -O -target "$1-apple-macosx14.0" -parse-as-library \
    native/apple/Shared/WebAssets.swift native/apple/Shared/LaunchFleet.swift native/macOS/CyberUI.swift -o "$2"
}
binary="$app/Contents/MacOS/CyberUI"
if [ "${MACOS_UNIVERSAL:-0}" = 1 ]; then
  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  compile arm64 "$work/arm64"
  compile x86_64 "$work/x86_64"
  xcrun lipo -create "$work/arm64" "$work/x86_64" -output "$binary"
else
  compile "$(uname -m)" "$binary"
fi
cp native/macOS/Info.plist "$app/Contents/"
if [ -n "${RELEASE_VERSION:-}" ]; then
  plutil -replace CFBundleShortVersionString -string "$RELEASE_VERSION" "$app/Contents/Info.plist"
  plutil -replace CFBundleVersion -string "${BUILD_NUMBER:?Missing build number}" "$app/Contents/Info.plist"
fi
cp native/macOS/CyberUI.icns "$app/Contents/Resources/"
cp -R native/macOS/*.lproj "$app/Contents/Resources/"
cp -R frontend/build/native "$app/Contents/Resources/Web"
codesign -s - --force "$app"
codesign --verify --strict "$app"
printf 'Built %s\n' "$app"
