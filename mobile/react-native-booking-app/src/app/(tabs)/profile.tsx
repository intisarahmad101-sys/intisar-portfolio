import React, { useState } from 'react';
import { Linking, Pressable, Switch, View } from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Screen } from '../../components/layout';
import { AppText, Avatar, Button, Card, Divider, Icon, IconName } from '../../components/primitives';
import { BUSINESS } from '../../data/seed';
import { useAppState } from '../../state/AppState';
import { ThemePreference, useTheme } from '../../theme/ThemeProvider';

function Row({
  icon,
  label,
  value,
  onPress,
  right,
}: {
  icon: IconName;
  label: string;
  value?: string;
  onPress?: () => void;
  right?: React.ReactNode;
}) {
  const { colors, spacing } = useTheme();
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 }}>
      <Icon name={icon} size={20} color={colors.primary} />
      <View style={{ flex: 1 }}>
        <AppText variant="body">{label}</AppText>
        {value ? <AppText variant="caption">{value}</AppText> : null}
      </View>
      {right ?? (onPress ? <Icon name="chevron-forward" size={18} color={colors.textMuted} /> : null)}
    </View>
  );
  return onPress ? (
    <Pressable accessibilityRole="button" accessibilityLabel={value ? `${label}, ${value}` : label} onPress={onPress}>
      {body}
    </Pressable>
  ) : (
    body
  );
}

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export default function Profile() {
  const { colors, spacing, radius } = useTheme();
  const { session, settings, updateSettings, signOut, bookings } = useAppState();
  const [leaving, setLeaving] = useState(false);
  const version = Constants.expoConfig?.version ?? '1.0.0';

  async function leave(clear: boolean) {
    setLeaving(true);
    await signOut(clear);
    router.replace(clear ? '/onboarding' : '/login');
  }

  return (
    <Screen testID="profile-screen">
      <AppText variant="title" accessibilityRole="header">
        Profile
      </AppText>

      {session ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Avatar name={session.user.name} color={colors.accent} size={52} />
          <View style={{ flex: 1 }}>
            <AppText variant="heading">{session.user.name}</AppText>
            <AppText variant="caption">{session.user.email}</AppText>
          </View>
          <View style={{ alignItems: 'center' }}>
            <AppText variant="title" color={colors.primary}>
              {bookings.filter((b) => b.status !== 'cancelled').length}
            </AppText>
            <AppText variant="caption">bookings</AppText>
          </View>
        </Card>
      ) : null}

      <AppText variant="label">APPEARANCE</AppText>
      <View
        accessibilityRole="radiogroup"
        style={{ flexDirection: 'row', backgroundColor: colors.surfaceMuted, borderRadius: radius.md, padding: 4 }}
      >
        {THEMES.map((t) => {
          const selected = settings.theme === t.value;
          return (
            <Pressable
              key={t.value}
              accessibilityRole="radio"
              accessibilityLabel={`${t.label} theme`}
              accessibilityState={{ selected, checked: selected }}
              onPress={() => updateSettings({ theme: t.value })}
              testID={`theme-${t.value}`}
              style={{
                flex: 1,
                minHeight: 40,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: radius.sm,
                backgroundColor: selected ? colors.surface : 'transparent',
              }}
            >
              <AppText variant="bodyStrong" style={{ fontSize: 14 }} color={selected ? colors.text : colors.textMuted}>
                {t.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      <AppText variant="label">NOTIFICATIONS</AppText>
      <Card style={{ paddingVertical: spacing.xs }}>
        <Row
          icon="alarm-outline"
          label="Appointment reminders"
          value="The day before each visit"
          right={
            <Switch
              value={settings.reminders}
              onValueChange={(v) => updateSettings({ reminders: v })}
              accessibilityLabel="Appointment reminders"
              trackColor={{ true: colors.primary, false: colors.border }}
              thumbColor={colors.surface}
            />
          }
        />
        <Divider />
        <Row
          icon="notifications-outline"
          label="Notification permission"
          onPress={() => router.push('/notifications')}
        />
      </Card>

      <AppText variant="label">THE SALON</AppText>
      <Card style={{ paddingVertical: spacing.xs }}>
        <Row
          icon="call-outline"
          label="Call us"
          value={BUSINESS.phone}
          onPress={() => Linking.openURL(`tel:${BUSINESS.phone.replace(/[^\d]/g, '')}`)}
        />
        <Divider />
        <Row
          icon="mail-outline"
          label="Email"
          value={BUSINESS.email}
          onPress={() => Linking.openURL(`mailto:${BUSINESS.email}`)}
        />
        <Divider />
        <Row icon="location-outline" label="Address" value={BUSINESS.address} />
      </Card>

      <View style={{ gap: spacing.sm }}>
        <Button
          label="Sign out"
          variant="secondary"
          icon="log-out-outline"
          onPress={() => leave(false)}
          disabled={leaving}
          testID="sign-out"
        />
        <Button
          label="Sign out and clear data on this device"
          variant="ghost"
          onPress={() => leave(true)}
          disabled={leaving}
        />
      </View>
      <AppText variant="caption" style={{ textAlign: 'center' }}>
        {BUSINESS.name} · version {version} · demo data
      </AppText>
    </Screen>
  );
}
