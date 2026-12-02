#!/usr/bin/env bash
# Builds, signed with the key in 1Password:
#   - an .aab to upload to Google Play's internal testing track (Peta is for a
#     few invited people), where the key is the upload key and Google signs
#     what testers install (Play App Signing);
#   - an .apk to install directly over USB: adb install -r <file>.
#   pnpm run build:android:release        (`eval $(op signin)` first if needed)
# Bump expo.android.versionCode in apps/mobile/app.json before every build:
# Google Play rejects a versionCode it has seen. Never replace the key.
set -euo pipefail

VAULT="PETA"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MOBILE="$ROOT/apps/mobile"
export JAVA_HOME="${JAVA_HOME:-/Applications/Android Studio.app/Contents/jbr/Contents/Home}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"

KEY_DIR="$(mktemp -d)"
trap 'rm -rf "$KEY_DIR"' EXIT

# The setup wizard creates this item (stage "Android signing key").
op read "op://$VAULT/Android signing key/keystore" --out-file "$KEY_DIR/release.keystore" >/dev/null
export ANDROID_UPLOAD_KEYSTORE="$KEY_DIR/release.keystore"
export ANDROID_UPLOAD_KEY_ALIAS="$(op read "op://$VAULT/Android signing key/key_alias")"
export ANDROID_UPLOAD_KEY_PASSWORD="$(op read "op://$VAULT/Android signing key/password")"
EXPECTED_SHA256="$(op read "op://$VAULT/Android signing key/sha256_fingerprint")"

# Expo inlines EXPO_PUBLIC_ values into the bundle, and values already in the
# environment win over apps/mobile/.env (which points at the emulator), so a
# release always talks to Railway. The wizard saves the URL.
export EXPO_PUBLIC_API_URL="$(op read "op://$VAULT/Railway/api_url_prod")"
[[ "$EXPO_PUBLIC_API_URL" =~ ^https://[^/]+/api$ ]] || { echo "api_url_prod must be https://<host>/api, got $EXPO_PUBLIC_API_URL" >&2; exit 1; }
curl -fsS "$EXPO_PUBLIC_API_URL/health" >/dev/null || { echo "The production API does not answer at $EXPO_PUBLIC_API_URL/health." >&2; exit 1; }

VERSION="$(node -p "require('$MOBILE/app.json').expo.version")"
VERSION_CODE="$(node -p "require('$MOBILE/app.json').expo.android.versionCode")"
echo "Building $VERSION ($VERSION_CODE)…"

cd "$MOBILE"
CI=1 npx expo prebuild --platform android --clean
(cd android && ./gradlew bundleRelease assembleRelease)

AAB="$MOBILE/android/app/build/outputs/bundle/release/app-release.aab"
APK="$MOBILE/android/app/build/outputs/apk/release/app-release.apk"
AAB_SIGNER="$("$JAVA_HOME/bin/keytool" -printcert -jarfile "$AAB" | grep 'SHA256:' | head -1 | sed 's/.*SHA256: //')"
if [ "$AAB_SIGNER" != "$EXPECTED_SHA256" ]; then
  echo "The bundle is not signed with the release key (signer $AAB_SIGNER)." >&2
  exit 1
fi
APKSIGNER="$(ls -d "$ANDROID_HOME"/build-tools/*/ | sort -V | tail -1)apksigner"
SIGNER="$("$APKSIGNER" verify --print-certs "$APK" | grep 'SHA-256 digest' | head -1 | sed 's/.*: //' | tr 'a-f' 'A-F' | sed 's/../&:/g; s/:$//')"
if [ "$SIGNER" != "$EXPECTED_SHA256" ]; then
  echo "The APK is not signed with the release key (signer $SIGNER)." >&2
  exit 1
fi

OUT="$MOBILE/build/peta-$VERSION-$VERSION_CODE"
mkdir -p "$MOBILE/build"
cp "$AAB" "$OUT.aab"
cp "$APK" "$OUT.apk"
echo "Signed with the release key:"
echo "  $OUT.aab  → Play Console: Testing → Internal testing → Create new release"
echo "  $OUT.apk  → adb install -r \"$OUT.apk\""
