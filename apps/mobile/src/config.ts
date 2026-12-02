// EXPO_PUBLIC_ variables are inlined at build time. Locally this is the
// Android emulator's address for the Mac it runs on; release builds get the
// Railway URL from scripts/build-android-release.sh.
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:3000/api';

// Better Auth lives under the API at /api/auth.
export const API_ORIGIN = API_URL.replace(/\/api\/?$/, '');

// One name for the app everywhere (packages/shared/src/app.ts); app.json's
// expo.name must match it.
export { APP_NAME } from '@peta/shared';
