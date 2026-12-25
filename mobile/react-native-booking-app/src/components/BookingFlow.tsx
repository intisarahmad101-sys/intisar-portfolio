import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Service, StaffMember } from '../api/types';
import { BUSINESS } from '../data/seed';
import {
  dateKey,
  formatDateLong,
  formatDayShort,
  formatDuration,
  formatPrice,
  formatTime,
  isSameDay,
} from '../lib/dates';
import { assignStaff, bookableDays, generateSlots, groupSlots, Slot, SlotBooking } from '../lib/slots';
import { useTheme } from '../theme/ThemeProvider';
import { Banner, EmptyState } from './layout';
import { AppText, Avatar, Button, Card, Chip, Divider, FadeIn, Icon, TextField } from './primitives';

export interface BookingSelection {
  staffId: string;
  startsAt: string;
  notes?: string;
}

export interface BookingFlowProps {
  service: Service;
  staff: StaffMember[];
  /** Every booking that blocks time: other customers' busy times plus the user's own. */
  bookings: SlotBooking[];
  now: Date;
  onConfirm: (selection: BookingSelection) => Promise<void>;
  /** When rescheduling: the booking being moved and its current values. */
  reschedule?: { bookingId: string; staffId: string; startsAt: string };
  daysAhead?: number;
}

const ANY = 'any';

