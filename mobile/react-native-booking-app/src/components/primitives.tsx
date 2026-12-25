import React, { useEffect, useState } from 'react';
import {
  AccessibilityState,
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  PressableProps,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextProps,
  View,
  ViewStyle,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { MIN_TOUCH, TypographyVariant } from '../theme/tokens';
import { useTheme } from '../theme/ThemeProvider';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color?: string }) {
  const { colors } = useTheme();
  return <Ionicons name={name} size={size} color={color ?? colors.text} accessible={false} />;
}

export function AppText({
  variant = 'body',
  color,
  style,
  ...rest
}: TextProps & { variant?: TypographyVariant; color?: string }) {
  const { colors, typography } = useTheme();
  const defaultColor = variant === 'caption' || variant === 'label' ? colors.textMuted : colors.text;
  return <Text {...rest} style={[typography[variant], { color: color ?? defaultColor }, style]} />;
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  style,
  accessibilityHint,
  testID,
  compact = false,
}: {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
  testID?: string;
  compact?: boolean;
}) {
  const { colors, radius, spacing } = useTheme();
  const inactive = disabled || loading;
  const palette: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
    primary: { bg: colors.primary, fg: colors.textOnPrimary, border: colors.primary },
    secondary: { bg: colors.surface, fg: colors.text, border: colors.border },
    ghost: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
    danger: { bg: colors.dangerSoft, fg: colors.danger, border: colors.dangerSoft },
  };
  const p = palette[variant];
  const state: AccessibilityState = { disabled: inactive, busy: loading };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={state}
      disabled={inactive}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: variant === 'primary' && pressed ? colors.primaryPressed : p.bg,
          borderColor: p.border,
          borderRadius: radius.md,
          paddingHorizontal: compact ? spacing.md : spacing.xl,
          minHeight: compact ? MIN_TOUCH : 52,
          opacity: inactive ? 0.5 : pressed && variant !== 'primary' ? 0.7 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={p.fg} />
      ) : (
        <View style={styles.buttonInner}>
          {icon ? <Icon name={icon} size={compact ? 16 : 18} color={p.fg} /> : null}
          <AppText variant="bodyStrong" color={p.fg} style={compact ? { fontSize: 14 } : undefined}>
            {label}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}

export function Card({
  children,
  style,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: PressableProps['onPress'];
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}) {
  const { colors, radius, spacing } = useTheme();
  const base: ViewStyle = {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.lg,
  };
  if (!onPress) {
    return (
      <View style={[base, style]} testID={testID}>
        {children}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        base,
        { opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.99 : 1 }] },
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  disabled,
  icon,
  accessibilityLabel,
  testID,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  icon?: IconName;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const { colors, radius, spacing } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      style={({ pressed }) => [
        styles.chip,
        {
          borderRadius: radius.pill,
          paddingHorizontal: spacing.lg,
          backgroundColor: selected ? colors.primary : colors.surface,
          borderColor: selected ? colors.primary : colors.border,
          opacity: disabled ? 0.4 : pressed ? 0.8 : 1,
        },
      ]}
    >
      {icon ? <Icon name={icon} size={15} color={selected ? colors.textOnPrimary : colors.textMuted} /> : null}
      <AppText
        variant="caption"
        color={selected ? colors.textOnPrimary : colors.text}
        style={[{ fontWeight: '600' }, disabled ? styles.strike : null]}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

export function Avatar({ name, color, size = 44 }: { name: string; color: string; size?: number }) {
  const initials = name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <View
      accessible={false}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: size * 0.36 }}>{initials}</Text>
    </View>
  );
}

export function Badge({ label, tone }: { label: string; tone: 'success' | 'danger' | 'neutral' | 'warning' }) {
  const { colors, radius, spacing } = useTheme();
  const map = {
    success: [colors.successSoft, colors.success],
    danger: [colors.dangerSoft, colors.danger],
    warning: [colors.warningSoft, colors.warning],
    neutral: [colors.surfaceMuted, colors.textMuted],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 3 }}>
      <AppText variant="label" color={fg}>
        {label}
      </AppText>
    </View>
  );
}

/** Fades and lifts content in on mount. */
export function FadeIn({
  children,
  delay = 0,
  style,
}: {
  children: React.ReactNode;
  delay?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(progress, { toValue: 1, duration: 260, delay, useNativeDriver: true }).start();
  }, [progress, delay]);
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [8, 0] });
  return <Animated.View style={[{ opacity: progress, transform: [{ translateY }] }, style]}>{children}</Animated.View>;
}

export function Divider() {
  const { colors } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }} />;
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  buttonInner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chip: {
    minHeight: MIN_TOUCH,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  strike: { textDecorationLine: 'line-through' },
});

/** Removes the browser focus ring in the web preview; focus is shown by the border colour instead. */
export const noWebOutline = Platform.OS === 'web' ? { outlineWidth: 0, outlineColor: 'transparent' } : null;

export function TextField({
  invalid,
  left,
  right,
  style,
  onFocus,
  onBlur,
  multiline,
  ...rest
}: TextInputProps & { invalid?: boolean; left?: React.ReactNode; right?: React.ReactNode }) {
  const { colors, radius, spacing } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: multiline ? 'flex-start' : 'center',
        gap: spacing.sm,
        minHeight: multiline ? 96 : 52,
        borderWidth: focused ? 2 : 1,
        borderColor: invalid ? colors.danger : focused ? colors.primary : colors.border,
        borderRadius: radius.md,
        backgroundColor: colors.surface,
        overflow: 'hidden',
        paddingHorizontal: focused ? spacing.lg - 1 : spacing.lg,
      }}
    >
      {left}
      <TextInput
        {...rest}
        multiline={multiline}
        placeholderTextColor={colors.textMuted}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          {
            flex: 1,
            alignSelf: 'stretch',
            color: colors.text,
            backgroundColor: 'transparent',
            fontSize: 16,
            paddingVertical: multiline ? spacing.md : 0,
            textAlignVertical: multiline ? 'top' : 'center',
          },
          noWebOutline,
          style,
        ]}
      />
      {right}
    </View>
  );
}
