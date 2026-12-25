import React, { useEffect, useMemo } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { createApi } from '../api';
import { configureNotificationHandler } from '../notifications/reminders';
import { AppStateProvider, useAppState } from '../state/AppState';
import { ThemeProvider, useTheme } from '../theme/ThemeProvider';

const api = createApi();

function ThemedStack() {
  const { colors, scheme, typography } = useTheme();
  const screenOptions = useMemo(
    () => ({
      headerStyle: { backgroundColor: colors.background },
      headerTintColor: colors.text,
      headerTitleStyle: { fontFamily: typography.heading.fontFamily, fontWeight: '600' as const },
      headerShadowVisible: false,
      headerBackButtonDisplayMode: 'minimal' as const,
      contentStyle: { backgroundColor: colors.background },
      animation: 'slide_from_right' as const,
    }),
    [colors, typography],
  );
  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={screenOptions}>
        <Stack.Screen name="index" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="onboarding" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="login" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="service/[id]" options={{ title: '' }} />
        <Stack.Screen name="book/[serviceId]" options={{ title: 'Book' }} />
        <Stack.Screen name="booking/[id]" options={{ title: 'Booking' }} />
        <Stack.Screen name="notifications" options={{ headerShown: false, presentation: 'modal' }} />
      </Stack>
    </>
  );
}

function ThemeFromSettings({ children }: { children: React.ReactNode }) {
  const { settings } = useAppState();
  return <ThemeProvider preference={settings.theme}>{children}</ThemeProvider>;
}

export default function RootLayout() {
  useEffect(() => {
    configureNotificationHandler();
  }, []);
  return (
    <SafeAreaProvider>
      <AppStateProvider api={api}>
        <ThemeFromSettings>
          <ThemedStack />
        </ThemeFromSettings>
      </AppStateProvider>
    </SafeAreaProvider>
  );
}
