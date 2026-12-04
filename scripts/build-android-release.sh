#!/usr/bin/env bash
# Builds the Google Play upload bundle (.aab), signed with the upload key from
# 1Password; Google re-signs it with its app signing key. Upload it with
# `pnpm run play release` (internal testing). Testers install from Play only.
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
(cd android && ./gradlew bundleRelease)

AAB="$MOBILE/android/app/build/outputs/bundle/release/app-release.aab"
SIGNER="$("$JAVA_HOME/bin/keytool" -printcert -jarfile "$AAB" | grep 'SHA256:' | head -1 | sed 's/.*SHA256: //')"
if [ "$SIGNER" != "$EXPECTED_SHA256" ]; then
  echo "The bundle is not signed with the upload key (signer $SIGNER)." >&2
  exit 1
fi

OUT="$MOBILE/build/teresa-$VERSION-$VERSION_CODE"
mkdir -p "$MOBILE/build"
cp "$AAB" "$OUT.aab"
echo "Signed with the upload key: $OUT.aab"
echo "Next: pnpm run play release"
