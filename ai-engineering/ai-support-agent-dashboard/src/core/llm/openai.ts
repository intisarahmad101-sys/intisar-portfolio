import { type LLMProvider, type LLMRequest, type LLMResponse, ProviderError, parseArguments } from './provider.js';

type FetchLike = typeof fetch;

export interface OpenAICompatibleOptions {
  apiKey: string;
  model: string;
  /** Any OpenAI-compatible endpoint: OpenAI, Azure OpenAI, Groq, Together, OpenRouter, Ollama, vLLM. */
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
}

/** Chat Completions API with function tools. */
export class OpenAICompatibleProvider implements LLMProvider {
  readonly name = 'openai-compatible';
  private readonly baseUrl: string;

  constructor(private readonly opts: OpenAICompatibleOptions) {
    this.baseUrl = (opts.baseUrl ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
  }

  toPayload(req: LLMRequest) {
    const messages: Record<string, unknown>[] = [{ role: 'system', content: req.system }];
    for (const m of req.messages) {
      if (m.role === 'user') messages.push({ role: 'user', content: m.content });
      else if (m.role === 'assistant') {
        messages.push({
          role: 'assistant',
          content: m.content || null,
          ...(m.toolCalls?.length
            ? {
                tool_calls: m.toolCalls.map((c) => ({
                  id: c.id,
                  type: 'function',
                  function: { name: c.name, arguments: JSON.stringify(c.arguments) },
                })),
              }
            : {}),
        });
      } else messages.push({ role: 'tool', tool_call_id: m.toolCallId, content: m.content });
    }
    return {
      model: this.opts.model,
      temperature: 0,
      messages,
      tools: req.tools.map((t) => ({ type: 'function', function: t })),
      tool_choice: 'auto',
    };
  }

  async complete(req: LLMRequest): Promise<LLMResponse> {
    const doFetch = this.opts.fetchImpl ?? fetch;
    const res = await doFetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${this.opts.apiKey}` },
      body: JSON.stringify(this.toPayload(req)),
      signal: AbortSignal.timeout(this.opts.timeoutMs ?? 30_000),
    });
    if (!res.ok) throw new ProviderError(`LLM request failed with HTTP ${res.status}`, res.status);
    const data = (await res.json()) as {
      choices?: { message?: { content?: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const msg = data.choices?.[0]?.message;
    if (!msg) throw new ProviderError('LLM response had no message');
    return {
      content: msg.content ?? '',
      toolCalls: (msg.tool_calls ?? []).map((c) => ({ id: c.id, name: c.function.name, arguments: parseArguments(c.function.arguments) })),
      usage: data.usage ? { inputTokens: data.usage.prompt_tokens ?? 0, outputTokens: data.usage.completion_tokens ?? 0 } : undefined,
    };
  }
}
