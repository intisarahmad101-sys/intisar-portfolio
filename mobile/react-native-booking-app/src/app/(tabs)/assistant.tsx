import { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AssistantAction, ChatMessage, createAssistant } from '../../assistant';
import { Chat, WELCOME } from '../../components/Chat';
import { ErrorState, LoadingList } from '../../components/layout';
import { AppText, Icon } from '../../components/primitives';
import { BUSINESS } from '../../data/seed';
import { useAppState } from '../../state/AppState';
import { readJSON, StorageKeys, writeJSON } from '../../storage/storage';
import { useTheme } from '../../theme/ThemeProvider';

const provider = createAssistant();

export default function AssistantScreen() {
  const { colors, spacing } = useTheme();
  const { services, staff, bookings, session, now, catalogState, refresh } = useAppState();
  const [history, setHistory] = useState<ChatMessage[] | null>(null);
  const [resetKey, setResetKey] = useState(0);

  useEffect(() => {
    readJSON<ChatMessage[]>(StorageKeys.chat, []).then((saved) => setHistory(saved.length ? saved : [WELCOME]));
  }, []);

  const context = useMemo(
    () => ({ services, staff, bookings, now: now(), customerName: session?.user.name }),
    [services, staff, bookings, now, session],
  );

  const save = useCallback((messages: ChatMessage[]) => {
    void writeJSON(StorageKeys.chat, messages.slice(-50));
  }, []);

  const onAction = useCallback((action: AssistantAction) => {
    if (action.type === 'book') router.push(`/book/${action.serviceId}`);
    else if (action.type === 'open-bookings') router.navigate('/(tabs)/bookings');
    else void Linking.openURL(`tel:${BUSINESS.phone.replace(/[^\d]/g, '')}`);
  }, []);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          paddingHorizontal: spacing.lg,
          paddingVertical: spacing.md,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        }}
      >
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
            backgroundColor: colors.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="chatbubble-ellipses" size={20} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="heading" accessibilityRole="header">
            Ask Nuvela
          </AppText>
          <AppText variant="caption">Instant answers, works offline</AppText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Start a new conversation"
          hitSlop={10}
          onPress={() => {
            setHistory([WELCOME]);
            setResetKey((k) => k + 1);
            void writeJSON(StorageKeys.chat, []);
          }}
        >
          <Icon name="refresh-outline" size={22} color={colors.textMuted} />
        </Pressable>
      </View>
      {catalogState === 'error' ? (
        <ErrorState
          message="The assistant needs the salon's details. Check your connection and try again."
          onRetry={refresh}
        />
      ) : catalogState === 'loading' || !history ? (
        <View style={{ padding: spacing.lg }}>
          <LoadingList rows={2} label="Loading assistant" />
        </View>
      ) : (
        <Chat
          key={resetKey}
          provider={provider}
          context={context}
          initialMessages={history}
          onMessagesChange={save}
          onAction={onAction}
        />
      )}
    </SafeAreaView>
  );
}
