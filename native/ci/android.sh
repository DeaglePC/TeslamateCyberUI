#!/usr/bin/env bash
# Called after assembling and aligning the APK without any signing credentials.
set -euo pipefail
input=native/android/build/CyberUI-unsigned.apk
output="$RUNNER_TEMP/packages"
tools="$ANDROID_HOME/build-tools/36.0.0"
if [[ -z "${ANDROID_KEYSTORE_BASE64:-}${ANDROID_KEYSTORE_PASSWORD:-}${ANDROID_KEY_ALIAS:-}${ANDROID_KEY_PASSWORD:-}" ]]; then
  echo "::notice::Android signing is not configured. The unsigned APK cannot be installed."
  cp "$input" "$output/Watt-a-Drive-unsigned.apk"
  exit 0
fi
: "${ANDROID_KEYSTORE_BASE64:?}" "${ANDROID_KEYSTORE_PASSWORD:?}" "${ANDROID_KEY_ALIAS:?}" "${ANDROID_KEY_PASSWORD:?}"
keystore=$(mktemp "$RUNNER_TEMP/keystore.XXXXXX")
trap 'rm -f "$keystore"' EXIT
printf %s "$ANDROID_KEYSTORE_BASE64" | base64 --decode > "$keystore"
unset ANDROID_KEYSTORE_BASE64
apk="$output/Watt-a-Drive.apk"
"$tools/apksigner" sign --ks "$keystore" --ks-key-alias "$ANDROID_KEY_ALIAS" \
  --ks-pass env:ANDROID_KEYSTORE_PASSWORD --key-pass env:ANDROID_KEY_PASSWORD \
  --out "$apk" "$input"
"$tools/apksigner" verify --verbose --print-certs "$apk"
"$tools/zipalign" -c -p 4 "$apk"
