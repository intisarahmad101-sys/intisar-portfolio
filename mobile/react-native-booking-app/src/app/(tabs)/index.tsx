import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { CATEGORY_ICONS, ServiceCard } from '../../components/cards';
import { Banner, EmptyState, ErrorState, LoadingList, Screen, SectionHeader } from '../../components/layout';
import { AppText, Avatar, Card, Chip, FadeIn, Icon, TextField } from '../../components/primitives';
import { Service } from '../../api/types';
import { BUSINESS, CATEGORY_LABELS } from '../../data/seed';
import { formatTime, relativeDayLabel } from '../../lib/dates';
import { splitBookings } from '../../state/bookingsReducer';
import { useAppState, useCatalog } from '../../state/AppState';
import { useTheme } from '../../theme/ThemeProvider';

type Filter = 'all' | Service['category'];

function greeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function Home() {
  const { colors, spacing, radius } = useTheme();
  const { session, services, catalogState, offline, bookings, refresh, now } = useAppState();
  const catalog = useCatalog();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const current = now();
  const next = splitBookings(bookings, current).upcoming[0];

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return services.filter(
      (s) =>
        (filter === 'all' || s.category === filter) && (!q || `${s.name} ${s.description}`.toLowerCase().includes(q)),
    );
  }, [services, filter, query]);

  async function onRefresh() {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }

  const firstName = session?.user.name.split(' ')[0];

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh} testID="home-screen">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <AppText variant="caption">
            {greeting(current.getHours())}
            {firstName ? ',' : ''}
          </AppText>
          <AppText variant="title" accessibilityRole="header">
            {firstName ?? 'Welcome'}
          </AppText>
        </View>
        {session ? <Avatar name={session.user.name} color={colors.accent} size={40} /> : null}
      </View>

      {offline ? (
        <Banner icon="cloud-offline-outline" text="You're offline. Showing saved services and times." />
      ) : null}

      {next ? (
        <FadeIn>
          <Card
            onPress={() => router.push(`/booking/${next.id}`)}
            accessibilityLabel={`Next appointment: ${catalog.service(next.serviceId)?.name}, ${relativeDayLabel(new Date(next.startsAt), current)} at ${formatTime(new Date(next.startsAt))}`}
            style={{ backgroundColor: colors.primary, borderColor: colors.primary, gap: spacing.md }}
            testID="next-appointment"
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Icon name="calendar" size={16} color={colors.textOnPrimary} />
              <AppText variant="label" color={colors.textOnPrimary}>
                NEXT APPOINTMENT
              </AppText>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <AppText variant="title" color={colors.textOnPrimary}>
                  {catalog.service(next.serviceId)?.name ?? 'Appointment'}
                </AppText>
                <AppText variant="body" color={colors.textOnPrimary} style={{ opacity: 0.9 }}>
                  {relativeDayLabel(new Date(next.startsAt), current)} · {formatTime(new Date(next.startsAt))} ·{' '}
                  {catalog.member(next.staffId)?.name.split(' ')[0]}
                </AppText>
              </View>
              <Icon name="chevron-forward" size={22} color={colors.textOnPrimary} />
            </View>
          </Card>
        </FadeIn>
      ) : (
        <FadeIn>
          <Card
            style={{
              backgroundColor: colors.primarySoft,
              borderColor: colors.primarySoft,
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.md,
            }}
          >
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: radius.md,
                backgroundColor: colors.surface,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="sparkles" size={22} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="bodyStrong">Time for a treat?</AppText>
              <AppText variant="caption">
                Free changes up to {BUSINESS.cancellationHours} hours before your visit.
              </AppText>
            </View>
          </Card>
        </FadeIn>
      )}

      <TextField
        value={query}
        onChangeText={setQuery}
        placeholder="Search services"
        accessibilityLabel="Search services"
        left={<Icon name="search" size={18} color={colors.textMuted} />}
        returnKeyType="search"
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.lg }}
        style={{ marginHorizontal: -spacing.lg }}
      >
        <Chip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} />
        {(Object.keys(CATEGORY_LABELS) as Service['category'][]).map((c) => (
          <Chip
            key={c}
            label={CATEGORY_LABELS[c]}
            icon={CATEGORY_ICONS[c]}
            selected={filter === c}
            onPress={() => setFilter(c)}
          />
        ))}
      </ScrollView>

      <SectionHeader title={filter === 'all' ? 'All services' : CATEGORY_LABELS[filter]} />

      {catalogState === 'loading' ? (
        <LoadingList rows={4} label="Loading services" />
      ) : catalogState === 'error' ? (
        <ErrorState message="We couldn't reach the salon. Check your connection and try again." onRetry={refresh} />
      ) : visible.length === 0 ? (
        <EmptyState
          icon="search-outline"
          title="No matching services"
          message="Try a different word or category."
          actionLabel="Clear filters"
          onAction={() => {
            setQuery('');
            setFilter('all');
          }}
        />
      ) : (
        <View style={{ gap: spacing.md }}>
          {visible.map((s, i) => (
            <FadeIn key={s.id} delay={Math.min(i, 6) * 40}>
              <ServiceCard service={s} onPress={() => router.push(`/service/${s.id}`)} />
            </FadeIn>
          ))}
        </View>
      )}
    </Screen>
  );
}
