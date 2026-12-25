import { AssistantProvider, AssistantReply } from './provider';
import { ruleBasedProvider } from './ruleBased';

/**
 * Provider that sends the conversation to your own backend endpoint, which holds
 * the model key and calls the model of your choice. The app never ships a key.
 * Any failure falls back to the offline provider so the chat always answers.
 *
 * Expected endpoint: POST {url}  {messages: [{role, text}], context: {...}} -> {text, suggestions?}
 */
export function createHttpProvider(
  url: string,
  fallback: AssistantProvider = ruleBasedProvider,
  fetchImpl: typeof fetch = fetch,
): AssistantProvider {
  return {
    name: 'remote',
    async reply(history, ctx) {
      try {
        const res = await fetchImpl(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: history.slice(-12).map(({ role, text }) => ({ role, text })),
            context: {
              services: ctx.services.map(({ id, name, priceCents, durationMin }) => ({
                id,
                name,
                priceCents,
                durationMin,
              })),
              customerName: ctx.customerName,
            },
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as AssistantReply;
        if (!data?.text) throw new Error('Empty reply');
        return { text: data.text, suggestions: data.suggestions };
      } catch {
        return fallback.reply(history, ctx);
      }
    },
  };
}

export function createAssistant(): AssistantProvider {
  const url = process.env.EXPO_PUBLIC_ASSISTANT_URL;
  return url ? createHttpProvider(url) : ruleBasedProvider;
}

export * from './provider';
export { STARTER_QUESTIONS, answer, detectIntent } from './ruleBased';
