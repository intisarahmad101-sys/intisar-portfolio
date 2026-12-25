import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Banner } from '../components/layout';
import { AppText, Button, Icon, TextField } from '../components/primitives';
import { BUSINESS } from '../data/seed';
import { DEMO_EMAIL, DEMO_PASSWORD, validateLogin } from '../lib/validation';
import { useAppState } from '../state/AppState';
import { useTheme } from '../theme/ThemeProvider';

export default function Login() {
  const { colors, spacing } = useTheme();
  const { signIn } = useAppState();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errors = touched ? validateLogin(email, password) : {};

  async function submit() {
    setTouched(true);
    if (Object.keys(validateLogin(email, password)).length) return;
    setSubmitting(true);
    setError(null);
    try {
      await signIn(email, password);
      router.replace('/(tabs)');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-in failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{ padding: spacing.xl, gap: spacing.xl, flexGrow: 1, justifyContent: 'center' }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ gap: spacing.md }}>
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: 18,
                backgroundColor: colors.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="leaf" size={28} color={colors.textOnPrimary} />
            </View>
            <AppText variant="display" accessibilityRole="header">
              Welcome back
            </AppText>
            <AppText variant="body" color={colors.textMuted}>
              Sign in to book and manage your visits at {BUSINESS.name}.
            </AppText>
          </View>

          {error ? <Banner icon="alert-circle-outline" tone="danger" text={error} /> : null}

          <View style={{ gap: spacing.lg }}>
            <View style={{ gap: spacing.xs }}>
              <AppText variant="label">EMAIL</AppText>
              <TextField
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                textContentType="emailAddress"
                placeholder="you@example.com"
                accessibilityLabel="Email"
                testID="email-input"
                invalid={!!errors.email}
              />
              {errors.email ? (
                <AppText variant="caption" color={colors.danger} accessibilityLiveRegion="polite">
                  {errors.email}
                </AppText>
              ) : null}
            </View>
            <View style={{ gap: spacing.xs }}>
              <AppText variant="label">PASSWORD</AppText>
              <TextField
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoComplete="password"
                textContentType="password"
                placeholder="At least 6 characters"
                accessibilityLabel="Password"
                testID="password-input"
                onSubmitEditing={submit}
                invalid={!!errors.password}
                right={
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                    onPress={() => setShowPassword((v) => !v)}
                    hitSlop={10}
                    style={{ width: 32, height: 44, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Icon name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textMuted} />
                  </Pressable>
                }
              />
              {errors.password ? (
                <AppText variant="caption" color={colors.danger} accessibilityLiveRegion="polite">
                  {errors.password}
                </AppText>
              ) : null}
            </View>
          </View>

          <View style={{ gap: spacing.md }}>
            <Button label="Sign in" onPress={submit} loading={submitting} testID="sign-in" />
            <Button
              label="Use the demo account"
              variant="ghost"
              onPress={() => {
                setEmail(DEMO_EMAIL);
                setPassword(DEMO_PASSWORD);
              }}
              accessibilityHint="Fills in a sample email and password"
            />
          </View>
          <AppText variant="caption" style={{ textAlign: 'center' }}>
            Demo build: any email and a 6+ character password will sign you in.
          </AppText>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
