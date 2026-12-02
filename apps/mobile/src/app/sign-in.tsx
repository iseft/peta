import * as Clipboard from 'expo-clipboard';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { useSession } from '@/auth/session';
import { Button } from '@/components/button';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { ThemedText } from '@/components/themed-text';
import { APP_NAME } from '@/config';
import { describeError } from '@/lib/errors';
import { MIN_PASSWORD_LENGTH, passwordProblem } from '@/lib/passwords';

type Mode = 'sign-in' | 'sign-up' | 'recover';

// Email + password. The password never leaves the phone: the app derives a
// key from it, so nobody (the server included) can reset it. Only the
// Recovery Key shown at sign-up can (ADR 0004).
export default function SignInScreen() {
  const session = useSession();
  const [mode, setMode] = useState<Mode>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [newRecoveryKey, setNewRecoveryKey] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (session.status === 'unlocked' || session.status === 'locked') return <Redirect href="/" />;

  if (newRecoveryKey) {
    return (
      <Screen
        scroll
        footer={
          <Button
            label="I saved it, continue"
            disabled={!saved}
            onPress={() => session.confirmRecoveryKeySaved()}
          />
        }>
        <ThemedText type="subtitle">Your Recovery Key</ThemedText>
        <ThemedText>
          Your data is encrypted with your password, and nobody can reset it for you. If you forget
          the password, this key is the only way back in. Without either, your data is gone.
        </ThemedText>
        <ThemedText selectable style={styles.recoveryKey}>
          {newRecoveryKey}
        </ThemedText>
        <ThemedText themeColor="textSecondary">
          Save it in your password manager or print it. It is shown only once.
        </ThemedText>
        <Button
          label="Copy"
          variant="secondary"
          onPress={() => void Clipboard.setStringAsync(newRecoveryKey)}
        />
        <Button
          label={saved ? 'Saved ✓' : 'I have saved it somewhere safe'}
          variant="secondary"
          onPress={() => setSaved(!saved)}
        />
      </Screen>
    );
  }

  const switchTo = (next: Mode) => {
    setMessage(null);
    setPassword('');
    setConfirmation('');
    setMode(next);
  };

  const needsNewPassword = mode !== 'sign-in';
  const problem = needsNewPassword && password ? passwordProblem(password, confirmation) : null;
  const ready =
    email.includes('@') &&
    password.length > 0 &&
    (!needsNewPassword || (problem === null && confirmation === password)) &&
    (mode !== 'sign-up' || inviteCode.trim().length > 0) &&
    (mode !== 'recover' || recoveryKey.trim().length > 0);

  const submit = async () => {
    setBusy(true);
    setMessage(null);
    try {
      if (mode === 'sign-in') await session.signIn(email, password);
      if (mode === 'recover') await session.recover(email, recoveryKey, password);
      if (mode === 'sign-up') setNewRecoveryKey(await session.register(email, password, inviteCode));
    } catch (error) {
      setMessage(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  const action = { 'sign-in': 'Sign in', 'sign-up': 'Create account', recover: 'Set new password' }[mode];

  return (
    <Screen
      scroll
      footer={
        <>
          <Button label={busy ? 'One moment…' : action} disabled={busy || !ready} onPress={submit} />
          <Button
            label={mode === 'sign-in' ? 'I have an invite' : 'Back to sign-in'}
            variant="secondary"
            onPress={() => switchTo(mode === 'sign-in' ? 'sign-up' : 'sign-in')}
          />
        </>
      }>
      <ThemedText type="title">{APP_NAME}</ThemedText>
      <ThemedText themeColor="textSecondary">
        {mode === 'recover'
          ? 'Enter your Recovery Key to choose a new password. Your data stays as it is.'
          : 'Plan what you spend, see what you actually spend, and keep to 50/30/20.'}
      </ThemedText>
      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        autoCorrect={false}
      />
      {mode === 'sign-up' && (
        <TextField
          label="Invite code"
          value={inviteCode}
          onChangeText={setInviteCode}
          autoCapitalize="none"
          autoCorrect={false}
        />
      )}
      {mode === 'recover' && (
        <TextField
          label="Recovery Key"
          value={recoveryKey}
          onChangeText={setRecoveryKey}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder="XXXX-XXXX-…"
        />
      )}
      <TextField
        label={mode === 'recover' ? 'New password' : 'Password'}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete={needsNewPassword ? 'new-password' : 'current-password'}
        hint={needsNewPassword ? `At least ${MIN_PASSWORD_LENGTH} characters. A short sentence works well.` : undefined}
      />
      {needsNewPassword && (
        <TextField
          label="Password again"
          value={confirmation}
          onChangeText={setConfirmation}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
          error={problem ?? undefined}
        />
      )}
      {mode === 'sign-in' && (
        <Pressable accessibilityRole="button" onPress={() => switchTo('recover')} style={styles.link}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            Forgot your password? Use your Recovery Key.
          </ThemedText>
        </Pressable>
      )}
      {busy && (
        <ThemedText type="small" themeColor="textSecondary">
          Deriving your key from the password takes a second or two.
        </ThemedText>
      )}
      {message && <ThemedText accessibilityLiveRegion="polite">{message}</ThemedText>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  recoveryKey: { fontFamily: 'monospace', fontSize: 20, lineHeight: 32, textAlign: 'center' },
  link: { minHeight: 48, justifyContent: 'center' },
});
