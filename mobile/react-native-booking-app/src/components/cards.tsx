import { View } from 'react-native';
import { Booking, Service, StaffMember } from '../api/types';
import { CATEGORY_LABELS } from '../data/seed';
import { formatDuration, formatPrice, formatTime, relativeDayLabel } from '../lib/dates';
import { displayStatus } from '../state/bookingsReducer';
import { useTheme } from '../theme/ThemeProvider';
import { AppText, Avatar, Badge, Card, Icon, IconName } from './primitives';

export const CATEGORY_ICONS: Record<Service['category'], IconName> = {
  hair: 'cut-outline',
  skin: 'sparkles-outline',
  nails: 'color-palette-outline',
  massage: 'leaf-outline',
};

export function ServiceCard({ service, onPress }: { service: Service; onPress: () => void }) {
  const { colors, spacing, radius } = useTheme();
  return (
    <Card
      onPress={onPress}
      accessibilityLabel={`${service.name}, ${formatDuration(service.durationMin)}, ${formatPrice(service.priceCents)}`}
      accessibilityHint="Opens service details"
      testID={`service-${service.id}`}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: radius.md,
            backgroundColor: colors.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={CATEGORY_ICONS[service.category]} size={22} color={colors.primary} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <AppText variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
              {service.name}
            </AppText>
            {service.popular ? <Badge label="POPULAR" tone="warning" /> : null}
          </View>
          <AppText variant="caption">
            {CATEGORY_LABELS[service.category]} · {formatDuration(service.durationMin)}
          </AppText>
        </View>
        <AppText variant="bodyStrong" color={colors.primary}>
          {formatPrice(service.priceCents)}
        </AppText>
      </View>
    </Card>
  );
}

const STATUS_TONE = { confirmed: 'success', cancelled: 'danger', completed: 'neutral' } as const;
const STATUS_LABEL = { confirmed: 'CONFIRMED', cancelled: 'CANCELLED', completed: 'COMPLETED' } as const;

export function BookingCard({
  booking,
  service,
  member,
  now,
  onPress,
}: {
  booking: Booking;
  service?: Service;
  member?: StaffMember;
  now: Date;
  onPress: () => void;
}) {
  const { colors, spacing } = useTheme();
  const start = new Date(booking.startsAt);
  const status = displayStatus(booking, now);
  const when = `${relativeDayLabel(start, now)} · ${formatTime(start)}`;
  return (
    <Card
      onPress={onPress}
      accessibilityLabel={`${service?.name ?? 'Appointment'}, ${when}, with ${member?.name ?? 'our team'}, ${status}`}
      accessibilityHint="Opens booking details"
      testID={`booking-${booking.id}`}
    >
      <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
        {member ? <Avatar name={member.name} color={member.avatarColor} /> : null}
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodyStrong" numberOfLines={1}>
            {service?.name ?? 'Appointment'}
          </AppText>
          <AppText variant="caption">{when}</AppText>
          <AppText variant="caption">with {member?.name ?? 'our team'}</AppText>
        </View>
        <View style={{ alignItems: 'flex-end', gap: spacing.sm }}>
          <Badge label={STATUS_LABEL[status]} tone={STATUS_TONE[status]} />
          <Icon name="chevron-forward" size={18} color={colors.textMuted} />
        </View>
      </View>
    </Card>
  );
}
