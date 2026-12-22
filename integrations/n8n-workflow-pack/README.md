# n8n Workflow Pack: leads, invoices, reviews, inbox triage and daily KPIs

![n8n workflow pack](docs/cover.png)

Five importable n8n workflows for the jobs small and mid-sized businesses most often automate first, plus a shared error handler. Each one has a failure path for every external call, keeps secrets in n8n credentials, and ships with tests for the logic inside its Code nodes.

| # | Workflow | Trigger | Outcome |
|---|---|---|---|
| 1 | [Lead capture → enrichment → HubSpot → alert](workflows/01-lead-capture-enrich-crm.json) | Webhook `POST /webhook/lead-capture` | Clean, scored lead in the CRM within seconds; hot leads pinged to sales |
| 2 | [Invoice reminders](workflows/02-invoice-reminders.json) | Weekdays 09:00 | Polite → firm → final reminders, never sent twice, finance alerted on final notices |
| 3 | [Review request after a job](workflows/03-review-request-after-job.json) | Webhook `POST /webhook/job-completed` | SMS or email review ask 2 hours after the job, one reminder after 3 days |
| 4 | [Inbound email triage (LLM + fallback)](workflows/04-inbound-email-triage-llm.json) | New email in IMAP inbox | Every email classified and routed; keeps working when the LLM is down |
| 5 | [Daily KPI digest](workflows/05-daily-kpi-digest.json) | Weekdays 08:00 | Revenue, pipeline and support numbers with day-over-day change in Slack |
| 0 | [Error handler](workflows/00-error-handler.json) | Any workflow fails | Slack alert with the failing node and a link to the execution, email if Slack is down |

## The problem

Most automation that businesses buy works on the happy path and fails silently the first time an API times out, an LLM returns junk, or a token expires. Leads disappear, a customer gets the same reminder three times, and nobody notices for a week. The usual causes:

- no branch for failures, so one bad call stops the run with no alert
- API keys pasted into HTTP nodes, which then leak with every export
- Code-node logic that has never been tested outside the editor

## How this pack handles it

- **Every external call has a failure path.** HTTP, CRM, Slack, email, SMS and LLM nodes use n8n's error output (or retries plus continue). A failed CRM sync posts the full lead to an ops channel and returns `202` instead of losing it. A failed Slack alert falls back to email.
- **Graceful degradation.** Lead scoring works without enrichment; the KPI digest reports a failed source as "unavailable" instead of not sending; email triage switches to a deterministic keyword classifier when the LLM errors or returns invalid JSON.
- **Idempotent and catch-up safe.** Invoice reminders are stage-based (`upcoming`, `due`, `overdue`, `final`), write the last stage back to the accounting system, and send a stage missed over a weekend on the next run.
- **Settings in one place.** Each workflow starts with a `Config` node (URLs, channels, thresholds, sender addresses). No secrets go there.
- **Tested.** [`validate.py`](validate.py) checks structure, wiring, error handling and secrets; the JavaScript in every Code node runs under unit tests.

## Architecture

```mermaid
flowchart LR
  subgraph Sources
    F[Web forms / ad leads]
    FS[Field-service app]
    IN[Support inbox]
    AC[Accounting API]
    ST[Stripe · HubSpot · helpdesk]
  end
  subgraph n8n
    W1[01 Lead capture]
    W2[02 Invoice reminders]
    W3[03 Review requests]
    W4[04 Email triage]
    W5[05 KPI digest]
    EH[00 Error handler]
  end
  F --> W1 --> CRM[(HubSpot)]
  FS --> W3
  IN --> W4 --> LLM{{OpenAI-compatible LLM}}
  AC --> W2
  ST --> W5
  W1 & W2 & W3 & W4 & W5 --> SL[Slack]
  W2 & W3 --> EM[Email / SMS]
  W1 & W2 & W3 & W4 & W5 -. on failure .-> EH --> SL
```

### 1. Lead capture → enrichment → HubSpot → alert

Accepts any form payload (`name` or `first_name`/`last_name`, `email`, `phone`, `company`, `job_title`, `message`, `utm_source`, honeypot `hp_field`), rejects bad input with `422` and the reasons, enriches business domains, scores 0-100 with readable reasons, upserts the HubSpot contact and alerts sales for hot leads.

```mermaid
flowchart LR
  WH([Webhook]) --> CFG[Config] --> V[Validate & normalise] --> OK{valid?}
  OK -- no --> R422[[422 + errors]]
  OK -- yes --> D{company domain?}
  D -- yes --> EN[Enrich company]
  D -- no --> SC[Score lead]
  EN -- ok --> SC
  EN -. error .-> SC
  SC --> HS[Upsert HubSpot contact]
  HS -- ok --> HOT{score ≥ 70?}
  HS -. error .-> OPS[Slack ops: full lead JSON] --> R202[[202 queued]]
  HOT -- yes --> SLK[Slack #sales-hot-leads]
  HOT -- no --> R201[[201 accepted]]
  SLK -- ok --> R201
  SLK -. error .-> MAIL[Email sales] --> R201
```

