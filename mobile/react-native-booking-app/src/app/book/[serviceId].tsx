import { useMemo } from 'react';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { BookingFlow } from '../../components/BookingFlow';
import { EmptyState, LoadingList, Screen } from '../../components/layout';
import { useAppState } from '../../state/AppState';

export default function BookScreen() {
  const { serviceId, reschedule } = useLocalSearchParams<{ serviceId: string; reschedule?: string }>();
  const { services, staff, busy, bookings, catalogState, book, reschedule: move, now } = useAppState();
  const service = services.find((s) => s.id === serviceId);
  const existing = reschedule ? bookings.find((b) => b.id === reschedule) : undefined;
  // Freeze "now" for the life of the screen so the slot list doesn't shift while choosing.
  const openedAt = useMemo(() => now(), [now]);
  const blocking = useMemo(() => [...busy, ...bookings], [busy, bookings]);

  if (!service) {
    return (
      <Screen edges={[]}>
        {catalogState === 'loading' ? (
          <LoadingList rows={3} label="Loading availability" />
        ) : (
          <EmptyState
            icon="help-circle-outline"
            title="Service not found"
            message="Please pick a service again."
            actionLabel="Go back"
            onAction={() => router.back()}
          />
        )}
      </Screen>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: existing ? 'Reschedule' : service.name }} />
      <BookingFlow
        service={service}
        staff={staff}
        bookings={blocking}
        now={openedAt}
        reschedule={
          existing ? { bookingId: existing.id, staffId: existing.staffId, startsAt: existing.startsAt } : undefined
        }
        onConfirm={async (sel) => {
          if (existing) {
            await move(existing.id, { staffId: sel.staffId, startsAt: sel.startsAt });
            router.back();
            return;
          }
          const created = await book({ serviceId: service.id, ...sel });
          router.replace(`/booking/${created.id}?status=new`);
        }}
      />
    </>
  );
}
