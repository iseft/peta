import { SpaceGrotesk_700Bold, useFonts } from '@expo-google-fonts/space-grotesk';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, StyleSheet, useColorScheme, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { SessionProvider } from '@/auth/session';
import { Colors } from '@/constants/theme';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
});

export default function RootLayout() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const colors = Colors[scheme];
  // The display font is optional: if it fails to load, headings fall back to the system font.
  const [fontsLoaded, fontError] = useFonts({ SpaceGrotesk_700Bold });
  const navigationTheme = scheme === 'dark' ? DarkTheme : DefaultTheme;

  return (
    <GestureHandlerRootView style={styles.fill}>
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <ThemeProvider
            value={{
              ...navigationTheme,
              colors: {
                ...navigationTheme.colors,
                background: colors.background,
                card: colors.background,
                text: colors.text,
                primary: colors.accent,
              },
            }}>
            <StatusBar style="auto" />
            {!fontsLoaded && !fontError ? (
              <View style={[styles.center, { backgroundColor: colors.background }]}>
                <ActivityIndicator color={colors.text} />
              </View>
            ) : (
              <Stack screenOptions={{ headerShown: false }}>
                <Stack.Screen name="budget-item" options={{ presentation: 'modal' }} />
                <Stack.Screen name="payment-detail" options={{ presentation: 'modal' }} />
              </Stack>
            )}
          </ThemeProvider>
        </SessionProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
});