Scoring: business email +15, free email -10, phone +10, decision-maker title +20 (manager +10), buying words in the message +15, high-intent source +10, company size +5/+15/+25, target industry +10. Threshold and weights are easy to change in `Config` and `Score lead`.

```bash
curl -X POST https://n8n.example.com/webhook/lead-capture -H 'Content-Type: application/json' \
  -d '{"name":"Sam Rivera","email":"sam@acme-robotics.com","phone":"+1 555 0100","job_title":"VP Operations","message":"Need a quote this week","utm_source":"google-ads"}'
# {"status":"accepted","tier":"hot","score":100}
```

### 2. Invoice reminders

```mermaid
flowchart LR
  CR([Weekdays 09:00]) --> CFG[Config] --> GET[Fetch open invoices]
  GET -. error .-> AF[Slack #finance: run skipped]
  GET -- ok --> PICK[Pick reminders due today]
  PICK --> SEND[Send reminder email]
  SEND -. error .-> AE[Slack #finance: send failed]
  SEND -- ok --> REC[PATCH lastReminderStage] --> FIN{final notice?}
  FIN -- yes --> ESC[Slack #finance: call the client]
```

| Stage | When | Tone |
|---|---|---|
| `upcoming` | 3 days before due | heads-up with pay link |
| `due` | due date | due today |
| `overdue` | 7+ days late | firm |
| `final` | 14+ days late | final notice, finance escalation |

Expected invoice fields: `id`, `number`, `customerName`, `customerEmail`, `amountDue`, `currency`, `dueDate` (ISO date), optional `lastReminderStage`, `paymentUrl`, `paused`. The API may return `{invoices: [...]}`, `{data: [...]}`, a bare array, or one item per invoice. HTML in names is escaped.

### 3. Review request after a completed job

```mermaid
flowchart LR
  WH([Job completed webhook]) --> CFG[Config] --> V[Validate job] --> E{eligible?}
  E -- no --> S200[[200 skipped + reasons]]
  E -- yes --> A202[[202 scheduled]] --> W1[Wait 2 h] --> CHK[Re-check job]
  CHK -. error .-> OPS1[Slack ops]
  CHK -- ok --> OK{still completed, no complaint?}
  OK -- yes --> CH{SMS or email?}
  CH -- sms --> SMS[Twilio SMS]
  CH -- email --> EM[Review email]
  SMS -. error .-> EM
  SMS -- ok --> W2[Wait 3 days]
  EM -- ok --> W2
  EM -. error .-> OPS2[Slack ops]
  W2 --> RV[Check for review] --> NO{no review yet?}
  NO -- yes --> REM[One reminder email]
  REM -. error .-> OPS3[Slack ops]
```

The re-check after the wait stops the ask if the job was reopened, a complaint was logged or a refund was requested. Opted-out customers are skipped, SMS needs an E.164 number and includes STOP wording, and only one reminder is ever sent.

### 4. Inbound email triage with an LLM and a fallback

```mermaid
flowchart LR
  IM([New email · IMAP]) --> CFG[Config] --> CL[Clean email] --> AR{auto-reply?}
  AR -- yes --> IG[Ignore]
  AR -- no --> LLM[Classify with LLM]
  M{{Chat model · OpenAI-compatible}} -. model .-> LLM
  LLM -- ok --> P[Parse LLM result] --> VAL{valid JSON + known labels?}
  LLM -. error .-> RB[Rule-based classifier]
  VAL -- no --> RB
  VAL -- yes --> RT{Route}
  RB --> RT
  RT -- urgent --> PG[Slack on-call]
  RT -- sales --> SA[Slack #sales + suggested reply]
  RT -- support --> TK[Create helpdesk ticket]
  TK -. error .-> OPS[Slack ops]
  RT -- billing --> FW[Forward to accounts]
  RT -- spam --> DR[Drop]
  RT -- other --> TR[Slack #inbox-triage]
```

- Quoted replies, signatures and HTML are stripped first, which cuts tokens and improves accuracy.
- The prompt asks for strict JSON and tells the model to treat the email as data, not instructions. The parser only accepts known categories and priorities.
- The model node works with any OpenAI-compatible API: OpenAI, Azure OpenAI, Groq, Together, OpenRouter, or a local Ollama/vLLM server. Set the base URL in the credential.
- `Route` sends an email to every matching output, so an urgent billing email both pages on-call and goes to accounts.

### 5. Daily KPI digest

```mermaid
flowchart LR
  CR([Weekdays 08:00]) --> CFG[Config] --> S[Stripe: yesterday's charges] --> H[HubSpot: open deals] --> HD[Helpdesk: daily stats] --> B[Build digest]
  B --> SL[Slack #daily-kpis]
  SL -. error .-> EM[Email leadership]
```

Each fetch retries and then continues, so a failed source shows as "unavailable" instead of stopping the report. Yesterday's numbers are kept in workflow static data and shown as change versus the previous run (backlog and response time count lower as better). Example message format:

