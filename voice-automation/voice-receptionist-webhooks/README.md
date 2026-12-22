# Voice Receptionist Webhooks

![Voice Receptionist Webhooks: architecture overview](docs/cover.png)

The backend a voice AI receptionist needs to do real work during a call: check availability, book appointments, take messages and transfer callers, then turn every finished call into a CRM record with a summary and an explainable lead score. Platform-agnostic: it accepts **Vapi-style** and **Retell-style** tool-call and call-event webhooks, plus a generic JSON format for anything else (Bland, Synthflow, n8n, custom). **Python, FastAPI, SQLite.**

## The problem

Voice AI platforms are good at conversation, but a receptionist that can't see the calendar, can't book, and forgets the call as soon as it ends is just an answering machine. Teams end up wiring tools together in no-code flows that double-book when the platform retries a request, lose leads when the CRM API has a bad minute, and give sales no idea which calls matter.

## The solution

| Need | How this service handles it |
|---|---|
| Live tools during the call | `check_availability`, `book_appointment`, `take_message`, `transfer`. Every result carries a short `message` written to be spoken, plus structured fields for the agent. |
| Real calendar rules | Opening hours, closed days and holidays from `data/business.json`; past and off-grid times refused; a database constraint makes double booking impossible. |
| Platform retries | Side-effecting tool calls are idempotent (keyed on the platform's tool-call id, or a hash of call + tool + arguments). A retried booking returns the original confirmation instead of booking twice. Call-end webhooks are processed once. |
| Transfers that respect hours | Transfers go through during business hours; out of hours the agent is told to take a message and when the team is back. Departments like towing can be marked always available. |
| Call summary and lead scoring | Outcome (booked / transferred / message / info / abandoned), a summary, and a 0-100 score with every point explained ("Booked an appointment (+45)", "Very short call (-15)"). Grades: hot, warm, cold. |
| CRM write-back | `CRMAdapter` interface (GoHighLevel-shaped): upsert contact, tags, note, opportunity. Ships with a GoHighLevel API v2 client and an in-memory mock. |
| CRM outages | Each CRM step is retried with exponential backoff and jitter. If the CRM is still down, the call goes to an outbox; replaying it resumes at the failed step, so notes and opportunities are never duplicated. Auth errors are not retried. |
| Security | Every webhook is HMAC-SHA256 signed over `timestamp.body` with a 5-minute replay window; fails closed if no secret is set. Admin API behind a bearer token. Phone numbers masked in JSON logs. |

## Architecture

```mermaid
flowchart LR
  CALLER[Caller] --> VP[Voice AI platform<br/>Vapi / Retell / other]
  VP -->|tool call<br/>signed| SIG{HMAC + timestamp<br/>valid?}
  SIG -- no --> R401[401]
  SIG -- yes --> AD[Platform adapters<br/>Vapi · Retell · generic]
  AD --> EX[Tool executor<br/>validation · idempotency]
  EX --> T1[check_availability]
  EX --> T2[book_appointment]
  EX --> T3[take_message]
  EX --> T4[transfer]
  T1 & T2 --> SCH[Scheduler<br/>hours · holidays · slots]
  SCH --> DB[(SQLite<br/>appointments · messages<br/>calls · events · outbox)]
  T3 & T4 --> DB
  VP -->|call ended<br/>signed| AD
  AD --> PROC[Call processor]
  PROC --> AN[Outcome + lead score<br/>explainable rules]
  PROC --> SUM[Summarizer<br/>rules / OpenAI-compatible]
  PROC --> SYNC[CRM sync<br/>per-step retry + backoff]
  SYNC --> CRM[CRMAdapter<br/>GoHighLevel · in-memory]
  SYNC -. still failing .-> OB[(Outbox)] -. replay .-> SYNC
```

```
app/
  main.py        FastAPI app: Vapi-style, Retell-style and generic webhooks, admin API
  tools.py       tool executor, argument models, idempotency, phone normalisation
  scheduling.py  business hours, closed dates, free slots, spoken times ("Tuesday, December 22nd at 9 AM")
  analysis.py    outcome detection, lead scoring with reasons, rule-based and model summarizers
  sync.py        end-of-call processing, step-wise CRM sync, outbox replay
  crm.py         CRMAdapter protocol, GoHighLevel API v2 client, in-memory CRM
  retry.py       exponential backoff with full jitter; transient vs permanent errors
  security.py    HMAC signature + timestamp verification, admin token
  db.py          SQLite schema and queries
data/business.json        sample business: hours, services and values, departments and numbers
examples/                 tool definitions, sample payloads, signing script, receptionist prompt
```

## Quick start

```bash
cd voice-automation/voice-receptionist-webhooks
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
cp .env.example .env     # set WEBHOOK_SECRET and ADMIN_TOKEN at least
set -a && . ./.env && set +a
uvicorn app.main:get_app --factory --reload --port 8000
```

Simulate a call with the signed sample payloads:

```bash
python examples/send_signed.py http://localhost:8000/webhooks/vapi examples/vapi-tool-call.json    # availability
# copy one slots[].start into examples/vapi-book.json, then:
python examples/send_signed.py http://localhost:8000/webhooks/vapi examples/vapi-book.json         # booking
python examples/send_signed.py http://localhost:8000/webhooks/vapi examples/vapi-end-of-call.json  # summary, score, CRM
curl -H "Authorization: Bearer $ADMIN_TOKEN" localhost:8000/admin/calls
```

The end-of-call response looks like this (sample data):

```json
{
  "outcome": "booked",
  "score": 85,
  "grade": "hot",
  "summary": "Dana Cole called about brake service. Booked Brake service for Wed 23 Dec 2026, 09:00 AM (ref LA-B03C97). Lead score 85 (hot). ...",
  "crm_synced": true
}
```

### Connecting a voice platform

1. Add the four tools from [`examples/tool-definitions.json`](examples/tool-definitions.json) to the assistant/agent and use [`examples/receptionist-prompt.md`](examples/receptionist-prompt.md) as a starting prompt.
2. Point the platform at the matching endpoint: `POST /webhooks/vapi` (tool calls and end-of-call reports on one URL), `POST /webhooks/retell/functions` and `POST /webhooks/retell/events`, or the generic `POST /tools/{name}` and `POST /calls/{id}/end`.
3. Signing: the service expects `X-Signature-Timestamp` and `X-Signature: sha256=HMAC(secret, "<timestamp>.<body>")`. Vendor-native signature headers differ between platforms and change over time; either configure the platform to send these headers, put a small signing proxy (e.g. an edge function) in front, or replace `verify_signature` in `app/security.py` with the vendor's scheme. It is one function.
4. For GoHighLevel set `CRM_PROVIDER=ghl`, a Private Integration token with `contacts.write` and `opportunities.write`, the location id, the pipeline id and the stage ids.

## API

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/webhooks/vapi` | HMAC | `tool-calls` → `{"results": [{"toolCallId", "result"}]}`; `end-of-call-report` → outcome, score, summary, CRM status; other types ignored |
| `POST` | `/webhooks/retell/functions` | HMAC | `{"name", "args", "call": {"call_id", "from_number"}}` → tool result |
| `POST` | `/webhooks/retell/events` | HMAC | `call_ended` / `call_analyzed` with transcript and timestamps → processed once |
| `POST` | `/tools/{name}` | HMAC | Generic tool call; headers `X-Call-Id`, optional `X-Caller-Number`, `X-Tool-Call-Id` |
| `POST` | `/calls/{call_id}/end` | HMAC | Generic call end: `{"from_number", "transcript", "duration_seconds"}` |
| `GET` | `/healthz` | none | Liveness, business name, CRM adapter, tool list |
| `GET` | `/admin/calls?grade=hot` | Bearer | Calls with score, grade, summary and CRM status |
| `GET` | `/admin/calls/{call_id}` | Bearer | Full record: transcript, analysis, score reasons, every tool call and result |
| `GET` | `/admin/messages` | Bearer | Messages waiting for a callback |
| `GET` | `/admin/outbox` | Bearer | Calls whose CRM sync failed, with the last error |
| `POST` | `/admin/outbox/retry` | Bearer | Replay failed CRM syncs (also safe to run from cron) |
| `GET` | `/admin/tools` | Bearer | JSON-schema tool definitions generated from the argument models |

### Lead scoring rules

| Signal | Points |
|---|---|
| Answered inbound call (base) | +10 |
| Booked an appointment | +45 |
| Transferred to a team | +20 |
| Left a message (high / normal urgency) | +18 / +8 |
| Asked about a specific service | +10 |
| Buying signals ("quote", "how much", "today", "asap", ...) | +5 each, max +20 |
| Gave name and a callback number | +10 |
| On the line over a minute / under 15 seconds | +5 / -15 |
| Negative signal ("wrong number", "not interested", ...) | -40 |

Score is clamped to 0-100. Hot ≥ 70, warm ≥ 40, cold below. The rules live in `app/analysis.py` and are meant to be tuned per business.

## Testing

```bash
pip install -r requirements.txt -r requirements-dev.txt
pytest -q
```

52 tests, no network access (the GoHighLevel client and the model summarizer use `httpx.MockTransport`; time and sleeps are injected). Coverage is enforced at 85% in `pytest.ini`; the suite covers over 99% of `app/`. Covered:

- signature checks: missing, wrong, stale, malformed, unset secret; bad JSON bodies
- every tool: hours, closed days, past and off-grid times, slot taken, missing phone, out-of-hours transfer, validation errors
- idempotent booking under platform retries; duplicate call-end webhooks
- outcome detection and scoring for booked, transferred, message, info-only, abandoned and negative calls
- GoHighLevel request shapes and headers; 429/5xx retried, 401 not retried, network errors
- CRM outage → outbox → replay, including a failure part-way through that resumes without duplicate notes

CI runs the suite on every push (`.github/workflows/ci.yml` at the repository root).

## Deployment

```bash
docker build -t voice-receptionist .
docker run -d --env-file .env -p 8000:8000 -v receptionist-data:/data voice-receptionist
```

Non-root container, database on the `/data` volume, health check on `/healthz`. Serve it over HTTPS (Azure Container Apps, Fly.io, Render, or a VPS behind nginx/Caddy) and schedule `POST /admin/outbox/retry` every few minutes as a safety net.

## Limitations

- **Signature scheme.** One generic HMAC scheme is built in; see "Connecting a voice platform" for vendor-native signatures.
- **Single instance.** SQLite suits one replica. For more, move to PostgreSQL (the partial unique index on booked slots works there too).
- **One calendar.** One slot length and one resource (no per-technician calendars, no multi-slot services). A Google Calendar or Cal.com adapter would slot in behind `Scheduler`.
- **Synchronous CRM sync.** The end-of-call webhook waits for the CRM (with bounded retries). For very slow CRMs, move `sync` to a background worker; the outbox already makes that safe.
- **Rule-based scoring.** Deliberately transparent and tunable rather than learned; it does not know the business's historical conversion data.
- **Payload shapes.** Adapters follow the common shape of each platform's tool-call and call-end payloads and tolerate missing fields; check them against the platform version you deploy on.

Business name, phone numbers (555), services and prices are sample data.
