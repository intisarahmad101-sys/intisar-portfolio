import { Platform } from 'react-native';
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { Icon, IconName } from '../../components/primitives';
import { useAppState } from '../../state/AppState';
import { useTheme } from '../../theme/ThemeProvider';

const TABS: { name: string; title: string; icon: IconName; iconActive: IconName }[] = [
  { name: 'index', title: 'Home', icon: 'home-outline', iconActive: 'home' },
  { name: 'bookings', title: 'Bookings', icon: 'calendar-outline', iconActive: 'calendar' },
  { name: 'assistant', title: 'Ask', icon: 'chatbubble-ellipses-outline', iconActive: 'chatbubble-ellipses' },
  { name: 'profile', title: 'Profile', icon: 'person-circle-outline', iconActive: 'person-circle' },
];

export default function TabsLayout() {
  const { colors, typography } = useTheme();
  const { hydrated, session } = useAppState();
  if (hydrated && !session) return <Redirect href="/login" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: [
          { backgroundColor: colors.surface, borderTopColor: colors.border },
          Platform.OS === 'web' ? { height: 70, paddingTop: 6, paddingBottom: 10 } : null,
        ],
        tabBarLabelStyle: { fontFamily: typography.label.fontFamily, fontSize: 11, lineHeight: 14, fontWeight: '600' },
      }}
    >
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarAccessibilityLabel: `${t.title} tab`,
            tabBarIcon: ({ color, focused }) => (
              <Icon name={focused ? t.iconActive : t.icon} size={22} color={String(color)} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