```
:bar_chart: Daily KPIs for 2026-12-21
Sales
Revenue: $4,820 (▲ 12% better)
Orders: 37 (▼ 3% worse)
...
Support
Backlog: 9 (▼ 25% better)
```

## Credentials

Create these in n8n (**Credentials → Add credential**) with exactly these names; the workflows pick them up by name on import.

| Credential name | n8n type | Used by | Notes |
|---|---|---|---|
| `Slack bot` | Slack API | all | Bot token with `chat:write`; invite the bot to each channel |
| `SMTP` | SMTP | 01, 02, 03, 05, 00 | Any provider: Google Workspace, Microsoft 365, SES, Postmark, Mailgun |
| `HubSpot private app` | HubSpot App Token | 01, 05 | Scopes `crm.objects.contacts.write`, `crm.objects.deals.read` |
| `Enrichment API key` | Header Auth | 01 | Header name and key for your enrichment provider |
| `Accounting API key` | Header Auth | 02 | Or swap the HTTP nodes for n8n's QuickBooks/Xero nodes |
| `Jobs API key` | Header Auth | 03 | Your field-service platform's API |
| `Twilio` | Twilio API | 03 | Account SID + auth token; sender number goes in `Config` |
| `Support inbox (IMAP)` | IMAP | 04 | Mailbox to triage; processed mail is marked read |
| `LLM provider (OpenAI-compatible)` | OpenAI | 04 | API key, plus base URL for non-OpenAI providers |
| `Helpdesk API key` | Header Auth | 04, 05 | Zendesk, Freshdesk, Help Scout or similar |
| `Stripe` | Stripe API | 05 | Restricted key with read access to charges |

## Quick start

1. Import the files: **Workflows → Import from file**, or with the CLI:
   ```bash
   n8n import:workflow --separate --input=workflows/
   ```
2. Create the credentials above, open each workflow and confirm the credential on the highlighted nodes.
3. Edit the `Config` node at the start of each workflow (URLs, channels, sender addresses, thresholds, time zone).
4. Open **Workflow settings → Error workflow** in workflows 01-05 and select *Error handler*.
5. Activate. Webhook URLs are shown on the trigger nodes.

Copy [`.env.example`](.env.example) for the n8n instance settings that matter here (time zone, webhook URL, encryption key).

## Testing

```bash
pip install -r requirements-dev.txt
pytest -q            # validator tests + Code node unit tests (needs Node.js 18+)
python validate.py   # check every workflow and that the README documents each credential
```

- **Validator** ([`validate.py`](validate.py), standard library only): export shape, unique UUID ids and names, known node packages, trigger present, every connection points to a real node and input type, no orphan nodes, AI sub-nodes wired, error outputs connected, every external node has error handling, no pinned data, and no hard-coded secrets (OpenAI/Slack/AWS/GitHub/Stripe/HubSpot/Twilio keys, JWTs, bearer tokens, Slack webhook URLs, passwords in URLs, literal `Authorization` headers, sensitive fields without expressions). Credentials may only reference stored credentials by name.
- **Code node tests** ([`tests/test_code_nodes.py`](tests/test_code_nodes.py)): [`tests/code_node.mjs`](tests/code_node.mjs) runs the JavaScript of a named Code node straight from the export with stubbed `$input`, `$('Node')` and `$getWorkflowStaticData`, so the scoring, reminder stages, classifier, parsing and digest maths are tested exactly as shipped.
- **In n8n**: all six files import into n8n 2.50 with `n8n import:workflow`. Workflows 01, 02, 04 and 05 were also executed against a local mock API with some credentials left out on purpose, which confirmed that enrichment feeds scoring, a HubSpot failure takes the ops-alert branch, an LLM failure falls back to the rule-based classifier and is routed, an SMTP failure goes to the finance alert, and a Slack failure falls back to email.

CI runs `pytest` on every push ([`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)).

## Deployment

- **Self-hosted n8n** (Docker on a small VPS, Azure Container Apps, or Kubernetes): set `N8N_ENCRYPTION_KEY`, `WEBHOOK_URL`, `GENERIC_TIMEZONE`, use PostgreSQL rather than SQLite, and put n8n behind HTTPS.
- **Queue mode** for volume: Redis plus worker containers, so webhook responses stay fast while Wait nodes and LLM calls run on workers.
- **n8n Cloud** works as is; Code nodes use only built-in JavaScript.
- Promote changes by exporting, running `python validate.py`, committing, then importing to production.

## Limitations

- The enrichment, accounting, jobs and helpdesk endpoints are generic REST calls with example URLs and field names; map them to the client's real APIs (or swap in n8n's native Clearbit, QuickBooks, Xero, Zendesk or Jobber nodes).
- The KPI digest reads up to 100 Stripe charges and 100 open deals per run. Turn on pagination in those HTTP nodes for larger accounts.
- Workflow static data (used for day-over-day change) only persists for active, scheduled runs, not manual test runs.
- The rule-based fallback is a keyword classifier. It keeps the inbox moving during an outage but is less accurate than the model.
- The validator checks structure and safety, not whether a given API accepts the payload; test each workflow against a sandbox account before going live.
