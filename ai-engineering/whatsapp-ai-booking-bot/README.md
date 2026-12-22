# WhatsApp AI Booking Bot

![WhatsApp AI Booking Bot: architecture overview](docs/cover.png)

A production-shaped WhatsApp assistant for appointment-based businesses (clinics, salons, studios, repair shops). It answers questions from the business's own knowledge base, books, reschedules and cancels appointments in a real calendar, and hands the chat to a person whenever the customer asks. Built on the official **WhatsApp Cloud API** with **FastAPI** and **SQLite**; the language model is optional and swappable.

## The problem

Most small businesses get their bookings and questions on WhatsApp, and answer them by hand. Replies are slow after hours, the same five questions are answered all day, and double bookings happen when two people reply from the same phone. Off-the-shelf chatbots either can't touch the calendar or answer questions with made-up facts.

## The solution

| Need | How the bot handles it |
|---|---|
| Answer FAQs correctly | BM25 search over a JSON knowledge base. A model, when enabled, may only rephrase the retrieved passages; with no match it says it doesn't know and offers a person. |
| Book without back-and-forth | Understands "cleaning tomorrow at 3pm" or "any time Thursday?", offers numbered free slots, books on "2" or "10:30". Opening hours, closed days and holidays respected. |
| Never double-book | A partial unique index in SQLite (`start_utc WHERE status='booked'`) makes a clash impossible, even if two customers pick the same slot at the same moment. The loser is offered fresh times. |
| Reschedule and cancel | Finds the customer's next appointment by their WhatsApp number; cancellations need a yes/no confirmation. |
| Human handoff | "human", "real person", "call me"... opens a handoff, the bot goes silent for that chat, staff reply through the admin API and hand back when done. |
| Survive real-world webhooks | `X-Hub-Signature-256` verified on every request (fails closed), Meta's retries de-duplicated by message id, per-sender rate limiting, JSON logs with masked phone numbers. |
| Work with any model, or none | `LLMProvider` interface. The offline rule-based provider is the default and the fallback; the OpenAI-compatible provider works with OpenAI, Azure OpenAI, Groq, Together, Ollama or vLLM. Any model error falls back to rules, so a vendor outage never stops bookings. |

## Architecture

```mermaid
flowchart LR
  C[Customer on WhatsApp] -->|message| META[WhatsApp Cloud API]
  META -->|POST /webhook<br/>X-Hub-Signature-256| SIG{Signature<br/>valid?}
  SIG -- no --> R401[401]
  SIG -- yes --> IDEM{New message id?}
  IDEM -- retry --> SKIP[skip, 200]
  IDEM -- new --> RL{Rate limit<br/>per sender}
  RL --> DLG[Dialog engine<br/>state machine]
  DLG -->|short replies: 2, yes, 10:30| DET[Deterministic<br/>slot + confirm parsing]
  DLG -->|open text| LLM[LLMProvider<br/>rules / OpenAI-compatible]
  DLG --> KB[(Knowledge base<br/>BM25)]
  DLG --> CAL[Calendar<br/>hours, holidays, slots]
  CAL --> DB[(SQLite<br/>appointments, state,<br/>handoffs, transcript)]
  DLG -->|human| HO[Handoff queue]
  HO --> STAFF[Staff via /admin API]
  DLG --> OUT[Cloud API sender<br/>retry 429/5xx]
  STAFF --> OUT
  OUT --> META
```

Short replies that only make sense in context ("2", "yes", "10:30") are resolved by deterministic code before any model is called. The model is only asked to understand open-ended messages, which keeps the booking path fast, cheap and predictable.

```
app/
  main.py        FastAPI app: webhook, verification handshake, admin API
  dialog.py      conversation engine (FAQ, book, reschedule, cancel, handoff)
  calendar.py    opening hours, closed dates, free-slot search, validation
  store.py       SQLite: idempotency keys, conversations, appointments, handoffs, transcript
  llm.py         LLMProvider protocol, rule-based and OpenAI-compatible providers
  knowledge.py   knowledge base loader and BM25 search
  parsing.py     dates ("tomorrow", "thu", "24 dec"), times ("3pm", "14:30"), choices, yes/no
  whatsapp.py    webhook parsing (text, buttons, lists) and Cloud API sender
  security.py    signature and admin-token checks
  ratelimit.py   per-sender token bucket
  logs.py        JSON logging
data/knowledge_base.json   sample business: services, prices, FAQs, closed dates
```

## Quick start

```bash
cd ai-engineering/whatsapp-ai-booking-bot
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
cp .env.example .env            # fill in the values, keep DRY_RUN=1 for a first run
set -a && . ./.env && set +a
uvicorn app.main:get_app --factory --reload --port 8000
```

Send yourself a signed test message (what Meta would send):

```bash
BODY='{"object":"whatsapp_business_account","entry":[{"changes":[{"value":{"contacts":[{"wa_id":"15125550111","profile":{"name":"Dana"}}],"messages":[{"from":"15125550111","id":"wamid.1","type":"text","text":{"body":"book a cleaning tomorrow"}}]}}]}]}'
SIG=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$WHATSAPP_APP_SECRET" | awk '{print $2}')
curl -X POST localhost:8000/webhook -H "X-Hub-Signature-256: sha256=$SIG" -d "$BODY"
```

