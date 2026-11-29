# Calvyrn: independent studio

**https://calvyrn.com** · info@calvyrn.com

Calvyrn is my independent studio for small and mid-sized businesses in English-speaking markets. It builds websites, web apps, AI voice agents and business automations, and takes white-label development work for agencies. I run it end to end: product, engineering, infrastructure, deployment and client delivery.

## What's live

| Piece | How it's built |
|---|---|
| **calvyrn.com** | Multi-page marketing site with a page per industry and service, demo videos and service guides. Deployed from a private GitHub repository through Hostinger's Git integration; security headers and SEO basics (sitemap, canonical URLs, structured data, Search Console) in place. |
| **Client portal** (`portal.calvyrn.com`) | Firebase Authentication + Cloud Firestore, with a Node.js companion server on Hostinger for branded email notifications and file uploads (50 MB, type-checked). **Invite-only:** there is no public sign-up, and access ends automatically when a client's last active project is closed. Projects move through stages (Discovery → Design → Build → Testing → Launch) with progress, messages, shared files and documents. Firestore security rules are covered by emulator tests. |
| **Portfolio gallery** | [46 working site builds across 32 industries](../web-apps), from simple local-business sites to real-photo 360° scroll experiences: https://calvyrn.github.io/portfolio/ |

## Products in development and testing

These are the systems in this repository that Calvyrn's AI services are built on:

| Product | Repository folder |
|---|---|
| AI front desk: answers calls, books jobs, takes messages | [`voice-automation/ai-front-desk-suite`](../voice-automation/ai-front-desk-suite) |
| Speed-to-lead and missed-call text-back | same service: `/leads`, `/twilio/voice/dial-result` |
| Revenue recovery sequences: no-shows, quotes, lapsed customers | same service: `app/sequences.py` |
| CRM write-back to GoHighLevel | [`integrations/gohighlevel-sync`](../integrations/gohighlevel-sync) |
| Workflow automation on self-hosted n8n | [`integrations/n8n-workflows`](../integrations/n8n-workflows) |
| Knowledge-base assistant for a business's own documents | [`ai-engineering/rag-knowledge-assistant`](../ai-engineering/rag-knowledge-assistant) |

## Principles I hold the studio to

- **Show working software, not mock-ups.** Every portfolio item opens on a phone and its features actually compute.
- **Compliance by default.** Opt-outs, quiet hours and signed webhooks are part of the product, not an add-on.
- **Fit the client's stack.** Calvyrn delivers on whatever the client already uses (GoHighLevel, Zapier, Make, n8n, their own cloud), not only on its own tooling.
- **Honest numbers.** Dashboards label estimates as estimates and say how they're calculated.
