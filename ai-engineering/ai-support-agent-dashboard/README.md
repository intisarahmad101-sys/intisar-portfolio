# AI Support Agent + Operations Dashboard

![Support agent operations dashboard: KPIs, daily outcomes chart and the action queue](docs/cover.png)

A customer-support agent that answers from real data through tool calls (order lookup, FAQ search, refund requests, handoff), with a **human approval step for refunds**, plus the dashboard a support lead actually needs: conversations, automated resolution rate, handoffs and the queue of things waiting on a person. Full-stack TypeScript: **Node.js + Express** API, **React + Vite** dashboard, a **provider-agnostic LLM interface** (OpenAI-compatible, Anthropic, Ollama) and a **deterministic offline mode**, so it runs and tests with no API key.

Northwind Goods is a fictional store; all customers, orders and conversations are generated demo data.

## The problem

Teams adding an AI agent to support usually get two things wrong:

1. **The agent is allowed to act without guardrails.** It promises refunds it can't give, leaks another customer's order, or loops on a tool until someone notices the bill.
2. **Nobody can see whether it works.** There's no view of how many conversations it actually resolved, why it handed others to a person, or what's waiting for approval.

## The solution

| Need | How it's handled |
|---|---|
| Answers from facts, not guesses | Four JSON-schema tools: `lookup_order`, `search_faq`, `request_refund`, `handoff_to_human`. The system prompt forbids inventing order details or policies. |
| Money never moves without a person | `request_refund` only creates a **pending** request after checking eligibility (customer owns the order, shipped/delivered, inside a 30-day window, not already refunded or pending, amount ≤ remaining). A **supervisor** approves or rejects in the dashboard; the customer is told in the same conversation. Support agents can see the queue but not decide (enforced server-side, `403`). |
| No data leaks between customers | Tools are scoped to the conversation's customer. An order that belongs to someone else returns the same "not found" as one that doesn't exist. |
| No runaway loops | At most 5 model ↔ tool rounds per turn, then a polite handoff. A model outage also hands off instead of erroring. Tool errors (unknown tool, wrong argument types) go back to the model as data. |
| Knows when to stop | Customer asks for a person, sounds upset, or the knowledge base has no answer → `handoff_to_human` with a reason. The agent then stays silent while a person owns the chat. |
| Any model, or none | `LLMProvider` interface with adapters for OpenAI-compatible APIs (OpenAI, Azure OpenAI, Groq, Together, OpenRouter, vLLM, Ollama) and Anthropic. The default **offline engine** is rule-based and deterministic: same input, same output. |
| Measurable | Dashboard KPIs with change vs. the previous period: conversations, auto-resolved %, handoff %, median first response, CSAT, refunds approved. Daily outcomes chart, tool-call mix and top handoff reasons ("fix the top reason first"). |
| Demo anywhere | `npm run build:demo` produces a static site that runs the same agent and service **in the browser** on seeded data. Host it on any static host, no backend. |

## Screens

| Overview | Conversation with tool calls | Refund approvals |
|---|---|---|
| ![Overview](docs/cover.png) | ![Conversation detail](docs/conversations.png) | ![Approvals](docs/approvals.png) |

**Try the agent** lets you chat as any seeded customer and watch each tool call, then approve the resulting refund as the supervisor.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[React dashboard<br/>Overview · Conversations · Approvals · Try the agent]
  end
  subgraph API["Node.js API (Express)"]
    AUTH[Auth stub<br/>HMAC-signed tokens, roles]
    SVC[SupportService]
    AG[Agent loop<br/>max 5 steps]
    TOOLS[Tools<br/>lookup_order · search_faq<br/>request_refund · handoff_to_human]
    APR[Approvals<br/>supervisor only]
    MET[Metrics]
    ST[(Store<br/>in-memory, seeded)]
  end
  subgraph LLM["LLMProvider interface"]
    OFF[Offline engine<br/>deterministic]
    OAI[OpenAI-compatible<br/>OpenAI · Azure · Groq · Ollama · vLLM]
    ANT[Anthropic]
  end
  UI -- REST + Bearer token --> AUTH --> SVC
  SVC --> AG --> LLM
  AG --> TOOLS --> ST
  SVC --> APR --> ST
  SVC --> MET --> ST
  UI -. "static demo build:<br/>same SupportService in the browser" .-> SVC
```

One customer turn:

```mermaid
sequenceDiagram
  participant C as Customer
  participant A as Agent loop
  participant M as LLM provider
  participant T as Tools
  participant S as Supervisor
  C->>A: "ORD-1010 arrived cracked, I want a refund"
  A->>M: system prompt + history + tool schemas
  M-->>A: tool call request_refund(order_id, reason)
  A->>T: validate args, check ownership + eligibility
  T-->>A: {created: true, status: pending_approval}
  A->>M: tool result
  M-->>A: "I've sent a refund request for $42.00 to our team for approval…"
  A-->>C: reply (conversation now "Awaiting approval")
  S->>A: Approve in dashboard (role = supervisor)
  A-->>C: "Your refund of $42.00 has been approved…" (conversation resolved)
```

### Project layout

```
src/core/            shared by the API and the static demo
  llm/               provider interface, OpenAI-compatible, Anthropic, offline engine, factory
  agent.ts           the tool-calling loop, step limit, handoff on failure
  tools.ts           tool schemas, argument validation, eligibility rules
  approvals.ts       supervisor decisions, customer notification
  metrics.ts         KPI definitions and daily series
  faq.ts             IDF-weighted FAQ search
  seed.ts            deterministic demo data (conversations produced by the real agent)
  service.ts         application service used by both API and demo