export function BookingFlow({
  service,
  staff,
  bookings,
  now,
  onConfirm,
  reschedule,
  daysAhead = 14,
}: BookingFlowProps) {
  const { colors, spacing, radius } = useTheme();
  const team = useMemo(() => staff.filter((m) => service.staffIds.includes(m.id)), [staff, service]);
  const [staffChoice, setStaffChoice] = useState<string>(reschedule?.staffId ?? (team.length === 1 ? team[0].id : ANY));
  const chosenStaff = staffChoice === ANY ? team : team.filter((m) => m.id === staffChoice);

  const days = useMemo(() => bookableDays(chosenStaff, now, daysAhead), [chosenStaff, now, daysAhead]);

  const slotsFor = (day: Date) =>
    generateSlots({
      date: day,
      staff: chosenStaff,
      durationMin: service.durationMin,
      bookings,
      now,
      stepMin: BUSINESS.slotStepMin,
      bufferMin: BUSINESS.bufferMin,
      ignoreBookingId: reschedule?.bookingId,
    });

  const firstOpenDay = days.find((d) => slotsFor(d).some((s) => s.available)) ?? days[0];
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const day = days.find((d) => dateKey(d) === pickedDay) ?? firstOpenDay;
  const slots = day ? slotsFor(day) : [];
  const [slotKey, setSlotKey] = useState<number | null>(null);
  const selectedSlot: Slot | undefined = slots.find((s) => s.start.getTime() === slotKey && s.available);
  const [step, setStep] = useState<'choose' | 'review'>('choose');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const assignedStaffId = selectedSlot ? assignStaff(selectedSlot, staffChoice === ANY ? null : staffChoice) : null;
  const assigned = team.find((m) => m.id === assignedStaffId);
  const availableCount = slots.filter((s) => s.available).length;

  const nextOpenDay = day ? days.find((d) => d > day && slotsFor(d).some((s) => s.available)) : undefined;

  async function confirm() {
    if (!selectedSlot || !assignedStaffId) return;
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm({
        staffId: assignedStaffId,
        startsAt: selectedSlot.start.toISOString(),
        notes: notes.trim() || undefined,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Please try again.');
      setSlotKey(null);
      setStep('choose');
    } finally {
      setSubmitting(false);
    }
  }

  const footer =
    step === 'choose' ? (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <AppText variant="caption" numberOfLines={1}>
            {selectedSlot && day ? `${formatDateLong(day)}` : 'Pick a time to continue'}
          </AppText>
          <AppText variant="bodyStrong" numberOfLines={1}>
            {selectedSlot
              ? `${formatTime(selectedSlot.start)} · ${assigned?.name ?? ''}`
              : formatPrice(service.priceCents)}
          </AppText>
        </View>
        <Button
          label="Review"
          icon="arrow-forward"
          disabled={!selectedSlot}
          onPress={() => setStep('review')}
          accessibilityHint="Shows a summary before you confirm"
          testID="review-button"
        />
      </View>
    ) : (
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <Button label="Back" variant="secondary" onPress={() => setStep('choose')} disabled={submitting} />
        <Button
          label={reschedule ? 'Confirm new time' : 'Confirm booking'}
          onPress={confirm}
          loading={submitting}
          style={{ flex: 1 }}
          testID="confirm-button"
        />
      </View>
    );

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.xl, paddingBottom: spacing.xxl }}>
        <StepIndicator step={step === 'choose' ? 1 : 2} />
        {error ? <Banner icon="alert-circle-outline" tone="danger" text={error} /> : null}

        {step === 'choose' ? (
          <>
            <View style={{ gap: spacing.md }}>
              <AppText variant="heading" accessibilityRole="header">
                Who would you like?
              </AppText>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginHorizontal: -spacing.lg }}
                contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.lg }}
              >
                {team.length > 1 ? (
                  <StaffOption
                    label="Anyone"
                    sub="First free"
                    selected={staffChoice === ANY}
                    onPress={() => {
                      setStaffChoice(ANY);
                      setSlotKey(null);
                    }}
                  />
                ) : null}
                {team.map((m) => (
                  <StaffOption
                    key={m.id}
                    member={m}
                    label={m.name.split(' ')[0]}
                    sub={m.role}
                    selected={staffChoice === m.id}
                    onPress={() => {
                      setStaffChoice(m.id);
                      setSlotKey(null);
                    }}
                  />
                ))}
              </ScrollView>
            </View>

            <View style={{ gap: spacing.md }}>
              <AppText variant="heading" accessibilityRole="header">
                Pick a day
              </AppText>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginHorizontal: -spacing.lg }}
                contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.lg }}
              >
                {days.map((d) => {
                  const selected = !!day && isSameDay(d, day);
                  const label = `${formatDateLong(d)}${isSameDay(d, now) ? ', today' : ''}`;
                  return (
                    <Pressable
                      key={dateKey(d)}
                      accessibilityRole="button"
                      accessibilityLabel={label}
                      accessibilityState={{ selected }}
                      testID={`day-${dateKey(d)}`}
                      onPress={() => {
                        setPickedDay(dateKey(d));
                        setSlotKey(null);
                      }}
                      style={({ pressed }) => ({
                        width: 58,
                        paddingVertical: spacing.md,
                        borderRadius: radius.md,
                        alignItems: 'center',
                        gap: 2,
                        borderWidth: 1,
                        borderColor: selected ? colors.primary : colors.border,
                        backgroundColor: selected ? colors.primary : colors.surface,
                        opacity: pressed ? 0.8 : 1,
                      })}
                    >
                      <AppText variant="label" color={selected ? colors.textOnPrimary : colors.textMuted}>
                        {isSameDay(d, now) ? 'TODAY' : formatDayShort(d).toUpperCase()}
                      </AppText>
                      <AppText variant="title" color={selected ? colors.textOnPrimary : colors.text}>
                        {d.getDate()}
                      </AppText>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            <View style={{ gap: spacing.md }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <AppText variant="heading" accessibilityRole="header">
                  Choose a time
                </AppText>
                {day ? (
                  <AppText variant="caption">
                    {availableCount} {availableCount === 1 ? 'slot' : 'slots'} free
                  </AppText>
                ) : null}
              </View>
              {availableCount === 0 ? (
                <Card>
                  <EmptyState
                    icon="calendar-clear-outline"
                    title={days.length === 0 ? 'No working days ahead' : 'Fully booked'}
                    message={
                      days.length === 0
                        ? 'This team member has no shifts in the next two weeks.'
                        : 'There are no free times on this day for this service.'
                    }
                    actionLabel={
                      nextOpenDay ? `Next free day: ${formatDayShort(nextOpenDay)} ${nextOpenDay.getDate()}` : undefined
                    }
                    onAction={nextOpenDay ? () => setPickedDay(dateKey(nextOpenDay)) : undefined}
                    testID="no-slots"
                  />
                </Card>
              ) : (
                groupSlots(slots).map((group) => (
                  <FadeIn key={`${pickedDay}-${staffChoice}-${group.title}`} style={{ gap: spacing.sm }}>
                    <AppText variant="label">{group.title.toUpperCase()}</AppText>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                      {group.slots.map((s) => (
                        <View key={s.start.getTime()} style={{ width: '31.5%' }}>
                          <Chip
                            label={s.label}
                            selected={slotKey === s.start.getTime()}
                            disabled={!s.available}
                            onPress={() => setSlotKey(s.start.getTime())}
                            accessibilityLabel={`${s.label}${s.available ? '' : ', unavailable'}`}
                            testID={`slot-${s.label}`}
                          />
                        </View>
                      ))}
                    </View>
                  </FadeIn>
                ))
              )}
            </View>
          </>
        ) : (
          <FadeIn style={{ gap: spacing.lg }}>
            <AppText variant="title" accessibilityRole="header">
              {reschedule ? 'Confirm your new time' : 'Review your booking'}
            </AppText>
            <Card style={{ gap: spacing.md }}>
              <SummaryRow icon="sparkles-outline" label="Service" value={service.name} />
              <Divider />
              <SummaryRow
                icon="calendar-outline"
                label="When"
                value={selectedSlot && day ? `${formatDateLong(day)} at ${formatTime(selectedSlot.start)}` : ''}
              />
              <Divider />
              <SummaryRow
                icon="person-outline"
                label="With"
                value={assigned ? `${assigned.name}, ${assigned.role}` : ''}
              />
              <Divider />
              <SummaryRow icon="time-outline" label="Duration" value={formatDuration(service.durationMin)} />
              <Divider />
              <SummaryRow
                icon="card-outline"
                label="Price"
                value={`${formatPrice(service.priceCents)}, pay at the salon`}
              />
            </Card>
            {!reschedule ? (
              <View style={{ gap: spacing.sm }}>
                <AppText variant="label">NOTES FOR THE TEAM (OPTIONAL)</AppText>
                <TextField
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="Allergies, preferences or anything we should know"
                  multiline
                  maxLength={300}
                  accessibilityLabel="Notes for the team"
                />
              </View>
            ) : null}
            <Banner
              icon="information-circle-outline"
              tone="success"
              text={`Free cancellation or changes up to ${BUSINESS.cancellationHours} hours before.`}
            />
          </FadeIn>
        )}
      </ScrollView>
      <View
        style={{
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.md,
          paddingBottom: spacing.md,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          backgroundColor: colors.surface,
        }}
      >
        {footer}
      </View>
    </SafeAreaView>
  );
}

function StepIndicator({ step }: { step: 1 | 2 }) {
  const { colors, spacing, radius } = useTheme();
  const labels = ['Time & team', 'Review'];
  return (
    <View
      style={{ flexDirection: 'row', gap: spacing.sm }}
      accessibilityRole="progressbar"
      accessibilityLabel={`Step ${step} of 2: ${labels[step - 1]}`}
    >
      {labels.map((l, i) => (
        <View key={l} style={{ flex: 1, gap: spacing.xs }}>
          <View
            style={{ height: 4, borderRadius: radius.pill, backgroundColor: i < step ? colors.primary : colors.border }}
          />
          <AppText variant="label" color={i < step ? colors.primary : colors.textMuted}>
            {`${i + 1}. ${l.toUpperCase()}`}
          </AppText>
        </View>
      ))}
    </View>
  );
}

function StaffOption({
  member,
  label,
  sub,
  selected,
  onPress,
}: {
  member?: StaffMember;
  label: string;
  sub: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors, spacing, radius } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={member ? `${member.name}, ${member.role}, rated ${member.rating}` : label}
      accessibilityState={{ selected }}
      onPress={onPress}
      testID={`staff-${member?.id ?? ANY}`}
      style={({ pressed }) => ({
        width: 104,
        padding: spacing.md,
        alignItems: 'center',
        gap: spacing.xs,
        borderRadius: radius.lg,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primarySoft : colors.surface,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      {member ? (
        <Avatar name={member.name} color={member.avatarColor} />
      ) : (
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: colors.surfaceMuted,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="people-outline" size={22} color={colors.primary} />
        </View>
      )}
      <AppText variant="bodyStrong" numberOfLines={1}>
        {label}
      </AppText>
      <AppText variant="caption" numberOfLines={1} style={{ fontSize: 11 }}>
        {member ? `★ ${member.rating.toFixed(1)}` : sub}
      </AppText>
    </Pressable>
  );
}

function SummaryRow({
  icon,
  label,
  value,
}: {
  icon: React.ComponentProps<typeof Icon>['name'];
  label: string;
  value: string;
}) {
  const { colors, spacing } = useTheme();
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
      accessible
      accessibilityLabel={`${label}: ${value}`}
    >
      <Icon name={icon} size={20} color={colors.primary} />
      <View style={{ flex: 1 }}>
        <AppText variant="caption">{label}</AppText>
        <AppText variant="bodyStrong">{value}</AppText>
      </View>
    </View>
  );
}
