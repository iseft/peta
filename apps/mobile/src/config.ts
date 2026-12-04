// EXPO_PUBLIC_ variables are inlined at build time. Point this at a local API
// with EXPO_PUBLIC_API_URL=http://10.0.2.2:3000/api in apps/mobile/.env (the
// Android emulator's address for the Mac it runs on). Release builds get the
// production URL from deployment/env/teresa-release-mobile.env.
export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? 'https://backend-production-94232749.up.railway.app/api';

// Better Auth lives under the API at /api/auth.
export const API_ORIGIN = API_URL.replace(/\/api\/?$/, '');

// One name for the app everywhere (packages/shared/src/app.ts); app.json's
// expo.name must match it.
export { APP_NAME } from '@teresa/shared';