src/server/          Express app, auth stub, entry point
web/                 React dashboard (Vite)
tests/unit/          Vitest: agent, tools, providers, metrics, HTTP API
tests/e2e/           Playwright smoke tests (live server and static demo)
```

### Metric definitions

- **Auto-resolved**: conversations resolved without a person taking over, as a share of all conversations started in the range. A refund that a supervisor approved still counts, because the agent did the work and a person only clicked approve.
- **Handoff rate**: share of conversations passed to a person (for any reason).
- **First response**: median seconds from the customer's first message to the first reply.
- Every KPI is compared with the previous period of the same length.

## Quick start

Requires Node.js 20+.

```bash
cp .env.example .env          # optional; defaults run offline with no keys
npm install
npm run dev                   # API on :8787, dashboard on http://localhost:5173
```

Sign in as `supervisor@northwind.test` or `agent@northwind.test` (password `demo`).

Use a real model by setting, for example:

```bash
LLM_PROVIDER=openai LLM_MODEL=gpt-4o-mini LLM_API_KEY=... npm run dev:api
LLM_PROVIDER=ollama LLM_MODEL=llama3.1 npm run dev:api                   # local, no key
LLM_PROVIDER=openai LLM_BASE_URL=https://api.groq.com/openai/v1 LLM_MODEL=... LLM_API_KEY=... npm run dev:api
LLM_PROVIDER=anthropic LLM_MODEL=<model id> LLM_API_KEY=... npm run dev:api
```

### API

All routes except login need `Authorization: Bearer <token>`.

| Method | Route | Purpose |
|---|---|---|
| `POST` | `/api/auth/login` | `{email, password}` → `{token, user}` |
| `GET` | `/api/metrics?days=7\|14\|28` | KPIs, daily series, tool usage, handoff reasons |
| `GET` | `/api/conversations?status=&q=` | List and search |
| `GET` | `/api/conversations/:id` | Transcript including tool calls and results |
| `POST` | `/api/conversations` | `{customerEmail, channel, message}` → new conversation + agent turn |
| `POST` | `/api/conversations/:id/messages` | Customer message → agent turn (rate-limited) |
| `POST` | `/api/conversations/:id/replies` | Reply as the support team |
| `POST` | `/api/conversations/:id/resolve` | Close a conversation |
| `GET` | `/api/refunds?status=pending` | Refund queue with order context |
| `POST` | `/api/refunds/:id/decision` | `{decision: approve\|reject, note}` (supervisor only) |

## Testing

```bash
npm run typecheck
npm test                                  # 54 Vitest unit and API tests
npm run build && npm run build:demo
npx playwright install chromium           # once
npm run test:e2e                          # 5 Playwright smoke tests: live server + static demo
```

- **Agent**: tool use, refund flow end to end, refusal cases, no cross-customer data, FAQ answer vs. handoff, silence after handoff, step limit, model outage, tool errors returned to the model.
- **Tools**: schema validation, every refund-eligibility rule, partial amounts, duplicates, FAQ ranking.
- **Providers**: request/response mapping for OpenAI-compatible and Anthropic (mocked `fetch`, no network), malformed tool arguments, HTTP errors, factory configuration, offline determinism.
- **Metrics and seed**: definitions on hand-built data, empty data, deterministic seed.
- **HTTP API** (Supertest): auth, token tampering and expiry, role checks (`403`), validation (`400`), not found (`404`), double decision (`409`), rate limit (`429`), security headers.
- **Playwright**: overview KPIs, chart and table view, date range; chat → refund → supervisor approval; agent role can't approve; conversation filters, tool cards and team reply; static demo makes zero API calls.

CI runs all of it on every push, plus a Docker build ([`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)).

## Deployment

```bash
docker build -t support-agent-dashboard .
docker run -p 8787:8787 -e AUTH_SECRET=$(openssl rand -hex 32) support-agent-dashboard
# open http://localhost:8787
```

- One container serves both the API and the built dashboard; runs as a non-root user with a health check on `/api/health`.
- Works on Azure Container Apps, AWS App Runner, Google Cloud Run, Fly.io, Render or a VPS behind nginx/Caddy for TLS.
- `AUTH_SECRET` (32+ characters) is required when `NODE_ENV=production`. Keep LLM keys in the platform's secret store.
- **Static demo**: `npm run build:demo` → upload `dist/demo/` to GitHub Pages, Netlify, Vercel or S3. It uses relative paths and hash routing, so it works from any sub-path.

## Limitations

- **Storage is in memory** and reseeded on start. `SupportStore` is the only data-access class; swap it for PostgreSQL (orders and refunds would come from the client's commerce platform, e.g. Shopify or WooCommerce) before real use.
- **Auth is a stub** with two demo users and signed tokens. Replace `login` with the client's identity provider (Auth0, Entra ID, Clerk, Supabase) and keep the role checks.
- **Approving a refund records the decision** and notifies the customer; it does not call a payment provider. Wire `decideRefund` to Stripe/Shopify refunds in production.
- The **offline engine** is keyword-based so the demo and tests are deterministic. It understands the seeded scenarios well and anything else less well; a real model handles open-ended wording.
- Rate limiting is per process. Use a shared store (Redis) or the platform's limiter when running several instances.
- The channels (chat, email, WhatsApp) are labels in the demo data; connecting live channels means adding a webhook per channel that calls `POST /api/conversations/:id/messages`.
