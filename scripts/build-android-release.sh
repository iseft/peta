#!/usr/bin/env bash
# Builds, signed with the upload key from 1Password:
#   - an .aab for Google Play's internal testing track (`pnpm run play release`
#     or Play Console), where Google re-signs with its app signing key;
#   - an .apk to install directly over USB: adb install -r <file>.
#   pnpm run build:android:release
# which runs this through scripts/op-run.mjs with the teresa-release-mobile
# vault (deployment/env/teresa-release-mobile.env); the 1Password app asks for
# Touch ID.
# Bump expo.android.versionCode in apps/mobile/app.json before every upload:
# Google Play rejects a versionCode it has seen.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MOBILE="$ROOT/apps/mobile"
export JAVA_HOME="${JAVA_HOME:-/Applications/Android Studio.app/Contents/jbr/Contents/Home}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"

KEY_DIR="$(mktemp -d)"
trap 'rm -rf "$KEY_DIR"' EXIT

for name in ANDROID_UPLOAD_KEYSTORE_BASE64 ANDROID_UPLOAD_KEY_ALIAS ANDROID_UPLOAD_KEY_PASSWORD \
  ANDROID_UPLOAD_KEY_SHA256 EXPO_PUBLIC_API_URL; do
  if [ -z "${!name:-}" ]; then
    echo "$name is not set. Run: pnpm run build:android:release" >&2
    exit 1
  fi
done
printf %s "$ANDROID_UPLOAD_KEYSTORE_BASE64" | base64 --decode > "$KEY_DIR/upload.keystore"
unset ANDROID_UPLOAD_KEYSTORE_BASE64
export ANDROID_UPLOAD_KEYSTORE="$KEY_DIR/upload.keystore"
EXPECTED_SHA256="$ANDROID_UPLOAD_KEY_SHA256"

curl -fsS "$EXPO_PUBLIC_API_URL/health" >/dev/null || { echo "The production API does not answer at $EXPO_PUBLIC_API_URL/health." >&2; exit 1; }

VERSION="$(node -p "require('$MOBILE/app.json').expo.version")"
VERSION_CODE="$(node -p "require('$MOBILE/app.json').expo.android.versionCode")"
echo "Building $VERSION ($VERSION_CODE)…"

cd "$MOBILE"
CI=1 npx expo prebuild --platform android --clean
(cd android && ./gradlew bundleRelease assembleRelease)

AAB="$MOBILE/android/app/build/outputs/bundle/release/app-release.aab"
APK="$MOBILE/android/app/build/outputs/apk/release/app-release.apk"
SIGNER="$("$JAVA_HOME/bin/keytool" -printcert -jarfile "$AAB" | grep 'SHA256:' | head -1 | sed 's/.*SHA256: //')"
if [ "$SIGNER" != "$EXPECTED_SHA256" ]; then
  echo "The bundle is not signed with the upload key (signer $SIGNER)." >&2
  exit 1
fi

OUT="$MOBILE/build/teresa-$VERSION-$VERSION_CODE"
mkdir -p "$MOBILE/build"
cp "$AAB" "$OUT.aab"
cp "$APK" "$OUT.apk"
echo "Signed with the upload key:"
echo "  $OUT.aab  → pnpm run play release (or Play Console → Internal testing)"
echo "  $OUT.apk  → adb install -r \"$OUT.apk\""
