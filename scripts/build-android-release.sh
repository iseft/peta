#!/usr/bin/env bash
# Builds a release APK for installing over USB (no Play Store: Peta is for a
# few invited people), signed with the key in 1Password:
#   pnpm run build:android:release        (`eval $(op signin)` first if needed)
#   adb install -r apps/mobile/build/peta-<version>-<code>.apk
# Bump expo.android.versionCode in apps/mobile/app.json for every build you
# hand out. Android only installs an update over the old app when the signing
# key is the same, so never replace the key.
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
(cd android && ./gradlew assembleRelease)

APK="$MOBILE/android/app/build/outputs/apk/release/app-release.apk"
APKSIGNER="$(ls -d "$ANDROID_HOME"/build-tools/*/ | sort -V | tail -1)apksigner"
SIGNER="$("$APKSIGNER" verify --print-certs "$APK" | grep 'SHA-256 digest' | head -1 | sed 's/.*: //' | tr 'a-f' 'A-F' | sed 's/../&:/g; s/:$//')"
if [ "$SIGNER" != "$EXPECTED_SHA256" ]; then
  echo "The APK is not signed with the release key (signer $SIGNER)." >&2
  exit 1
fi

OUT="$MOBILE/build/peta-$VERSION-$VERSION_CODE.apk"
mkdir -p "$MOBILE/build"
cp "$APK" "$OUT"
echo "Signed with the release key: $OUT"
echo "Install on a phone connected over USB: adb install -r \"$OUT\""
