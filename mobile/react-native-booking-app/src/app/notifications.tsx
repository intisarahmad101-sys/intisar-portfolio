import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Banner } from '../components/layout';
import { AppText, Button, Card, Icon, IconName } from '../components/primitives';
import { getPermissionState, PermissionState, requestPermission } from '../notifications/reminders';
import { useAppState } from '../state/AppState';
import { useTheme } from '../theme/ThemeProvider';

const BENEFITS: { icon: IconName; text: string }[] = [
  { icon: 'alarm-outline', text: 'A reminder the day before each appointment' },
  { icon: 'flash-outline', text: 'Booked at short notice? A reminder 2 hours before instead' },
  { icon: 'shield-checkmark-outline', text: 'No marketing messages. Turn it off any time.' },
];

export default function NotificationsPermission() {
  const { colors, spacing, radius } = useTheme();
  const { updateSettings } = useAppState();
  const [state, setState] = useState<PermissionState | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    getPermissionState().then(setState);
    void updateSettings({ notificationsPrompted: true });
  }, [updateSettings]);

  async function enable() {
    setAsking(true);
    const result = await requestPermission();
    setState(result);
    setAsking(false);
    if (result === 'granted') {
      await updateSettings({ reminders: true });
      router.back();
    }
  }

  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flex: 1, padding: spacing.xl, gap: spacing.xl, justifyContent: 'center' }}>
        <View style={{ alignItems: 'center', gap: spacing.lg }}>
          <View
            style={{
              width: 112,
              height: 112,
              borderRadius: radius.xl * 2,
              backgroundColor: colors.primarySoft,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="notifications" size={52} color={colors.primary} />
          </View>
          <AppText variant="display" style={{ textAlign: 'center' }} accessibilityRole="header">
            Never miss a visit
          </AppText>
          <AppText variant="body" color={colors.textMuted} style={{ textAlign: 'center' }}>
            Allow notifications and we&apos;ll remind you before each appointment.
          </AppText>
        </View>

        <Card style={{ gap: spacing.md }}>
          {BENEFITS.map((b) => (
            <View key={b.text} style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
              <Icon name={b.icon} size={20} color={colors.primary} />
              <AppText variant="body" style={{ flex: 1 }}>
                {b.text}
              </AppText>
            </View>
          ))}
        </Card>

        {state === 'granted' ? (
          <Banner icon="checkmark-circle-outline" tone="success" text="Notifications are on. You're all set." />
        ) : null}
        {state === 'denied' ? (
          <Banner
            icon="alert-circle-outline"
            text="Notifications are blocked. You can allow them in your phone's settings."
          />
        ) : null}
        {state === 'unsupported' ? (
          <Banner
            icon="information-circle-outline"
            text="Reminders work in the iOS and Android app. This preview can't show them."
          />
        ) : null}
      </View>

      <View style={{ padding: spacing.xl, gap: spacing.sm }}>
        {state === 'denied' ? (
          <Button label="Open settings" onPress={() => Linking.openSettings()} />
        ) : state === 'granted' ? (
          <Button label="Done" onPress={close} />
        ) : (
          <Button
            label="Allow notifications"
            onPress={enable}
            loading={asking}
            disabled={state === 'unsupported'}
            testID="allow-notifications"
          />
        )}
        {state !== 'granted' ? <Button label="Not now" variant="ghost" onPress={close} /> : null}
      </View>
    </SafeAreaView>
  );
}
