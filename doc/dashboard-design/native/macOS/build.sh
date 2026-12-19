#!/bin/sh
# Requires Apple command-line tools with the macOS 26 SDK. Does not install an application.
set -eu
source_dir="$(cd "$(dirname "$0")" && pwd)"
web_dir="$(cd "$source_dir/../.." && pwd)"
destination="${1:-$HOME/Downloads}"
app="$destination/CyberUI Preview.app"
contents="$app/Contents"
if [ -e "$app" ]; then
  printf 'Output already exists: %s\n' "$app" >&2
  exit 1
fi
mkdir -p "$contents/MacOS" "$contents/Resources/Web"
swiftc -O -parse-as-library -target "$(uname -m)-apple-macosx14.0" "$source_dir/Preview.swift" -o "$contents/MacOS/CyberUI"
cp "$web_dir"/index.html "$web_dir"/*.css "$web_dir"/*.js "$contents/Resources/Web/"
cp -R "$web_dir"/assets "$contents/Resources/Web/"
cp "$source_dir/CyberUI.icns" "$contents/Resources/"
cp "$source_dir/Info.plist" "$contents/"
codesign --sign - --force "$app"
codesign --verify --strict "$app"
printf 'Built %s\n' "$app"
