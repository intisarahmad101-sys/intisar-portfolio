import { ActivityIndicator, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useAppState } from '../state/AppState';
import { useTheme } from '../theme/ThemeProvider';

/** Decides where the app opens: onboarding, sign-in or the home tab. */
export default function Gate() {
  const { hydrated, onboarded, session } = useAppState();
  const { colors } = useTheme();
  if (!hydrated) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primary} accessibilityLabel="Loading" />
      </View>
    );
  }
  if (!onboarded) return <Redirect href="/onboarding" />;
  if (!session) return <Redirect href="/login" />;
  return <Redirect href="/(tabs)" />;
}
