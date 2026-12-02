import * as Clipboard from 'expo-clipboard';
import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { useSession } from '@/auth/session';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { ThemedText } from '@/components/themed-text';
import { describeError } from '@/lib/errors';

// Shows a new Recovery Key once and waits until the user says it is saved.
// Reached right after sign-up, on the next unlock if the app closed before
// that, and from Settings to replace a lost one.
export default function RecoveryKeyScreen() {
  const session = useSession();
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (session.status !== 'unlocked') return <Redirect href="/" />;

  const key = session.newRecoveryKey;
  if (!key) {
    const create = async () => {
      setBusy(true);
      setMessage(null);
      try {
        await session.replaceRecoveryKey(password);
        setPassword('');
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
              label={busy ? 'One moment…' : 'Create a new Recovery Key'}
              disabled={busy || password.length === 0}
              onPress={() => void create()}
            />
            {!session.recoveryKeyPending && (
              <Button label="Cancel" variant="secondary" onPress={() => router.back()} />
            )}
          </>
        }>
        <ThemedText type="subtitle">New Recovery Key</ThemedText>
        <ThemedText>
          {session.recoveryKeyPending
            ? 'Your Recovery Key was never confirmed as saved, so it may be lost. Make a new one now: without it, a forgotten password means your data is gone.'
            : 'A new Recovery Key replaces the old one, which stops working.'}
        </ThemedText>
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

  const confirm = async () => {
    await session.confirmRecoveryKeySaved();
    router.replace('/');
  };

  return (
    <Screen
      scroll
      footer={<Button label="I saved it, continue" disabled={!saved} onPress={() => void confirm()} />}>
      <ThemedText type="subtitle">Your Recovery Key</ThemedText>
      <ThemedText>
        Your data is encrypted with your password, and nobody can reset it for you. If you forget the
        password, this key is the only way back in. Without either, your data is gone.
      </ThemedText>
      <ThemedText selectable style={styles.recoveryKey}>
        {key}
      </ThemedText>
      <ThemedText themeColor="textSecondary">
        Save it in your password manager or print it. It is shown only once.
      </ThemedText>
      <Button label="Copy" variant="secondary" onPress={() => void Clipboard.setStringAsync(key)} />
      <Button
        label={saved ? 'Saved ✓' : 'I have saved it somewhere safe'}
        variant="secondary"
        onPress={() => setSaved(!saved)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  recoveryKey: { fontFamily: 'monospace', fontSize: 20, lineHeight: 32, textAlign: 'center' },
});
