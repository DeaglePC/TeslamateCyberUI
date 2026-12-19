#!/usr/bin/env bash
# Sign only the finished builds. No signing material goes into the artifacts.
set -euo pipefail
umask 077
work=$(mktemp -d "$RUNNER_TEMP/sign.XXXXXX")
out="$RUNNER_TEMP/packages"
keychain="$work/signing.keychain-db"
cleanup() {
  if [[ -f "$keychain" ]]; then security delete-keychain "$keychain" || true; fi
  rm -rf "$work"
}
trap cleanup EXIT

require_settings() {
  local name
  for name in "$@"; do
    if [[ -z "${!name:-}" ]]; then
      echo "::error::Missing signing setting $name" >&2
      exit 1
    fi
  done
}

api_key() {
  require_settings ASC_KEY_ID ASC_ISSUER_ID ASC_KEY_BASE64
  printf %s "$ASC_KEY_BASE64" | base64 -D > "$work/AuthKey.p8"
  unset ASC_KEY_BASE64
}

package_ios() {
  local archive="$RUNNER_TEMP/CyberUI.xcarchive"
  if [[ -z "${ASC_KEY_BASE64:-}${ASC_KEY_ID:-}${ASC_ISSUER_ID:-}" ]]; then
    echo "::notice::No App Store Connect key. Archiving the unsigned iOS and Watch build."
    ditto -c -k --keepParent "$archive" "$out/Watt-a-Drive-unsigned.xcarchive.zip"
    return
  fi
  require_settings APPLE_TEAM_ID IOS_BUNDLE_ID
  api_key
  local plist="$work/ExportOptions.plist"
  plutil -create xml1 "$plist"
  plutil -insert method -string app-store-connect "$plist"
  plutil -insert destination -string export "$plist"
  plutil -insert signingStyle -string automatic "$plist"
  plutil -insert teamID -string "$APPLE_TEAM_ID" "$plist"
  plutil -insert manageAppVersionAndBuildNumber -bool NO "$plist"
  xcodebuild -exportArchive -archivePath "$archive" -exportPath "$work/export" \
    -exportOptionsPlist "$plist" -allowProvisioningUpdates \
    -authenticationKeyPath "$work/AuthKey.p8" -authenticationKeyID "$ASC_KEY_ID" \
    -authenticationKeyIssuerID "$ASC_ISSUER_ID"
  local ipa="$out/Watt-a-Drive.ipa"
  cp "$work"/export/*.ipa "$ipa"
  ditto -x -k "$ipa" "$work/expanded"
  local app="$work/expanded/Payload/CyberUI.app"
  codesign --verify --deep --strict "$app"
  codesign --verify --strict "$app/Watch/CyberUIWatch.app"
  [[ "$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")" == "$IOS_BUNDLE_ID" ]]
  [[ "$(plutil -extract CFBundleIdentifier raw "$app/Watch/CyberUIWatch.app/Info.plist")" == "$IOS_BUNDLE_ID.watchkitapp" ]]
  ditto -c -k --keepParent "$archive/dSYMs" "$out/Watt-a-Drive-dSYMs.zip"
}

package_mac() {
  local app="$RUNNER_TEMP/mac/Watt a Drive.app"
  local label=adhoc
  local archs
  archs=$(xcrun lipo -archs "$app/Contents/MacOS/CyberUI")
  [[ " $archs " == *" arm64 "* && " $archs " == *" x86_64 "* ]]
  if [[ -n "${MACOS_P12_BASE64:-}${MACOS_P12_PASSWORD:-}" ]]; then
    require_settings MACOS_P12_BASE64 MACOS_P12_PASSWORD
    local password identity
    password=$(openssl rand -hex 24)
    printf %s "$MACOS_P12_BASE64" | base64 -D > "$work/developer-id.p12"
    unset MACOS_P12_BASE64
    security create-keychain -p "$password" "$keychain"
    security unlock-keychain -p "$password" "$keychain"
    security import "$work/developer-id.p12" -k "$keychain" -P "$MACOS_P12_PASSWORD" -T /usr/bin/codesign
    unset MACOS_P12_PASSWORD
    security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$keychain" >/dev/null
    identity=$(security find-identity -v -p codesigning "$keychain" | awk '/"Developer ID Application:/{print $2}')
    [[ "$identity" =~ ^[[:xdigit:]]{40}$ ]] || { echo "Expected one Developer ID Application identity"; exit 1; }
    codesign --force --sign "$identity" --keychain "$keychain" --options runtime --timestamp "$app"
    label=developer-id
  else
    echo "::notice::No Developer ID certificate. This macOS build uses an ad hoc signature."
  fi
  if [[ "${MACOS_NOTARIZE:-}" == true ]]; then
    [[ "$label" == developer-id ]] || { echo "Notarization requires Developer ID signing"; exit 1; }
    api_key
    ditto -c -k --keepParent "$app" "$work/submit.zip"
    xcrun notarytool submit "$work/submit.zip" --wait --timeout 20m \
      --key "$work/AuthKey.p8" --key-id "$ASC_KEY_ID" --issuer "$ASC_ISSUER_ID"
    xcrun stapler staple "$app"
    xcrun stapler validate "$app"
    label=notarized
  fi
  codesign --verify --deep --strict --verbose "$app"
  ditto -c -k --keepParent "$app" "$out/Watt-a-Drive-macOS-$label.zip"
}

case "$1" in
  ios) package_ios ;;
  macos) package_mac ;;
  *) exit 2 ;;
esac
