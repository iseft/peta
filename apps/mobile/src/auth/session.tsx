import {
  recoveryStartResultSchema,
  vaultSchema,
  type RecoveryFinishDTO,
  type RegisterDTO,
} from '@teresa/shared';
import { useQueryClient } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { api, setSessionExpiredHandler } from '@/api/client';
import { authClient } from '@/auth/auth-client';
import { APP_NAME } from '@/config';
import {
  createRecoveryKey,
  createVault,
  derivePasswordKeys,
  KDF_VERSION,
  keyFromText,
  keyToText,
  normalizeEmail,
  ready,
  recoveryKeysFromText,
  unwrapKey,
  wrapKey,
} from '@/crypto/vault-crypto';

// signedOut: no session. locked: a session, but the Data Key is not in memory
// (app restart). unlocked: the Data Key is in memory and data can be read.
export type SessionStatus = 'loading' | 'signedOut' | 'locked' | 'unlocked';

interface Session {
  status: SessionStatus;
  email: string | null;
  dataKey: Uint8Array | null;
  signIn(email: string, password: string): Promise<void>;
  register(email: string, password: string, inviteCode: string): Promise<void>;
  // True until the user confirms they saved their Recovery Key, even across
  // restarts: if the app closes on that screen, they are asked for a new one.
  recoveryKeyPending: boolean;
  // The Recovery Key to show, held in memory only until confirmed.
  newRecoveryKey: string | null;
  replaceRecoveryKey(password: string): Promise<void>;
  confirmRecoveryKeySaved(): Promise<void>;
  recover(email: string, recoveryKey: string, newPassword: string): Promise<void>;
  unlock(password: string): Promise<void>;
  unlockWithBiometrics(): Promise<boolean>;
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  signOut(): Promise<void>;
  deleteAccount(): Promise<void>;
}

export class SessionError extends Error {}

const EMAIL_KEY = 'teresa_email';
// The Data Key, readable only after a fingerprint or the device PIN.
const DATA_KEY = 'teresa_data_key';
// The email whose Recovery Key has not been confirmed as saved. Kept across
// sign-out, so signing in again still asks.
const RECOVERY_PENDING_KEY = 'teresa_recovery_key_pending';
const BIOMETRIC_OPTIONS: SecureStore.SecureStoreOptions = {
  requireAuthentication: true,
  authenticationPrompt: `Unlock ${APP_NAME}`,
};

const SessionContext = createContext<Session | null>(null);

// Argon2id blocks the JS thread for about a second; this lets a spinner paint
// first.
function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 50));
}

async function rememberDataKey(dataKey: Uint8Array): Promise<void> {
  try {
    await SecureStore.setItemAsync(DATA_KEY, keyToText(dataKey), BIOMETRIC_OPTIONS);
  } catch {
    // No screen lock or biometrics on this device: unlock with the password
    // on every start instead.
  }
}

async function forgetLocalData(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(DATA_KEY).catch(() => {}),
    SecureStore.deleteItemAsync(EMAIL_KEY).catch(() => {}),
  ]);
}

