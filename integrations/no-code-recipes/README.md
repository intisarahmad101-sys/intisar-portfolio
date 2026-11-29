# Zapier and Make Recipes

The same automations for clients who already pay for Zapier or Make. Each recipe lists the exact apps, triggers and field mappings, so it can be rebuilt in a few minutes in the client's own account (Zapier and Make don't support importing someone else's private Zaps/scenarios as files).

## 1. Facebook Lead Ads → GoHighLevel → AI call in under a minute (Zapier)

| Step | App / event | Configuration |
|---|---|---|
| 1 | **Facebook Lead Ads**: New Lead | Page + form |
| 2 | **Formatter by Zapier**: Text → Phone number | Input: `Phone Number`; format `+15551234567` (E.164) |
| 3 | **Filter by Zapier** | Only continue if step 2 output *exists* |
| 4 | **LeadConnector (GoHighLevel)**: Create or Update Contact | First name, last name, phone (step 2), email, tags `facebook-lead` |
| 5 | **Webhooks by Zapier**: POST | URL `https://voice.example.com/leads`; payload type JSON; data `name`, `phone`, `service` (form question), `source=facebook`; header `X-Webhook-Secret` |

Task usage: 4 tasks per lead (the filter is free). At 1,000 leads/month that's 4,000 tasks, the point where the n8n version is usually cheaper.

## 2. Missed call in GoHighLevel → follow-up sequence (Make)

| Module | Settings |
|---|---|
| **Webhooks › Custom webhook** | Called by a GHL workflow: trigger *Call Status = missed*, action *Webhook* with `{{contact.phone}}`, `{{contact.first_name}}` |
| **Tools › Set variable** | `phone` = `replace(phone; /[^0-9+]/g; )` |
| **Router** | Route A: business hours (`formatDate(now; H; America/Chicago)` between 8 and 20). Route B: everything else |
| **HTTP › Make a request** (A and B) | `POST https://voice.example.com/recovery/enroll`, JSON body `{"phone": phone, "name": first_name, "sequence": "lead_followup"}`, header `X-Webhook-Secret` |
| **Error handler › Resume** | On 409 (person opted out), stop quietly instead of failing the scenario |

Route B could also queue a morning call task in GHL. The front desk API already holds texts until 8 am, so both routes can call it safely.

## 3. Booked job → Google Sheets job log + owner text (Zapier)

| Step | App / event | Configuration |
|---|---|---|
| 1 | **LeadConnector**: Opportunity Status Changed / Stage Changed | Pipeline *Service jobs*, stage *Booked* |
| 2 | **Google Sheets**: Create Spreadsheet Row | Date, customer, service, value, source (`ai-call` tag present?) |
| 3 | **Twilio**: Send SMS | To owner: `New job booked: {{name}} - {{service}} - ${{value}}` |

## Choosing a platform

| | n8n (self-hosted) | Make | Zapier |
|---|---|---|---|
| Cost at high volume | lowest (server only) | low (operations) | highest (tasks) |
| Custom code | full JavaScript/Python nodes | limited | Code steps, limited time |
| Client can edit it themselves | moderate | good | easiest |
| Best for | high-volume or sensitive data | visual branching logic | quick wins inside an existing Zapier account |
