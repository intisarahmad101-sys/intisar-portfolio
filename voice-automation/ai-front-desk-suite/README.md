# AI Front Desk Suite

The backend behind an AI receptionist for a home-services business (HVAC used as the example). One FastAPI service covers the four automations small businesses ask for most:

| Automation | What happens |
|---|---|
| **Missed-call text-back** | Calls ring the owner's phone first. If nobody answers, the caller hears a short message and gets a text within seconds, once per caller per 12 hours. |
| **Speed-to-lead** | A web form, Facebook lead or GoHighLevel workflow posts to `/leads`. The lead gets a text immediately and an outbound AI call from a Retell agent with their name and request already in the prompt. |
| **AI front desk** | A Retell voice agent answers, checks real arrival windows, books them, sends a confirmation text and takes messages for the team (`/retell/functions`). |
| **Revenue recovery** | Follow-up sequences for no-shows, open quotes, lapsed customers and leads who didn't book on the call. They stop the moment the person replies, books or opts out. |

Plus an **AI operations** endpoint (`/ops/metrics`) for missed calls recovered, lead response time, AI bookings and estimated recovered revenue (the basis of the estimate is stated in the response).

```mermaid
flowchart LR
  subgraph Twilio
    IN[Inbound call] --> DIAL[Dial owner 18s]
    SMSIN[Inbound SMS]
  end
  DIAL -- no answer --> TB["dial-result webhook"] --> TXT[Text-back]
  SMSIN --> OPT{"STOP / YES / reply"}
  FORM["Web form / FB lead / GHL"] --> LEAD["POST /leads"] --> TXT2[Text in seconds]
  LEAD --> CALL[Retell outbound call]
  CALL --> FN["Retell functions: check_availability, book_appointment, take_message"]
  RIN[Retell inbound agent] --> FN
  RIN --> WH["call_analyzed webhook"] --> SEQ[Recovery sequences]
  CRON["cron / n8n every 5 min"] --> TICK["POST /jobs/tick"] --> SEQ
```

## Compliance built in, not bolted on

- **Signed webhooks only.** Twilio requests are checked with HMAC-SHA1 (`X-Twilio-Signature`, cross-checked against the official SDK in tests); Retell requests with HMAC-SHA256 over body + timestamp (`X-Retell-Signature`) with a 5-minute replay window.
- **Opt-outs are absolute.** STOP, UNSUBSCRIBE etc. block every future text and end every sequence; START restores.
- **Quiet hours.** No texts or AI calls between 9 pm and 8 am in the business's time zone; texts are queued for the morning, calls are skipped.
- **No double contact.** Text-back is de-duplicated per caller; nobody is enrolled twice in the same sequence.
- **`DRY_RUN=1` by default.** Everything is logged and nothing is sent until you switch it off.

## Setup

1. Twilio number → Voice webhook `POST {PUBLIC_BASE_URL}/twilio/voice/incoming`, Messaging webhook `POST {PUBLIC_BASE_URL}/twilio/sms/inbound`.
2. Retell: create the agent with [`retell/agent-prompt.md`](retell/agent-prompt.md) and the tools in [`retell/functions.json`](retell/functions.json); set the webhook URL to `/retell/webhook`.
3. Point forms and CRM workflows at `POST /leads` with header `X-Webhook-Secret`.
4. Schedule `POST /jobs/tick` every 5 minutes (cron, n8n Schedule Trigger) or run `python -m app.jobs`.

```bash
cp .env.example .env
docker build -t frontdesk . && docker run --env-file .env -p 8000:8000 -v frontdesk:/data frontdesk
```

## Tests

```bash
pip install -r requirements.txt -r requirements-dev.txt
pytest -q          # 18 tests: signatures, text-back, opt-out, quiet hours, speed-to-lead, booking, sequences, metrics
```

Example business, numbers (555) and prices are placeholders.