async function signInWithAuthHash(email: string, authHash: string): Promise<void> {
  const result = await authClient.signIn.email({ email, password: authHash });
  if (result.error) {
    throw new SessionError(
      result.error.status === 401 ? 'Wrong email or password' : (result.error.message ?? 'Sign-in failed'),
    );
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<SessionStatus>('loading');
  const [email, setEmail] = useState<string | null>(null);
  const [dataKey, setDataKey] = useState<Uint8Array | null>(null);
  const [recoveryPendingFor, setRecoveryPendingFor] = useState<string | null>(null);
  const [newRecoveryKey, setNewRecoveryKey] = useState<string | null>(null);

  const clearLocal = useCallback(async () => {
    await forgetLocalData();
    queryClient.clear();
    setNewRecoveryKey(null);
    setDataKey(null);
    setEmail(null);
    setStatus('signedOut');
  }, [queryClient]);

  const finishUnlock = useCallback(async (userEmail: string, key: Uint8Array) => {
    await SecureStore.setItemAsync(EMAIL_KEY, userEmail);
    await rememberDataKey(key);
    setEmail(userEmail);
    setDataKey(key);
    setStatus('unlocked');
  }, []);

  const unlockWithBiometrics = useCallback(async () => {
    try {
      const stored = await SecureStore.getItemAsync(DATA_KEY, BIOMETRIC_OPTIONS);
      if (!stored) return false;
      setDataKey(keyFromText(stored));
      setStatus('unlocked');
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(() => void clearLocal());
    void (async () => {
      await ready();
      const storedEmail = await SecureStore.getItemAsync(EMAIL_KEY);
      setRecoveryPendingFor(await SecureStore.getItemAsync(RECOVERY_PENDING_KEY));
      const session = await authClient.getSession().catch(() => null);
      // Only a definite "no session" signs out. Without a network the answer
      // is unknown, so the app stays signed in and shows a retry instead.
      const unreachable = !session || (!!session.error && session.error.status !== 401);
      if (!storedEmail || (!unreachable && !session?.data)) {
        await clearLocal();
        return;
      }
      setEmail(storedEmail);
      setStatus('locked');
      await unlockWithBiometrics();
    })();
  }, [clearLocal, unlockWithBiometrics]);

  const value = useMemo<Session>(
    () => ({
      status,
      email,
      dataKey,

      async signIn(rawEmail, password) {
        const userEmail = normalizeEmail(rawEmail);
        await yieldToUi();
        const keys = derivePasswordKeys(password, userEmail);
        await signInWithAuthHash(userEmail, keys.authHash);
        const vault = await api('/account/vault', vaultSchema);
        await finishUnlock(userEmail, unwrapKey(vault.wrappedDataKey, keys.wrappingKey));
      },

      async register(rawEmail, password, inviteCode) {
        const userEmail = normalizeEmail(rawEmail);
        await yieldToUi();
        const vault = createVault(password, userEmail);
        const body: RegisterDTO = {
          email: userEmail,
          inviteCode: inviteCode.trim(),
          authHash: vault.authHash,
          kdfVersion: vault.kdfVersion,
          wrappedDataKey: vault.wrappedDataKey,
          recoveryWrappedDataKey: vault.recoveryWrappedDataKey,
          recoveryProof: vault.recoveryProof,
        };
        await api('/account/register', null, { method: 'POST', body, signedIn: false });
        await signInWithAuthHash(userEmail, vault.authHash);
        await SecureStore.setItemAsync(RECOVERY_PENDING_KEY, userEmail);
        setRecoveryPendingFor(userEmail);
        setNewRecoveryKey(vault.recoveryKey);
        await finishUnlock(userEmail, vault.dataKey);
      },

      recoveryKeyPending: !!email && recoveryPendingFor === email,
      newRecoveryKey,

      async replaceRecoveryKey(password) {
        if (!email || !dataKey) throw new SessionError('Unlock first');
        await yieldToUi();
        const { authHash } = derivePasswordKeys(password, email);
        const fresh = createRecoveryKey(dataKey);
        await api('/account/recovery-key', null, {
          method: 'POST',
          body: {
            authHash,
            recoveryWrappedDataKey: fresh.recoveryWrappedDataKey,
            recoveryProof: fresh.recoveryProof,
          },
          expireSessionOn401: false,
        });
        await SecureStore.setItemAsync(RECOVERY_PENDING_KEY, email);
        setRecoveryPendingFor(email);
        setNewRecoveryKey(fresh.recoveryKey);
      },

      async confirmRecoveryKeySaved() {
        await SecureStore.deleteItemAsync(RECOVERY_PENDING_KEY);
        setRecoveryPendingFor(null);
        setNewRecoveryKey(null);
      },

      async recover(rawEmail, recoveryKey, newPassword) {
        const userEmail = normalizeEmail(rawEmail);
        const recoveryKeys = recoveryKeysFromText(recoveryKey);
        if (!recoveryKeys) throw new SessionError('That is not a Recovery Key: check every group');
        const { recoveryWrappedDataKey } = await api('/account/recovery/start', recoveryStartResultSchema, {
          method: 'POST',
          body: { email: userEmail, recoveryProof: recoveryKeys.recoveryProof },
          signedIn: false,
        });
        const key = unwrapKey(recoveryWrappedDataKey, recoveryKeys.wrappingKey);
        await yieldToUi();
        const keys = derivePasswordKeys(newPassword, userEmail);
        const body: RecoveryFinishDTO = {
          email: userEmail,
          recoveryProof: recoveryKeys.recoveryProof,
          newAuthHash: keys.authHash,
          kdfVersion: KDF_VERSION,
          wrappedDataKey: wrapKey(key, keys.wrappingKey),
        };
        await api('/account/recovery/finish', null, { method: 'POST', body, signedIn: false });
        await signInWithAuthHash(userEmail, keys.authHash);
        await finishUnlock(userEmail, key);
      },

      async unlock(password) {
        if (!email) throw new SessionError('Sign in again');
        await yieldToUi();
        const keys = derivePasswordKeys(password, email);
        const vault = await api('/account/vault', vaultSchema);
        let key: Uint8Array;
        try {
          key = unwrapKey(vault.wrappedDataKey, keys.wrappingKey);
        } catch {
          throw new SessionError('Wrong password');
        }
        await finishUnlock(email, key);
      },

      unlockWithBiometrics,

      async changePassword(currentPassword, newPassword) {
        if (!email || !dataKey) throw new SessionError('Unlock first');
        await yieldToUi();
        const current = derivePasswordKeys(currentPassword, email);
        const next = derivePasswordKeys(newPassword, email);
        await api('/account/password', null, {
          method: 'POST',
          body: {
            currentAuthHash: current.authHash,
            newAuthHash: next.authHash,
            wrappedDataKey: wrapKey(dataKey, next.wrappingKey),
          },
          expireSessionOn401: false,
        });
        // The server ended every session, this one included.
        await signInWithAuthHash(email, next.authHash);
      },

      async signOut() {
        await authClient.signOut().catch(() => {});
        await clearLocal();
      },

      async deleteAccount() {
        await api('/account', null, { method: 'DELETE' });
        await authClient.signOut().catch(() => {});
        await clearLocal();
      },
    }),
    [status, email, dataKey, recoveryPendingFor, newRecoveryKey, finishUnlock, unlockWithBiometrics, clearLocal],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession outside SessionProvider');
  return session;
}