With `DRY_RUN=1` the reply is written to the log instead of being sent.

### Connecting a real WhatsApp number

1. In the Meta App Dashboard add the **WhatsApp** product and note the *Phone number ID*; create a system-user token with `whatsapp_business_messaging`.
2. Deploy the service behind HTTPS, then under **WhatsApp > Configuration** set the callback URL to `https://your-host/webhook` and the verify token to `WHATSAPP_VERIFY_TOKEN`. Subscribe to the `messages` field.
3. Set `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `DRY_RUN=0` and restart.
4. Edit `data/knowledge_base.json` (services, prices, FAQs, closed dates) for the business.

### Using a language model

```bash
LLM_PROVIDER=openai LLM_API_KEY=... LLM_MODEL=gpt-4o-mini              # OpenAI
LLM_PROVIDER=openai LLM_BASE_URL=http://localhost:11434/v1 LLM_MODEL=llama3.1   # local Ollama, no key
```

To add another vendor, implement two methods (`interpret`, `answer`) of the `LLMProvider` protocol in `app/llm.py`.

## API

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/webhook` | verify token | Meta subscription handshake (`hub.mode`, `hub.verify_token`, `hub.challenge`) |
| `POST` | `/webhook` | `X-Hub-Signature-256` | Incoming messages and status callbacks. Returns `{"processed", "duplicates", "rate_limited", "replied"}` |
| `GET` | `/healthz` | none | Liveness, active model provider, dry-run flag |
| `GET` | `/admin/handoffs?status=open` | Bearer `ADMIN_TOKEN` | Open handoffs with the last 10 messages of each chat |
| `POST` | `/admin/handoffs/{id}/reply` | Bearer | Send a staff message to the customer: `{"text": "..."}` |
| `POST` | `/admin/handoffs/{id}/resolve` | Bearer | Close the handoff and give the chat back to the bot |
| `GET` | `/admin/appointments?day=YYYY-MM-DD` | Bearer | The day's bookings (phone numbers masked) |

Example conversation (sample data, fixed clock in the tests):

```
Dana:  I'd like to book a cleaning tomorrow
Bot:   Free times on Tuesday 22 December:
       1. 9:00 AM   2. 9:30 AM   3. 10:00 AM ...
       Reply with a number to book your Cleaning, or name another day.
Dana:  3
Bot:   You're booked! Cleaning on Tue 22 Dec, 10:00 AM. Reference: BK-93A2F1
Dana:  Actually can I move it to Saturday
Bot:   Your Cleaning is on Tue 22 Dec, 10:00 AM. Free times on Saturday 26 December: ...
```

## Testing

```bash
pip install -r requirements.txt -r requirements-dev.txt
pytest -q
```

89 tests, no network access needed (model and Graph API calls use `httpx.MockTransport`, time is injected). Coverage is enforced at 85% in `pytest.ini`; the suite currently covers about 99% of `app/`. Covered:

- signature verification, verify-token handshake, admin auth
- duplicate webhook deliveries processed exactly once; per-sender rate limiting and refill
- booking by number, by time and directly; closed days and holidays; past slots; a slot taken between offer and choice
- rescheduling, cancel with confirmation, appointment listing, human handoff lifecycle through the API
- model provider: valid JSON, unknown intent, bad JSON, HTTP 503, network error (all fall back to rules); grounded answers only
- Cloud API sender payload, retry on 429/5xx with backoff, giving up on 4xx

CI runs the suite on every push (see `.github/workflows/ci.yml` at the repository root).

## Deployment

```bash
docker build -t whatsapp-booking-bot .
docker run -d --env-file .env -p 8000:8000 -v wabot-data:/data whatsapp-booking-bot
```

The image runs as a non-root user, stores the database on the `/data` volume and has a health check on `/healthz`. Any container host with HTTPS works (Azure Container Apps, Fly.io, Render, a VPS behind nginx or Caddy). Run a single replica: SQLite and the in-memory rate limiter are per process.

## Limitations

- **Single instance.** SQLite and the in-memory rate limiter assume one process. For several replicas, move storage to PostgreSQL (the same partial unique index works there) and rate limiting to Redis.
- **Inline processing.** Messages are handled inside the webhook request, which is fast with SQLite and the rule-based provider. With a slow model, move handling to a queue (e.g. a background worker) so Meta always gets a quick 200.
- **One slot length.** Every service occupies one slot of `SLOT_MINUTES`; multi-slot services and multiple staff calendars are not modelled.
- **English only.** The rule-based parser understands English dates and times; a model provider helps with other languages.
- **WhatsApp's 24-hour window.** Free-form replies (including staff replies) are only allowed within 24 hours of the customer's last message. Reminders outside that window need approved message templates, which are not included.
- **Text only.** Images, voice notes and documents get a polite "text only" reply.

Business name, address, prices and phone numbers (555) are sample data.
