import { useEffect, useRef } from 'react';
import type { Message } from '../../../src/core/types';
import { TOOL_LABEL } from '../lib';

const time = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function Transcript({ messages, customerName }: { messages: Message[]; customerName: string }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'nearest' });
  }, [messages.length]);

  return (
    <div className="transcript" aria-live="polite">
      {messages.map((m) =>
        m.role === 'tool' && m.tool ? (
          <details className="toolcard" key={m.id}>
            <summary>
              <span className={m.tool.ok ? 'tool-ok' : 'tool-err'} aria-label={m.tool.ok ? 'succeeded' : 'failed'}>{m.tool.ok ? '✓' : '✕'}</span>
              <strong>{TOOL_LABEL[m.tool.name] ?? m.tool.name}</strong>
              <code className="muted">{JSON.stringify(m.tool.arguments)}</code>
            </summary>
            <pre>{JSON.stringify(m.tool.result, null, 2)}</pre>
          </details>
        ) : (
          <div key={m.id} className={`bubble ${m.role}`}>
            <span className="meta">
              {m.role === 'customer' ? customerName : m.role === 'agent' ? 'Support agent (automated)' : 'Support team'} · {time(m.at)}
            </span>
            {m.content}
          </div>
        ),
      )}
      <div ref={end} />
    </div>
  );
}
