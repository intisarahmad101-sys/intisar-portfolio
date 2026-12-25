import { useEffect, useState } from 'react';
import { Animated, Linking, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Banner, EmptyState, Screen } from '../../components/layout';
import { AppText, Avatar, Badge, Button, Card, Divider, FadeIn, Icon } from '../../components/primitives';
import { BUSINESS } from '../../data/seed';
import { formatDateLong, formatDuration, formatPrice, formatTime } from '../../lib/dates';
import { canModifyBooking } from '../../lib/slots';
import { displayStatus } from '../../state/bookingsReducer';
import { useAppState, useCatalog } from '../../state/AppState';
import { useTheme } from '../../theme/ThemeProvider';

function SuccessMark() {
  const { colors } = useTheme();
  const [scale] = useState(() => new Animated.Value(0.6));
  useEffect(() => {
    Animated.spring(scale, { toValue: 1, friction: 5, tension: 120, useNativeDriver: true }).start();
  }, [scale]);
  return (
    <Animated.View
      style={{
        width: 76,
        height: 76,
        borderRadius: 38,
        backgroundColor: colors.successSoft,
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ scale }],
      }}
    >
      <Icon name="checkmark" size={40} color={colors.success} />
    </Animated.View>
  );
}

export default function BookingDetail() {
  const { id, status: justNow } = useLocalSearchParams<{ id: string; status?: string }>();
  const { colors, spacing } = useTheme();
  const { bookings, cancel, settings, now } = useAppState();
  const catalog = useCatalog();
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const booking = bookings.find((b) => b.id === id);

  if (!booking) {
    return (
      <Screen edges={[]}>
        <EmptyState
          icon="calendar-clear-outline"
          title="Booking not found"
          message="It may have been removed. Your current bookings are in the Bookings tab."
          actionLabel="Open bookings"
          onAction={() => router.replace('/(tabs)/bookings')}
        />
      </Screen>
    );
  }

  const current = now();
  const service = catalog.service(booking.serviceId);
  const member = catalog.member(booking.staffId);
  const start = new Date(booking.startsAt);
  const status = displayStatus(booking, current);
  const editable = status === 'confirmed' && canModifyBooking(booking.startsAt, current, BUSINESS.cancellationHours);
  const isNew = justNow === 'new' && status === 'confirmed';

  async function doCancel() {
    setBusy(true);
    setError(null);
    try {
      await cancel(booking!.id);
      setConfirmingCancel(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not cancel. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen edges={['bottom']} testID="booking-detail">
      {isNew ? (
        <FadeIn style={{ alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md }}>
          <SuccessMark />
          <AppText variant="title" accessibilityRole="header" accessibilityLiveRegion="polite">
            You&apos;re booked!
          </AppText>
          <AppText variant="body" color={colors.textMuted} style={{ textAlign: 'center' }}>
            We&apos;ve saved it to your bookings. See you soon.
          </AppText>
        </FadeIn>
      ) : null}

      {error ? <Banner icon="alert-circle-outline" tone="danger" text={error} /> : null}
      {status === 'cancelled' ? (
        <Banner icon="close-circle-outline" tone="danger" text="This booking was cancelled." />
      ) : null}

      <Card style={{ gap: spacing.lg }}>
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: spacing.md }}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="title">{service?.name ?? 'Appointment'}</AppText>
            <AppText variant="caption">
              {formatDuration(booking.durationMin)} · {formatPrice(booking.priceCents)}
            </AppText>
          </View>
          <Badge
            label={status.toUpperCase()}
            tone={status === 'confirmed' ? 'success' : status === 'cancelled' ? 'danger' : 'neutral'}
          />
        </View>
        <Divider />
        <View
          style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}
          accessible
          accessibilityLabel={`${formatDateLong(start)} at ${formatTime(start)}`}
        >
          <Icon name="calendar-outline" size={20} color={colors.primary} />
          <View>
            <AppText variant="bodyStrong">{formatDateLong(start)}</AppText>
            <AppText variant="caption">
              {formatTime(start)} to {formatTime(new Date(start.getTime() + booking.durationMin * 60_000))}
            </AppText>
          </View>
        </View>
        {member ? (
          <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
            <Avatar name={member.name} color={member.avatarColor} size={36} />
            <View>
              <AppText variant="bodyStrong">{member.name}</AppText>
              <AppText variant="caption">{member.role}</AppText>
            </View>
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
          <Icon name="location-outline" size={20} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">{BUSINESS.name}</AppText>
            <AppText variant="caption">{BUSINESS.address}</AppText>
          </View>
        </View>
        {booking.notes ? (
          <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' }}>
            <Icon name="document-text-outline" size={20} color={colors.primary} />
            <AppText variant="body" style={{ flex: 1 }}>
              {booking.notes}
            </AppText>
          </View>
        ) : null}
      </Card>

      {isNew && !settings.notificationsPrompted ? (
        <Card
          style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
          onPress={() => router.push('/notifications')}
          accessibilityLabel="Turn on appointment reminders"
        >
          <Icon name="notifications-outline" size={22} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong">Get a reminder the day before</AppText>
            <AppText variant="caption">Turn on notifications in one tap.</AppText>
          </View>
          <Icon name="chevron-forward" size={18} color={colors.textMuted} />
        </Card>
      ) : null}

      {status === 'confirmed' ? (
        editable ? (
          confirmingCancel ? (
            <Card style={{ gap: spacing.md, borderColor: colors.danger }}>
              <AppText variant="bodyStrong">Cancel this booking?</AppText>
              <AppText variant="caption">The time will be released for other customers.</AppText>
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <Button
                  label="Keep it"
                  variant="secondary"
                  onPress={() => setConfirmingCancel(false)}
                  style={{ flex: 1 }}
                  disabled={busy}
                />
                <Button
                  label="Yes, cancel"
                  variant="danger"
                  onPress={doCancel}
                  loading={busy}
                  style={{ flex: 1 }}
                  testID="confirm-cancel"
                />
              </View>
            </Card>
          ) : (
            <View style={{ gap: spacing.sm }}>
              <Button
                label="Reschedule"
                icon="swap-horizontal"
                variant="secondary"
                onPress={() => router.push(`/book/${booking.serviceId}?reschedule=${booking.id}`)}
                testID="reschedule"
              />
              <Button
                label="Cancel booking"
                variant="danger"
                onPress={() => setConfirmingCancel(true)}
                testID="cancel-booking"
              />
            </View>
          )
        ) : (
          <View style={{ gap: spacing.sm }}>
            <Banner
              icon="time-outline"
              text={`Less than ${BUSINESS.cancellationHours} hours to go. Call us to make changes.`}
            />
            <Button
              label={`Call ${BUSINESS.phone}`}
              icon="call-outline"
              variant="secondary"
              onPress={() => Linking.openURL(`tel:${BUSINESS.phone.replace(/[^\d]/g, '')}`)}
            />
          </View>
        )
      ) : (
        <Button label="Book again" icon="refresh" onPress={() => router.push(`/book/${booking.serviceId}`)} />
      )}

      {isNew ? <Button label="Back to home" variant="ghost" onPress={() => router.replace('/(tabs)')} /> : null}
    </Screen>
  );
}
