import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { AssistantAction, AssistantContext, AssistantProvider, ChatMessage, STARTER_QUESTIONS } from '../assistant';
import { useTheme } from '../theme/ThemeProvider';
import { AppText, Button, Chip, Icon, noWebOutline } from './primitives';

let seq = 0;
const nextId = () => `m-${Date.now().toString(36)}-${seq++}`;

export const WELCOME: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  text: 'Hi! I can answer questions about prices, opening hours, your bookings and our policies. What can I help with?',
};

function TypingDots() {
  const { colors } = useTheme();
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 900, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <View style={{ flexDirection: 'row', gap: 4 }} accessibilityLabel="Assistant is typing">
      {[0, 1, 2].map((i) => (
        <Animated.View
          key={i}
          style={{
            width: 7,
            height: 7,
            borderRadius: 4,
            backgroundColor: colors.textMuted,
            opacity: v.interpolate({ inputRange: [0, (i + 1) / 4, 1], outputRange: [0.3, 1, 0.3] }),
          }}
        />
      ))}
    </View>
  );
}

export function Chat({
  provider,
  context,
  initialMessages = [WELCOME],
  onMessagesChange,
  onAction,
}: {
  provider: AssistantProvider;
  context: AssistantContext;
  initialMessages?: ChatMessage[];
  onMessagesChange?: (messages: ChatMessage[]) => void;
  onAction?: (action: AssistantAction) => void;
}) {
  const { colors, spacing, radius } = useTheme();
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [suggestions, setSuggestions] = useState<string[]>(initialMessages.length <= 1 ? STARTER_QUESTIONS : []);
  const [draft, setDraft] = useState('');
  const [thinking, setThinking] = useState(false);
  const list = useRef<FlatList<ChatMessage>>(null);

  useEffect(() => {
    onMessagesChange?.(messages);
  }, [messages, onMessagesChange]);

  async function send(text: string) {
    const clean = text.trim();
    if (!clean || thinking) return;
    const userMsg: ChatMessage = { id: nextId(), role: 'user', text: clean };
    const history = [...messages, userMsg];
    setMessages(history);
    setDraft('');
    setSuggestions([]);
    setThinking(true);
    try {
      const reply = await provider.reply(history, context);
      setMessages((m) => [...m, { id: nextId(), role: 'assistant', text: reply.text, action: reply.action }]);
      setSuggestions(reply.suggestions ?? []);
    } catch {
      setMessages((m) => [
        ...m,
        { id: nextId(), role: 'assistant', text: "Sorry, I couldn't answer that just now. Please try again." },
      ]);
    } finally {
      setThinking(false);
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1 }}
      keyboardVerticalOffset={80}
    >
      <FlatList
        ref={list}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
        renderItem={({ item }) => {
          const mine = item.role === 'user';
          return (
            <View style={{ alignItems: mine ? 'flex-end' : 'flex-start', gap: spacing.xs }}>
              <View
                accessible
                accessibilityLabel={`${mine ? 'You' : 'Assistant'}: ${item.text}`}
                style={{
                  maxWidth: '86%',
                  paddingVertical: spacing.sm + 2,
                  paddingHorizontal: spacing.md + 2,
                  borderRadius: radius.lg,
                  borderBottomRightRadius: mine ? 4 : radius.lg,
                  borderBottomLeftRadius: mine ? radius.lg : 4,
                  backgroundColor: mine ? colors.primary : colors.surface,
                  borderWidth: mine ? 0 : 1,
                  borderColor: colors.border,
                }}
              >
                <AppText variant="body" color={mine ? colors.textOnPrimary : colors.text}>
                  {item.text}
                </AppText>
              </View>
              {item.action && onAction ? (
                <Button
                  label={item.action.label}
                  compact
                  variant="secondary"
                  icon={
                    item.action.type === 'call'
                      ? 'call-outline'
                      : item.action.type === 'book'
                        ? 'calendar-outline'
                        : 'list-outline'
                  }
                  onPress={() => onAction(item.action!)}
                />
              ) : null}
            </View>
          );
        }}
        ListFooterComponent={
          thinking ? (
            <View
              style={{
                alignSelf: 'flex-start',
                marginTop: spacing.md,
                paddingVertical: spacing.md,
                paddingHorizontal: spacing.lg,
                borderRadius: radius.lg,
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              <TypingDots />
            </View>
          ) : undefined
        }
      />
      {suggestions.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }}
          style={{ flexGrow: 0 }}
        >
          {suggestions.map((s) => (
            <Chip key={s} label={s} onPress={() => send(s)} />
          ))}
        </ScrollView>
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          padding: spacing.md,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          backgroundColor: colors.surface,
        }}
      >
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Ask about prices, hours, bookings…"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel="Message"
          testID="chat-input"
          onSubmitEditing={() => send(draft)}
          returnKeyType="send"
          style={{
            flex: 1,
            minHeight: 44,
            paddingHorizontal: spacing.lg,
            borderRadius: radius.pill,
            backgroundColor: colors.surfaceMuted,
            color: colors.text,
            fontSize: 15,
            ...noWebOutline,
          }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send message"
          accessibilityState={{ disabled: !draft.trim() || thinking }}
          disabled={!draft.trim() || thinking}
          onPress={() => send(draft)}
          testID="chat-send"
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: draft.trim() ? colors.primary : colors.border,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="arrow-up" size={20} color={draft.trim() ? colors.textOnPrimary : colors.textMuted} />
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}
