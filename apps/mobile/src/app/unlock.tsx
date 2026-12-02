import { Redirect } from 'expo-router';
import { useState } from 'react';

import { useSession } from '@/auth/session';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { ThemedText } from '@/components/themed-text';
import { APP_NAME } from '@/config';
import { describeError } from '@/lib/errors';

// Still signed in, but the key to the data is not in memory: unlock with the
// fingerprint or device PIN, or with the password.
export default function UnlockScreen() {
  const session = useSession();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (session.status !== 'locked') return <Redirect href="/" />;

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (error) {
      setMessage(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      scroll
      footer={
        <>
          <Button
            label={busy ? 'One moment…' : 'Unlock'}
            disabled={busy || password.length === 0}
            onPress={() => run(() => session.unlock(password))}
          />
          <Button
            label="Use fingerprint or PIN"
            variant="secondary"
            disabled={busy}
            onPress={() =>
              run(async () => {
                if (!(await session.unlockWithBiometrics())) {
                  throw new Error('Not available on this device. Use your password.');
                }
              })
            }
          />
          <Button label="Sign out" variant="secondary" onPress={() => void session.signOut()} />
        </>
      }>
      <ThemedText type="title">{APP_NAME}</ThemedText>
      <ThemedText themeColor="textSecondary">Signed in as {session.email}</ThemedText>
      <TextField
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
      />
      {message && <ThemedText accessibilityLiveRegion="polite">{message}</ThemedText>}
    </Screen>
  );
}
