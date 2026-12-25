import { View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { CATEGORY_ICONS } from '../../components/cards';
import { EmptyState, LoadingList, Screen, SectionHeader } from '../../components/layout';
import { AppText, Avatar, Badge, Button, Card, FadeIn, Icon } from '../../components/primitives';
import { BUSINESS, CATEGORY_LABELS, CATEGORY_NOTES } from '../../data/seed';
import { formatDuration, formatPrice } from '../../lib/dates';
import { useAppState } from '../../state/AppState';
import { useTheme } from '../../theme/ThemeProvider';

export default function ServiceDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, spacing, radius } = useTheme();
  const { services, staff, catalogState } = useAppState();
  const service = services.find((s) => s.id === id);

  if (!service) {
    return (
      <Screen edges={[]}>
        {catalogState === 'loading' ? (
          <LoadingList rows={3} label="Loading service" />
        ) : (
          <EmptyState
            icon="help-circle-outline"
            title="Service not found"
            message="It may have been removed from the menu."
            actionLabel="Back to services"
            onAction={() => router.back()}
          />
        )}
      </Screen>
    );
  }

  const team = staff.filter((m) => service.staffIds.includes(m.id));

  return (
    <Screen
      edges={['bottom']}
      footer={
        <Button
          label={`Book now · ${formatPrice(service.priceCents)}`}
          icon="calendar-outline"
          onPress={() => router.push(`/book/${service.id}`)}
          testID="book-now"
        />
      }
    >
      <Stack.Screen options={{ title: CATEGORY_LABELS[service.category] }} />
      <FadeIn style={{ gap: spacing.lg }}>
        <View
          style={{
            height: 168,
            borderRadius: radius.xl,
            backgroundColor: colors.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              position: 'absolute',
              width: 220,
              height: 220,
              borderRadius: 110,
              backgroundColor: colors.surface,
              opacity: 0.35,
              right: -60,
              top: -70,
            }}
          />
          <View
            style={{
              position: 'absolute',
              width: 140,
              height: 140,
              borderRadius: 70,
              backgroundColor: colors.accent,
              opacity: 0.12,
              left: -30,
              bottom: -50,
            }}
          />
          <Icon name={CATEGORY_ICONS[service.category]} size={64} color={colors.primary} />
        </View>

        <View style={{ gap: spacing.sm }}>
          {service.popular ? (
            <View style={{ alignSelf: 'flex-start' }}>
              <Badge label="POPULAR" tone="warning" />
            </View>
          ) : null}
          <AppText variant="display" accessibilityRole="header">
            {service.name}
          </AppText>
          <View style={{ flexDirection: 'row', gap: spacing.lg }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <Icon name="time-outline" size={16} color={colors.textMuted} />
              <AppText variant="caption">{formatDuration(service.durationMin)}</AppText>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <Icon name="pricetag-outline" size={16} color={colors.textMuted} />
              <AppText variant="caption">{formatPrice(service.priceCents)}</AppText>
            </View>
          </View>
          <AppText variant="body" color={colors.textMuted}>
            {service.description}
          </AppText>
        </View>

        <Card style={{ gap: spacing.md }}>
          <AppText variant="label">GOOD TO KNOW</AppText>
          {CATEGORY_NOTES[service.category].map((note) => (
            <View key={note} style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' }}>
              <Icon name="checkmark-circle" size={18} color={colors.success} />
              <AppText variant="body" style={{ flex: 1 }}>
                {note}
              </AppText>
            </View>
          ))}
        </Card>

        <SectionHeader title="Who does it" />
        <View style={{ gap: spacing.sm }}>
          {team.map((m) => (
            <Card
              key={m.id}
              style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md }}
            >
              <Avatar name={m.name} color={m.avatarColor} size={40} />
              <View style={{ flex: 1 }}>
                <AppText variant="bodyStrong">{m.name}</AppText>
                <AppText variant="caption">{m.role}</AppText>
              </View>
              <View
                style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                accessibilityLabel={`Rated ${m.rating} out of 5`}
              >
                <Icon name="star" size={14} color={colors.accent} />
                <AppText variant="bodyStrong">{m.rating.toFixed(1)}</AppText>
              </View>
            </Card>
          ))}
        </View>

        <AppText variant="caption">
          Free cancellation up to {BUSINESS.cancellationHours} hours before. Pay at the salon after your visit.
        </AppText>
      </FadeIn>
    </Screen>
  );
}
