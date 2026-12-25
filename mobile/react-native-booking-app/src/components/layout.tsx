import React, { useEffect, useState } from 'react';
import { Animated, RefreshControl, ScrollView, StyleProp, View, ViewStyle } from 'react-native';
import { Edge, SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeProvider';
import { AppText, Button, Icon, IconName } from './primitives';

export function Screen({
  children,
  scroll = true,
  edges = ['top'],
  contentStyle,
  refreshing,
  onRefresh,
  footer,
  testID,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  contentStyle?: StyleProp<ViewStyle>;
  refreshing?: boolean;
  onRefresh?: () => void;
  footer?: React.ReactNode;
  testID?: string;
}) {
  const { colors, spacing } = useTheme();
  const padding: ViewStyle = { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.lg };
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: colors.background }} testID={testID}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[padding, contentStyle]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            onRefresh ? (
              <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
            ) : undefined
          }
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, contentStyle]}>{children}</View>
      )}
      {footer ? (
        <View
          style={{
            paddingHorizontal: spacing.lg,
            paddingTop: spacing.md,
            paddingBottom: spacing.lg,
            borderTopWidth: 1,
            borderTopColor: colors.border,
            backgroundColor: colors.surface,
          }}
        >
          {footer}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <AppText variant="heading" accessibilityRole="header">
        {title}
      </AppText>
      {action}
    </View>
  );
}

/** Pulsing placeholder block used while content loads. */
export function Skeleton({
  height,
  width = '100%',
  radius = 12,
}: {
  height: number;
  width?: ViewStyle['width'];
  radius?: number;
}) {
  const { colors } = useTheme();
  const [pulse] = useState(() => new Animated.Value(0.5));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.5, duration: 650, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <Animated.View
      style={{ height, width, borderRadius: radius, backgroundColor: colors.surfaceMuted, opacity: pulse }}
    />
  );
}

export function LoadingList({ rows = 3, label = 'Loading' }: { rows?: number; label?: string }) {
  const { spacing } = useTheme();
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} style={{ gap: spacing.md }}>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} height={88} />
      ))}
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  message,
  actionLabel,
  onAction,
  tone = 'neutral',
  testID,
}: {
  icon: IconName;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: 'neutral' | 'danger';
  testID?: string;
}) {
  const { colors, spacing, radius } = useTheme();
  const fg = tone === 'danger' ? colors.danger : colors.primary;
  const bg = tone === 'danger' ? colors.dangerSoft : colors.primarySoft;
  return (
    <View
      testID={testID}
      style={{ alignItems: 'center', paddingVertical: spacing.xxl, paddingHorizontal: spacing.xl, gap: spacing.md }}
    >
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: radius.pill,
          backgroundColor: bg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} size={28} color={fg} />
      </View>
      <AppText variant="heading" style={{ textAlign: 'center' }} accessibilityRole="header">
        {title}
      </AppText>
      <AppText variant="body" color={colors.textMuted} style={{ textAlign: 'center' }}>
        {message}
      </AppText>
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} variant="secondary" compact style={{ marginTop: spacing.sm }} />
      ) : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <EmptyState
      icon="cloud-offline-outline"
      tone="danger"
      title="Couldn't load this"
      message={message}
      actionLabel="Try again"
      onAction={onRetry}
      testID="error-state"
    />
  );
}

export function Banner({
  icon,
  text,
  tone = 'warning',
}: {
  icon: IconName;
  text: string;
  tone?: 'warning' | 'success' | 'danger';
}) {
  const { colors, spacing, radius } = useTheme();
  const map = {
    warning: [colors.warningSoft, colors.warning],
    success: [colors.successSoft, colors.success],
    danger: [colors.dangerSoft, colors.danger],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View
      accessibilityRole="alert"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        backgroundColor: bg,
        borderRadius: radius.md,
        paddingVertical: spacing.sm,
        paddingHorizontal: spacing.md,
      }}
    >
      <Icon name={icon} size={18} color={fg} />
      <AppText variant="caption" color={fg} style={{ flex: 1, fontWeight: '600' }}>
        {text}
      </AppText>
    </View>
  );
}
