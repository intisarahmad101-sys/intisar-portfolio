import { describe, expect, it, vi } from 'vitest';
import { AnthropicProvider, createProvider, OfflineProvider, OpenAICompatibleProvider, ProviderError } from '../../src/core/llm';
import type { LLMRequest } from '../../src/core/llm/provider';
import { toolSpecs } from '../../src/core/tools';

const REQ: LLMRequest = {
  system: 'be helpful',
  tools: toolSpecs,
  messages: [
    { role: 'user', content: 'Where is ORD-1001?' },
    { role: 'assistant', content: '', toolCalls: [{ id: 'c1', name: 'lookup_order', arguments: { order_id: 'ORD-1001' } }] },
    { role: 'tool', toolCallId: 'c1', name: 'lookup_order', content: '{"found":true}' },
  ],
};

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('OpenAI-compatible provider', () => {
  it('maps messages and tools to Chat Completions and parses tool calls back', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({
        choices: [{ message: { content: null, tool_calls: [{ id: 't9', function: { name: 'search_faq', arguments: '{"query":"returns"}' } }] } }],
        usage: { prompt_tokens: 120, completion_tokens: 9 },
      }),
    );
    const p = new OpenAICompatibleProvider({ apiKey: 'k', model: 'm', baseUrl: 'http://llm.local/v1/', fetchImpl: fetchImpl as unknown as typeof fetch });
    const out = await p.complete(REQ);
    expect(out).toEqual({ content: '', toolCalls: [{ id: 't9', name: 'search_faq', arguments: { query: 'returns' } }], usage: { inputTokens: 120, outputTokens: 9 } });

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://llm.local/v1/chat/completions');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer k');
    const body = JSON.parse(String(init.body));
    expect(body.messages.map((m: { role: string }) => m.role)).toEqual(['system', 'user', 'assistant', 'tool']);
    expect(body.messages[2].tool_calls[0].function).toEqual({ name: 'lookup_order', arguments: '{"order_id":"ORD-1001"}' });
    expect(body.messages[3]).toEqual({ role: 'tool', tool_call_id: 'c1', content: '{"found":true}' });
    expect(body.tools[0]).toMatchObject({ type: 'function', function: { name: 'lookup_order' } });
  });

  it('survives malformed tool arguments and reports HTTP errors', async () => {
    const bad = vi.fn(async () => jsonResponse({ choices: [{ message: { content: 'ok', tool_calls: [{ id: 'x', function: { name: 'search_faq', arguments: '{oops' } }] } }] }));
    const p = new OpenAICompatibleProvider({ apiKey: 'k', model: 'm', fetchImpl: bad as unknown as typeof fetch });
    expect((await p.complete(REQ)).toolCalls[0].arguments).toEqual({});

    const down = new OpenAICompatibleProvider({ apiKey: 'k', model: 'm', fetchImpl: (async () => jsonResponse({}, 429)) as unknown as typeof fetch });
    await expect(down.complete(REQ)).rejects.toMatchObject({ name: 'ProviderError', status: 429 });
  });
});

describe('Anthropic provider', () => {
  it('uses tool_use / tool_result blocks with strict role alternation', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ content: [{ type: 'text', text: 'Checking. ' }, { type: 'tool_use', id: 'tu1', name: 'lookup_order', input: { order_id: 'ORD-1' } }] }),
    );
    const p = new AnthropicProvider({ apiKey: 'k', model: 'some-model', fetchImpl: fetchImpl as unknown as typeof fetch });
    const out = await p.complete(REQ);
    expect(out.content).toBe('Checking. ');
    expect(out.toolCalls).toEqual([{ id: 'tu1', name: 'lookup_order', arguments: { order_id: 'ORD-1' } }]);

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('k');
    const body = JSON.parse(String(init.body));
    expect(body.system).toBe('be helpful');
    expect(body.messages.map((m: { role: string }) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(body.messages[2].content[0]).toEqual({ type: 'tool_result', tool_use_id: 'c1', content: '{"found":true}' });
    expect(body.tools[0]).toHaveProperty('input_schema');
  });

  it('throws ProviderError on bad responses', async () => {
    const p = new AnthropicProvider({ apiKey: 'k', model: 'm', fetchImpl: (async () => jsonResponse({ nothing: true })) as unknown as typeof fetch });
    await expect(p.complete(REQ)).rejects.toBeInstanceOf(ProviderError);
  });
});

describe('provider factory', () => {
  it('defaults to offline and validates configuration', () => {
    expect(createProvider({})).toBeInstanceOf(OfflineProvider);
    expect(createProvider({ LLM_PROVIDER: 'openai', LLM_API_KEY: 'k' })).toBeInstanceOf(OpenAICompatibleProvider);
    expect(createProvider({ LLM_PROVIDER: 'ollama' })).toBeInstanceOf(OpenAICompatibleProvider);
    expect(createProvider({ LLM_PROVIDER: 'anthropic', LLM_API_KEY: 'k', LLM_MODEL: 'm' })).toBeInstanceOf(AnthropicProvider);
    expect(() => createProvider({ LLM_PROVIDER: 'openai' })).toThrow(/LLM_API_KEY/);
    expect(() => createProvider({ LLM_PROVIDER: 'anthropic', LLM_API_KEY: 'k' })).toThrow(/LLM_MODEL/);
    expect(() => createProvider({ LLM_PROVIDER: 'magic' })).toThrow(/Unknown LLM_PROVIDER/);
  });
});

describe('offline provider', () => {
  it('is deterministic', async () => {
    const req: LLMRequest = { system: '', tools: toolSpecs, messages: [{ role: 'user', content: 'refund order 2001 please' }] };
    const a = await new OfflineProvider().complete(req);
    const b = await new OfflineProvider().complete(req);
    expect(a).toEqual(b);
    expect(a.toolCalls[0]).toMatchObject({ name: 'request_refund', arguments: { order_id: 'ORD-2001' } });
  });

  it.each([
    ['hello', null],
    ['thanks so much', null],
    ['this is unacceptable', 'handoff_to_human'],
    ['has my order shipped?', 'lookup_order'],
    ['how do I reset my password', 'search_faq'],
  ])('"%s" -> %s', async (text, tool) => {
    const out = await new OfflineProvider().complete({ system: '', tools: toolSpecs, messages: [{ role: 'user', content: text }] });
    expect(out.toolCalls[0]?.name ?? null).toBe(tool);
  });
});
