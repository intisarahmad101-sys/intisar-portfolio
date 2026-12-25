import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { BookingCard } from '../../components/cards';
import { Banner, EmptyState, Screen } from '../../components/layout';
import { AppText, FadeIn } from '../../components/primitives';
import { BUSINESS } from '../../data/seed';
import { splitBookings } from '../../state/bookingsReducer';
import { useAppState, useCatalog } from '../../state/AppState';
import { useTheme } from '../../theme/ThemeProvider';

type Tab = 'upcoming' | 'past';

export default function Bookings() {
  const { colors, spacing, radius } = useTheme();
  const { bookings, refresh, now, offline } = useAppState();
  const catalog = useCatalog();
  const [tab, setTab] = useState<Tab>('upcoming');
  const [refreshing, setRefreshing] = useState(false);
  const current = now();
  const { upcoming, past } = splitBookings(bookings, current);
  const list = tab === 'upcoming' ? upcoming : past;

  async function onRefresh() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh} testID="bookings-screen">
      <AppText variant="title" accessibilityRole="header">
        My bookings
      </AppText>
      {offline ? <Banner icon="cloud-offline-outline" text="Offline: showing bookings saved on this device." /> : null}

      <View
        accessibilityRole="tablist"
        style={{ flexDirection: 'row', backgroundColor: colors.surfaceMuted, borderRadius: radius.md, padding: 4 }}
      >
        {(['upcoming', 'past'] as Tab[]).map((t) => {
          const selected = t === tab;
          const count = t === 'upcoming' ? upcoming.length : past.length;
          return (
            <Pressable
              key={t}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={`${t === 'upcoming' ? 'Upcoming' : 'Past and cancelled'}, ${count}`}
              onPress={() => setTab(t)}
              style={{
                flex: 1,
                minHeight: 40,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: radius.sm,
                backgroundColor: selected ? colors.surface : 'transparent',
              }}
              testID={`tab-${t}`}
            >
              <AppText variant="bodyStrong" color={selected ? colors.text : colors.textMuted} style={{ fontSize: 14 }}>
                {t === 'upcoming' ? 'Upcoming' : 'Past'} {count > 0 ? `(${count})` : ''}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      {list.length === 0 ? (
        tab === 'upcoming' ? (
          <EmptyState
            icon="calendar-outline"
            title="Nothing booked yet"
            message="Pick a service and a time that suits you. It takes under a minute."
            actionLabel="Browse services"
            onAction={() => router.navigate('/(tabs)')}
            testID="empty-upcoming"
          />
        ) : (
          <EmptyState
            icon="time-outline"
            title="No past visits"
            message="Completed and cancelled bookings will show here."
          />
        )
      ) : (
        <View style={{ gap: spacing.md }}>
          {list.map((b, i) => (
            <FadeIn key={b.id} delay={Math.min(i, 6) * 40}>
              <BookingCard
                booking={b}
                service={catalog.service(b.serviceId)}
                member={catalog.member(b.staffId)}
                now={current}
                onPress={() => router.push(`/booking/${b.id}`)}
              />
            </FadeIn>
          ))}
        </View>
      )}
      {tab === 'upcoming' && list.length > 0 ? (
        <AppText variant="caption" style={{ textAlign: 'center', marginTop: spacing.sm }}>
          Free changes and cancellations up to {BUSINESS.cancellationHours} hours before. Pull down to refresh.
        </AppText>
      ) : null}
    </Screen>
  );
}
