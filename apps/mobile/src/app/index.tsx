import { Redirect } from 'expo-router';

import { useProfile } from '@/api/queries';
import { useSession } from '@/auth/session';
import { QueryState } from '@/components/query-state';
import { Screen } from '@/components/screen';

// Sign-in is required, then unlocking (ADR 0004), then onboarding sets the
// Default Currency everything else is shown in.
export default function Index() {
  const { status, recoveryKeyPending } = useSession();
  const profile = useProfile();

  if (status === 'loading') return <Screen><QueryState error={null} onRetry={() => {}} /></Screen>;
  if (status === 'signedOut') return <Redirect href="/sign-in" />;
  if (status === 'locked') return <Redirect href="/unlock" />;
  if (recoveryKeyPending) return <Redirect href="/recovery-key" />;
  if (!profile.data) {
    return (
      <Screen>
        <QueryState error={profile.error} onRetry={() => void profile.refetch()} />
      </Screen>
    );
  }
  if (!profile.data.onboarded) return <Redirect href="/onboarding" />;
  return <Redirect href="/monthly" />;
}
