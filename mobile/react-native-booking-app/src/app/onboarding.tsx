import { useRef, useState } from 'react';
import { FlatList, NativeScrollEvent, NativeSyntheticEvent, Pressable, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, Button, Icon, IconName } from '../components/primitives';
import { BUSINESS } from '../data/seed';
import { useAppState } from '../state/AppState';
import { useTheme } from '../theme/ThemeProvider';

const SLIDES: { icon: IconName; title: string; body: string }[] = [
  {
    icon: 'calendar-outline',
    title: 'Book in under a minute',
    body: 'See real free times for every stylist and therapist, pick one and you are done. No phone tag.',
  },
  {
    icon: 'notifications-outline',
    title: 'Reminders that help',
    body: 'Get a reminder the day before. Move or cancel from the app up to 12 hours ahead.',
  },
  {
    icon: 'chatbubble-ellipses-outline',
    title: 'Questions answered any time',
    body: 'Ask about prices, opening hours or your next visit and get an instant answer, even offline.',
  },
];

export default function Onboarding() {
  const { colors, spacing, radius } = useTheme();
  const { width } = useWindowDimensions();
  const { completeOnboarding } = useAppState();
  const [index, setIndex] = useState(0);
  const [pageHeight, setPageHeight] = useState(0);
  const list = useRef<FlatList>(null);
  const last = index === SLIDES.length - 1;

  async function finish() {
    await completeOnboarding();
    router.replace('/login');
  }

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i !== index) setIndex(i);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <View
        style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing.lg }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <View
            style={{
              width: 32,
              height: 32,
              borderRadius: 10,
              backgroundColor: colors.primary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="leaf" size={18} color={colors.textOnPrimary} />
          </View>
          <AppText variant="heading">{BUSINESS.name.split(' ')[0]}</AppText>
        </View>
        {!last ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Skip introduction" onPress={finish} hitSlop={12}>
            <AppText variant="bodyStrong" color={colors.textMuted}>
              Skip
            </AppText>
          </Pressable>
        ) : null}
      </View>

      <FlatList
        ref={list}
        data={SLIDES}
        keyExtractor={(s) => s.title}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        style={{ flex: 1 }}
        onLayout={(e) => setPageHeight(e.nativeEvent.layout.height)}
        renderItem={({ item, index: i }) => (
          <View
            style={{
              width,
              height: pageHeight || undefined,
              paddingHorizontal: spacing.xl,
              alignItems: 'center',
              justifyContent: 'center',
              gap: spacing.xl,
            }}
            accessible
            accessibilityLabel={`${item.title}. ${item.body}`}
          >
            <View
              style={{
                width: 220,
                height: 220,
                borderRadius: 110,
                backgroundColor: colors.primarySoft,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View
                style={{
                  width: 132,
                  height: 132,
                  borderRadius: radius.xl * 2,
                  backgroundColor: colors.surface,
                  alignItems: 'center',
                  justifyContent: 'center',
                  shadowColor: '#000',
                  shadowOpacity: 0.08,
                  shadowRadius: 18,
                  shadowOffset: { width: 0, height: 8 },
                  elevation: 3,
                }}
              >
                <Icon name={item.icon} size={56} color={i === 1 ? colors.accent : colors.primary} />
              </View>
            </View>
            <View style={{ gap: spacing.md, alignItems: 'center' }}>
              <AppText variant="display" style={{ textAlign: 'center' }} accessibilityRole="header">
                {item.title}
              </AppText>
              <AppText variant="body" color={colors.textMuted} style={{ textAlign: 'center', maxWidth: 320 }}>
                {item.body}
              </AppText>
            </View>
          </View>
        )}
      />

      <View style={{ padding: spacing.xl, gap: spacing.xl }}>
        <View
          style={{ flexDirection: 'row', justifyContent: 'center', gap: spacing.sm }}
          accessibilityLabel={`Page ${index + 1} of ${SLIDES.length}`}
        >
          {SLIDES.map((s, i) => (
            <View
              key={s.title}
              style={{
                height: 8,
                width: i === index ? 24 : 8,
                borderRadius: 4,
                backgroundColor: i === index ? colors.primary : colors.border,
              }}
            />
          ))}
        </View>
        <Button
          label={last ? 'Get started' : 'Next'}
          icon={last ? undefined : 'arrow-forward'}
          onPress={() => {
            if (last) return void finish();
            setIndex(index + 1);
            list.current?.scrollToIndex({ index: index + 1 });
          }}
          testID="onboarding-next"
        />
      </View>
    </SafeAreaView>
  );
}
