#!/bin/sh
# Uses only JDK 17, platform android-36 and Android SDK Build-Tools 36.
set -eu
cd "$(dirname "$0")/../.."
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
: "${sdk:?Set ANDROID_HOME to your Android SDK directory}"
: "${JAVA_HOME:?Set JAVA_HOME to JDK 17}"
export PATH="$JAVA_HOME/bin:$PATH"
tools="$sdk/build-tools/${BUILD_TOOLS_VERSION:-36.0.0}"
jar="$sdk/platforms/android-36/android.jar"
[ -f frontend/build/native/index.html ] || { echo "Run npm run build:native first." >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
dir=native/android
mkdir -p "$dir/build" "$work/classes" "$work/assets/Web"
cp -R frontend/build/native/. "$work/assets/Web/"
sed 's|<head>|<head><script>window.cyberNative="android"</script>|' frontend/build/native/index.html > "$work/assets/Web/index.html"
"$tools/aapt2" compile --dir "$dir/res" -o "$work/resources.zip"
"$tools/aapt2" link --manifest "$dir/AndroidManifest.xml" -I "$jar" --auto-add-overlay \
  -A "$work/assets" -0 glb -0 webp -o "$work/base.apk" "$work/resources.zip"
javac --release 11 -encoding UTF-8 -classpath "$jar" -d "$work/classes" "$dir/src/com/teslamate/cyberui/Dashboard.java"
jar cf "$work/app.jar" -C "$work/classes" .
"$tools/d8" --min-api 28 --lib "$jar" --output "$work" "$work/app.jar"
(cd "$work"; zip -q -0 base.apk classes.dex)
"$tools/zipalign" -f -p 4 "$work/base.apk" "$work/aligned.apk"
key="$dir/build/debug.keystore"
if [ ! -f "$key" ]; then
  keytool -genkeypair -keystore "$key" -storepass android -keypass android -alias androiddebugkey \
    -dname 'CN=CyberUI Debug' -keyalg RSA -keysize 2048 -validity 3650
fi
apk="$dir/build/CyberUI-debug.apk"
"$tools/apksigner" sign --ks "$key" --ks-pass pass:android --key-pass pass:android --out "$apk" "$work/aligned.apk"
"$tools/apksigner" verify --verbose "$apk"
echo "Built $apk"
