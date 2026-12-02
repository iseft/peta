import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { useProfile, useUpdateProfile, type Profile } from '@/api/queries';
import { useSession } from '@/auth/session';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { QueryState } from '@/components/query-state';
import { Row } from '@/components/row';
import { Screen } from '@/components/screen';
import { TextField } from '@/components/text-field';
import { ThemedText } from '@/components/themed-text';
import { isDateOnly, todayDateOnly } from '@/lib/dates';
import { describeError } from '@/lib/errors';
import { moneyInputText, parseMoney } from '@/lib/money';
import { passwordProblem } from '@/lib/passwords';

export default function SettingsScreen() {
  const profile = useProfile();
  if (!profile.data) {
    return (
      <Screen>
        <QueryState error={profile.error} onRetry={() => void profile.refetch()} />
      </Screen>
    );
  }
  return <SettingsForm profile={profile.data} />;
}

function SettingsForm({ profile }: { profile: Profile }) {
  const router = useRouter();
  const session = useSession();
  const updateProfile = useUpdateProfile();
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const currency = profile.defaultCurrency ?? 'EUR';

  const [name, setName] = useState(profile.name ?? '');
  const [balance, setBalance] = useState(
    profile.openingBalance ? moneyInputText(profile.openingBalance.amountMinor, currency) : '',
  );
  const [balanceDate, setBalanceDate] = useState(profile.openingBalance?.date ?? todayDateOnly());
  const [months, setMonths] = useState(String(profile.emergencyFundTargetMonths));
  const [saved, setSaved] = useState(false);

  const balanceMinor = parseMoney(balance, currency);
  const monthsValid = /^\d{1,2}$/.test(months) && Number(months) <= 60;
  const dateValid = isDateOnly(balanceDate) && balanceDate <= todayDateOnly();
  const valid = balanceMinor !== null && monthsValid && dateValid;

  const save = () => {
    if (!valid || balanceMinor === null) return;
    setSaved(false);
    updateProfile.mutate(
      {
        name: name.trim() || null,
        openingBalance: { amountMinor: balanceMinor, currency, date: balanceDate },
        emergencyFundTargetMonths: Number(months),
      },
      { onSuccess: () => setSaved(true) },
    );
  };

  const leave = async () => {
    await session.signOut();
    router.dismissTo('/sign-in');
  };

  const deleteAccount = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await session.deleteAccount();
      router.dismissTo('/sign-in');
    } catch (error) {
      setDeleteError(describeError(error));
      setDeleting(false);
    }
  };

  const confirmDelete = () =>
    Alert.alert(
      'Delete your account?',
      'Your account and everything in it (plans, Subcategories, Payment Details, settings) are deleted from the server. This can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete account',
          style: 'destructive',
          onPress: () => void deleteAccount(),
        },
      ],
    );

  return (
    <Screen scroll>
      <ThemedText type="subtitle">Settings</ThemedText>

      <Card>
        <ThemedText type="smallBold">Account</ThemedText>
        <Row title="Email" detail={profile.email ?? '–'} />
        <Row title="Default Currency" detail={`${currency} · chosen at sign-up`} />
        <TextField label="Name" value={name} onChangeText={setName} autoComplete="name" />
        <TextField
          label={`Opening Balance (${currency})`}
          value={balance}
          onChangeText={setBalance}
          keyboardType="decimal-pad"
          error={balanceMinor === null ? 'Enter an amount' : null}
        />
        <TextField
          label="Opening Balance date"
          value={balanceDate}
          onChangeText={setBalanceDate}
          autoCapitalize="none"
          error={dateValid ? null : 'A date up to today, as YYYY-MM-DD'}
        />
        <TextField
          label="Emergency Fund Target (months)"
          value={months}
          onChangeText={setMonths}
          keyboardType="number-pad"
          error={monthsValid ? null : 'A whole number up to 60'}
        />
        <Button
          label={updateProfile.isPending ? 'Saving…' : 'Save'}
          disabled={!valid || updateProfile.isPending}
          onPress={save}
        />
        {saved && <ThemedText type="small" themeColor="textSecondary">Saved.</ThemedText>}
        {updateProfile.error && <ThemedText>{updateProfile.error.message}</ThemedText>}
      </Card>

      <Card>
        <ThemedText type="smallBold">Payment Details</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          Tap to copy the name and number. Long-press to edit.
        </ThemedText>
        {profile.paymentDetails.map((detail) => (
          <Row
            key={detail.id}
            title={detail.label}
            detail={[detail.holderName, detail.value].filter(Boolean).join(' · ')}
            onPress={async () => {
              await Clipboard.setStringAsync(
                [detail.holderName, detail.value].filter(Boolean).join('\n'),
              );
              Alert.alert('Copied', `${detail.label} is on the clipboard.`);
            }}
            onLongPress={() => router.push({ pathname: '/payment-detail', params: { id: detail.id } })}
          />
        ))}
        <Button
          label="Add Payment Details"
          variant="secondary"
          onPress={() => router.push('/payment-detail')}
        />
      </Card>

      <Card>
        <ThemedText type="smallBold">Categories</ThemedText>
        <Row
          title="Active Categories"
          detail="Your Subcategories: rename, archive or delete"
          onPress={() => router.push('/categories')}
          trailing={<ThemedText>›</ThemedText>}
        />
      </Card>

      <ChangePassword />

      <Card>
        <ThemedText type="smallBold">Recovery Key</ThemedText>
        <Row
          title="Create a new Recovery Key"
          detail="If you lost yours. The old one stops working."
          onPress={() => router.push('/recovery-key')}
          trailing={<ThemedText>›</ThemedText>}
        />
      </Card>

      <View style={styles.actions}>
        <Button label="Sign out" variant="secondary" onPress={() => void leave()} />
        <Button
          label={deleting ? 'Deleting…' : 'Delete account'}
          variant="secondary"
          disabled={deleting}
          onPress={confirmDelete}
        />
        {deleteError && (
          <ThemedText>Couldn&apos;t delete the account: {deleteError}. Try again.</ThemedText>
        )}
      </View>
    </Screen>
  );
}

// The new password re-wraps the key to the data on the phone (ADR 0004).
// Every other device is signed out.
function ChangePassword() {
  const session = useSession();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const problem = next ? passwordProblem(next, '') : null;

  const change = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await session.changePassword(current, next);
      setCurrent('');
      setNext('');
      setMessage('Password changed. Other devices are signed out.');
    } catch (error) {
      setMessage(describeError(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <ThemedText type="smallBold">Password</ThemedText>
      <TextField
        label="Current password"
        value={current}
        onChangeText={setCurrent}
        secureTextEntry
        autoComplete="current-password"
      />
      <TextField
        label="New password"
        value={next}
        onChangeText={setNext}
        secureTextEntry
        autoComplete="new-password"
        error={problem}
      />
      <Button
        label={busy ? 'Changing…' : 'Change password'}
        variant="secondary"
        disabled={busy || !current || !next || problem !== null}
        onPress={() => void change()}
      />
      {message && <ThemedText accessibilityLiveRegion="polite">{message}</ThemedText>}
    </Card>
  );
}

const styles = StyleSheet.create({
  actions: { gap: 12 },
});
