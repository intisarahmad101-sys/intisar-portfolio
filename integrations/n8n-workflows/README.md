# n8n Workflows

Importable n8n workflows that connect lead sources, GoHighLevel and the [AI front desk](../../voice-automation/ai-front-desk-suite). Self-hosted n8n means no per-task fees, which matters once a client has thousands of leads a month.

| Workflow | Trigger | What it does |
|---|---|---|
| [`lead-intake-ghl-ai-call.json`](lead-intake-ghl-ai-call.json) | Webhook `POST /webhook/lead-intake` | Normalises any form payload, rejects leads without a callable number (422 with a reason), upserts the contact in GoHighLevel with tags, triggers the text + AI call, returns the lead id and response time |
| [`front-desk-scheduler.json`](front-desk-scheduler.json) | Every 5 minutes | Sends texts queued during quiet hours and due recovery-sequence steps |
| [`daily-ops-report-slack.json`](daily-ops-report-slack.json) | Daily 08:00 | Pulls `/ops/metrics`, formats a short report and posts it to Slack |

```mermaid
flowchart LR
  F[Website / Facebook / Google LSA form] --> W[Webhook] --> N[Normalise] --> C{phone ok?}
  C -- no --> R422[422 + reason]
  C -- yes --> G[GoHighLevel upsert<br/>tags: new-lead] --> L[AI front desk /leads<br/>text + Retell call] --> R201[201]
```

## Import

1. n8n → **Workflows → Import from file**, pick a JSON file.
2. Create two **Header Auth** credentials and select them on the HTTP nodes:
   - `GoHighLevel token`: name `Authorization`, value `Bearer <private integration token>`
   - `AI front desk secret`: name `X-Webhook-Secret`, value from the front desk `.env`
3. Replace `YOUR_LOCATION_ID`, the front desk URL and the Slack webhook URL, then activate.

## Checks

- `python validate.py` checks every export for duplicate names/ids, unknown node types, missing trigger and dangling or orphaned connections (runs in CI).
- All three files import cleanly into n8n 2.35 (`n8n import:workflow`) and export back unchanged in structure.
