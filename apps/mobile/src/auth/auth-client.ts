import { expoClient } from '@better-auth/expo/client';
import { createAuthClient } from 'better-auth/react';
import * as SecureStore from 'expo-secure-store';

import { API_ORIGIN } from '@/config';

// Keeps the session cookie in the Android Keystore-backed SecureStore.
export const authClient = createAuthClient({
  baseURL: API_ORIGIN,
  basePath: '/api/auth',
  plugins: [expoClient({ scheme: 'teresa', storagePrefix: 'teresa', storage: SecureStore })],
});
