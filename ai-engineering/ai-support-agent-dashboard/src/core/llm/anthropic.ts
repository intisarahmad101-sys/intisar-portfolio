import { type LLMProvider, type LLMRequest, type LLMResponse, ProviderError, parseArguments } from './provider.js';

export interface AnthropicOptions {
  apiKey: string;
  model: string;
  baseUrl?: string;
  maxTokens?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/** Messages API with tool use. Consecutive tool results are grouped into one user turn as the API requires. */
export class AnthropicProvider implements LLMProvider {
  readonly name = 'anthropic';

  constructor(private readonly opts: AnthropicOptions) {}

  toPayload(req: LLMRequest) {
    type Block = Record<string, unknown>;
    const messages: { role: 'user' | 'assistant'; content: Block[] }[] = [];
    const push = (role: 'user' | 'assistant', block: Block) => {
      const last = messages[messages.length - 1];
      if (last && last.role === role) last.content.push(block);
      else messages.push({ role, content: [block] });
    };
    for (const m of req.messages) {
      if (m.role === 'user') push('user', { type: 'text', text: m.content });
      else if (m.role === 'assistant') {
        if (m.content) push('assistant', { type: 'text', text: m.content });
        for (const c of m.toolCalls ?? []) push('assistant', { type: 'tool_use', id: c.id, name: c.name, input: c.arguments });
      } else push('user', { type: 'tool_result', tool_use_id: m.toolCallId, content: m.content });
    }
    return {
      model: this.opts.model,
      max_tokens: this.opts.maxTokens ?? 800,
      temperature: 0,
      system: req.system,
      messages,
      tools: req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })),
    };
  }

  async complete(req: LLMRequest): Promise<LLMResponse> {
    const doFetch = this.opts.fetchImpl ?? fetch;
    const base = (this.opts.baseUrl ?? 'https://api.anthropic.com').replace(/\/+$/, '');
    const res = await doFetch(`${base}/v1/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': this.opts.apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(this.toPayload(req)),
      signal: AbortSignal.timeout(this.opts.timeoutMs ?? 30_000),
    });
    if (!res.ok) throw new ProviderError(`LLM request failed with HTTP ${res.status}`, res.status);
    const data = (await res.json()) as {
      content?: ({ type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: unknown })[];
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    if (!Array.isArray(data.content)) throw new ProviderError('LLM response had no content');
    let text = '';
    const toolCalls = [];
    for (const block of data.content) {
      if (block.type === 'text') text += block.text;
      else if (block.type === 'tool_use') toolCalls.push({ id: block.id, name: block.name, arguments: parseArguments(block.input) });
    }
    return {
      content: text,
      toolCalls,
      usage: data.usage ? { inputTokens: data.usage.input_tokens ?? 0, outputTokens: data.usage.output_tokens ?? 0 } : undefined,
    };
  }
}
