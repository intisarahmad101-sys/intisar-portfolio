import { AnthropicProvider } from './anthropic.js';
import { OfflineProvider } from './offline.js';
import { OpenAICompatibleProvider } from './openai.js';
import type { LLMProvider } from './provider.js';

export * from './provider.js';
export { AnthropicProvider, OfflineProvider, OpenAICompatibleProvider };

export interface ProviderEnv {
  LLM_PROVIDER?: string;
  LLM_MODEL?: string;
  LLM_BASE_URL?: string;
  LLM_API_KEY?: string;
  LLM_TIMEOUT_MS?: string;
}

/** Pick a provider from environment variables. Defaults to the offline engine so the app runs with no keys. */
export function createProvider(env: ProviderEnv): LLMProvider {
  const kind = (env.LLM_PROVIDER ?? 'offline').toLowerCase();
  const timeoutMs = env.LLM_TIMEOUT_MS ? Number(env.LLM_TIMEOUT_MS) : undefined;
  if (kind === 'offline') return new OfflineProvider();
  if (!['openai', 'ollama', 'anthropic'].includes(kind)) {
    throw new Error(`Unknown LLM_PROVIDER "${env.LLM_PROVIDER}". Use offline, openai, ollama or anthropic.`);
  }
  if (!env.LLM_API_KEY && kind !== 'ollama') throw new Error(`LLM_API_KEY is required when LLM_PROVIDER=${kind}`);
  if (kind === 'openai' || kind === 'ollama') {
    return new OpenAICompatibleProvider({
      apiKey: env.LLM_API_KEY ?? 'ollama',
      model: env.LLM_MODEL ?? (kind === 'ollama' ? 'llama3.1' : 'gpt-4o-mini'),
      baseUrl: env.LLM_BASE_URL ?? (kind === 'ollama' ? 'http://localhost:11434/v1' : undefined),
      timeoutMs,
    });
  }
  if (kind === 'anthropic') {
    if (!env.LLM_MODEL) throw new Error('LLM_MODEL is required when LLM_PROVIDER=anthropic');
    return new AnthropicProvider({ apiKey: env.LLM_API_KEY!, model: env.LLM_MODEL, baseUrl: env.LLM_BASE_URL, timeoutMs });
  }
  throw new Error(`Unsupported LLM_PROVIDER "${env.LLM_PROVIDER}"`);
}
