#!/usr/bin/env bash
# Sign only the finished builds. No signing material goes into the artifacts.
set -euo pipefail
umask 077
work=$(mktemp -d "$RUNNER_TEMP/sign.XXXXXX")
out="$RUNNER_TEMP/packages"
keychain="$work/signing.keychain-db"
cleanup() {
  if [[ -f "$work/installed" ]]; then
    while IFS= read -r file; do rm -f "$file"; done < "$work/installed"
  fi
  if [[ -s "$work/search-list" ]]; then
    security list-keychains -d user -s "${search_list[@]}" || true
  fi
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

# Both Xcode export and codesign need the identity on the user search list.
import_identity() {
  local prefix="$1" kind="$2" password path
  local data="${prefix}_P12_BASE64" pass="${prefix}_P12_PASSWORD"
  require_settings "$data" "$pass"
  printf %s "${!data}" | base64 -D > "$work/signing.p12"
  unset "$data"
  security list-keychains -d user | sed -E 's/^[[:space:]]*"//;s/"$//' > "$work/original"
  search_list=()
  while IFS= read -r path; do
    [[ -z "$path" ]] || search_list+=("$path")
  done < "$work/original"
  [[ -n "${search_list[0]:-}" ]] || { echo "Empty keychain search list"; exit 1; }
  mv "$work/original" "$work/search-list"
  password=$(openssl rand -hex 24)
  security create-keychain -p "$password" "$keychain"
  security set-keychain-settings -lut 3600 "$keychain"
  security unlock-keychain -p "$password" "$keychain"
  security list-keychains -d user -s "$keychain" "${search_list[@]}"
  security import "$work/signing.p12" -k "$keychain" -P "${!pass}" -T /usr/bin/codesign
  unset "$pass"
  security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$keychain" >/dev/null
  identity=$(security find-identity -v -p codesigning "$keychain" | awk -v kind="\"$kind:" 'index($0, kind) {print $2}')
  [[ "$identity" =~ ^[[:xdigit:]]{40}$ ]] || { echo "Expected one valid $kind identity"; exit 1; }
}

# Each target needs a matching App Store profile. Never replace a local profile.
install_profile() {
  local var="$1" bundle="$2" uuid file app_id
  local dir="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
  printf %s "${!var}" | base64 -D > "$work/$var.mobileprovision"
  security cms -D -i "$work/$var.mobileprovision" -o "$work/$var.plist"
  uuid=$(plutil -extract UUID raw "$work/$var.plist")
  app_id=$(plutil -extract Entitlements.application-identifier raw "$work/$var.plist")
  [[ "$uuid" =~ ^[[:xdigit:]-]{36}$ && "$app_id" == "$APPLE_TEAM_ID.$bundle" ]] || {
    echo "Invalid $var for $bundle" >&2; exit 1
  }
  mkdir -p "$dir"
  file="$dir/$uuid.mobileprovision"
  if [[ -e "$file" ]]; then
    cmp -s "$work/$var.mobileprovision" "$file" || { echo "Profile UUID conflict" >&2; exit 1; }
  else
    printf '%s\n' "$file" >> "$work/installed"
    cp "$work/$var.mobileprovision" "$file"
  fi
  /usr/libexec/PlistBuddy -c "Add :provisioningProfiles:$bundle string $uuid" "$work/ExportOptions.plist"
}

package_ios() {
  local archive="$RUNNER_TEMP/CyberUI.xcarchive"
  if [[ -z "${IOS_P12_BASE64:-}${IOS_P12_PASSWORD:-}${IOS_PROFILE_BASE64:-}${WATCH_PROFILE_BASE64:-}" ]]; then
    echo "::notice::No distribution signing material. Archiving the unsigned iOS and Watch build."
    ditto -c -k --keepParent "$archive" "$out/Watt-a-Drive-unsigned.xcarchive.zip"
    return
  fi
  require_settings APPLE_TEAM_ID IOS_BUNDLE_ID IOS_PROFILE_BASE64 WATCH_PROFILE_BASE64
  import_identity IOS "Apple Distribution"
  local plist="$work/ExportOptions.plist"
  plutil -create xml1 "$plist"
  plutil -insert method -string app-store-connect "$plist"
  plutil -insert destination -string export "$plist"
  plutil -insert signingStyle -string manual "$plist"
  plutil -insert signingCertificate -string "$identity" "$plist"
  plutil -insert teamID -string "$APPLE_TEAM_ID" "$plist"
  plutil -insert manageAppVersionAndBuildNumber -bool NO "$plist"
  plutil -insert provisioningProfiles -dictionary "$plist"
  install_profile IOS_PROFILE_BASE64 "$IOS_BUNDLE_ID"
  install_profile WATCH_PROFILE_BASE64 "$IOS_BUNDLE_ID.watchkitapp"
  unset IOS_PROFILE_BASE64 WATCH_PROFILE_BASE64
  xcodebuild -exportArchive -archivePath "$archive" -exportPath "$work/export" \
    -exportOptionsPlist "$plist"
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
    import_identity MACOS "Developer ID Application"
    codesign --force --sign "$identity" --options runtime --timestamp "$app"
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
