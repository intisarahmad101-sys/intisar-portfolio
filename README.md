# Intisar Ahmad: AI Automation & AI Agent Developer

**AI agents · n8n automation · chatbots & voice AI · CRM integrations · DevOps · full-stack web apps**
Islamabad, Pakistan · working remotely with clients in the US, UK, Europe, the Gulf and Australia

**[Hire me on Upwork](https://www.upwork.com/freelancers/~012f2063994fca9537)** · [calvyrn.com](https://calvyrn.com) · intisar.ahmad.101@gmail.com

[![ci](https://github.com/intisarahmad101-sys/intisar-portfolio/actions/workflows/ci.yml/badge.svg)](https://github.com/intisarahmad101-sys/intisar-portfolio/actions/workflows/ci.yml)

**What I build for clients**

- **AI agents and assistants** that answer from your documents, call tools safely and hand off to a human when needed
- **Business automation** with n8n, Zapier and Make: lead intake, follow-ups, reporting, no manual copy-paste
- **Chatbots and voice AI** for websites, WhatsApp and phone lines: booking, FAQs, missed-call text-back, speed-to-lead
- **CRM and API integrations**: GoHighLevel, Twilio, Retell AI, webhooks, custom REST APIs
- **Web apps and dashboards**: FastAPI, Django, Node.js, Next.js, PostgreSQL
- **DevOps and cloud**: Azure, Kubernetes, Terraform, Docker, CI/CD, secure Linux servers

Every project below is working code with its own README and tests, and CI runs them on each push.

## Projects by service

### AI agents & LLM apps

| Project | Outcome | Stack |
|---|---|---|
| [RAG knowledge assistant](ai-engineering/rag-knowledge-assistant) | Staff ask questions about company documents and get answers that cite the exact passage | FastAPI, pgvector, hybrid BM25 + vector search, OpenAI / Anthropic / Ollama |
| [AI agent orchestrator](ai-engineering/ai-agent-orchestrator) | Tool-calling agent with approval gates for risky actions and a full trace of every step | Python, JSON-schema tools, OpenAI-compatible APIs |
| [MCP business tools server](ai-engineering/mcp-business-tools) | Lets an AI assistant check availability, book and cancel jobs without direct database access | Model Context Protocol, Python |
| [AI support agent + dashboard](ai-engineering/ai-support-agent-dashboard) | Support agent that looks up orders, answers FAQs and requests refunds that a supervisor must approve; dashboard tracks resolution rate, handoffs and the approval queue | TypeScript, Node.js/Express, React/Vite, OpenAI-compatible / Anthropic / offline LLM, Vitest, Playwright, Docker |

### Automation & n8n

| Project | Outcome | Stack |
|---|---|---|
| [n8n workflow pack](integrations/n8n-workflow-pack) | Five production workflows (lead capture to CRM, invoice reminders, review requests, LLM email triage with fallback, daily KPI digest) with failure branches on every external call | n8n, HubSpot, Slack, Twilio, Stripe, OpenAI-compatible LLMs, Python validator, Code-node tests |
| [n8n workflows](integrations/n8n-workflows) | Importable workflows: new lead to CRM to text and AI call, with no per-task fees | n8n (self-hosted), webhooks, validator |
| [Zapier & Make recipes](integrations/no-code-recipes) | Same automations for clients already on Zapier or Make, rebuildable in minutes | Zapier, Make, Facebook Lead Ads |

### Chatbots & voice AI

| Project | Outcome | Stack |
|---|---|---|
| [AI front desk suite](voice-automation/ai-front-desk-suite) | AI receptionist backend: missed-call text-back, speed-to-lead calls, live booking, follow-ups that stop on reply | FastAPI, Retell AI, Twilio |
| [WhatsApp AI booking bot](ai-engineering/whatsapp-ai-booking-bot) | Customers ask questions, book, reschedule and cancel on WhatsApp; staff take over the chat on request; no double bookings | FastAPI, WhatsApp Cloud API, SQLite, any OpenAI-compatible model or offline |
| [Voice receptionist webhooks](voice-automation/voice-receptionist-webhooks) | Voice AI agent checks availability, books, takes messages and transfers live; every call lands in the CRM with a summary and an explained lead score | FastAPI, Vapi/Retell-style tool calls, GoHighLevel API v2, HMAC |

### Integrations & CRM

| Project | Outcome | Stack |
|---|---|---|
| [GoHighLevel API v2 sync](integrations/gohighlevel-sync) | Writes AI-call results back into the CRM: contacts, tags, notes and pipeline opportunities | Python, GoHighLevel API v2, retry/backoff |

### Data entry & data automation

| Project | Outcome | Stack |
|---|---|---|
| [Data entry toolkit](data-automation/data-entry-toolkit) | PDF invoices to Excel, messy contact lists cleaned and de-duplicated, web listings to spreadsheets, and client exports mapped into Google Sheets; every run writes a QA report and lists anything doubtful for review | Python, pdfplumber, openpyxl, phonenumbers, RapidFuzz, Beautiful Soup, PyYAML, pytest, mypy |

### Web apps & websites

| Project | Outcome | Stack |
|---|---|---|
| [Clinic booking platform](full-stack/clinic-booking-platform) | Patients book online, front desk runs the day from a dashboard; double-booking blocked by the database | FastAPI, PostgreSQL, Next.js, JWT |
| [Django inventory API](full-stack/django-inventory-api) | Multi-warehouse stock control with an audit trail that can't be rewritten | Django 5, DRF, MySQL |
| [Node.js orders API](full-stack/node-orders-api) | Checkout that can't oversell or double-charge on retry | Express 5, MongoDB, Firebase Auth |
| [Woodworking company website](web-apps/woodworking-site-express) ([live](https://calvyrn.github.io/portfolio/sites/woodworking-express/)) | Five-page business site re-themed from one logo and four colors, with a filterable gallery and an emailed quote form | Node.js, Express 5, EJS, Nodemailer |
| [Woodworking company website, editorial edition](web-apps/woodworking-editorial) ([live](https://calvyrn.github.io/portfolio/sites/woodworking-editorial/)) | Five pages built around the client's logo: the logo draws itself, a depth-3D scroll story from real workshop photos, case-study pages, a four-step quote wizard and a live brand preview | Node.js, Express 5, EJS, GSAP, Lenis, WebGL, Nodemailer |
| [Woodworking company website, 360° workshop edition](web-apps/woodworking-workshop-360) ([live](https://calvyrn.github.io/portfolio/sites/woodworking-workshop-360/)) | Scroll walks visitors through a real 360° workshop from timber store to finishing loft; services with "from" prices, filterable portfolio with lightbox, and a quote form that emails photos to the shop | Node.js, Express 5, EJS, Three.js, Lenis, Nodemailer, Multer |
| [Woodworking company website, 360° showroom edition](web-apps/woodworking-showroom-360) ([live](https://calvyrn.github.io/portfolio/sites/woodworking-showroom-360/)) | Scroll walks visitors through three bright, finished rooms in real 360° with captions naming the woodwork; a 360° tour with project hotspots, portfolio with project stories, services with "from" prices, real wood-grain photos and a quote form with rooms and photo upload | Node.js, Express 5, EJS, Three.js, Lenis, Nodemailer, Multer |
| [Websites & web applications](web-apps) | 46 live site builds across 32 industries, with booking, carts, quote builders and 360° scroll views | three.js, GSAP, Next.js |
| [Calvyrn studio case study](calvyrn) | Live studio site and invite-only client portal I run end to end | Firebase, Node.js, Hostinger |

### E-commerce & Shopify

| Project | Outcome | Stack |
|---|---|---|
| [Shopify Online Store 2.0 theme](ecommerce/shopify-store-theme) | Complete store theme with mega menu, storefront filters, variant picker and an AJAX cart drawer with free-shipping progress and upsell; every section editable in the theme editor; Theme Check clean, Lighthouse 99-100 | Shopify Liquid, JSON templates, Cart API, Section Rendering API, vanilla JS, Vitest, Theme Check |

### Mobile apps

| Project | Outcome | Stack |
|---|---|---|
| [Salon & spa booking app](mobile/react-native-booking-app) | Customers see real free times, book in two steps, get a reminder the day before and cancel or reschedule within policy; works offline and in dark mode, with an FAQ assistant that needs no API key | React Native, Expo SDK 58, Expo Router, TypeScript (strict), AsyncStorage, expo-notifications, Jest + RNTL, EAS Build |
| [Order tracker app](mobile/flutter-order-tracker-app) | Customers follow each order through a live status timeline with arrival time and totals, and can cancel before the kitchen starts | Flutter 3.50, Dart 3, Material 3, ChangeNotifier, widget tests |

### DevOps & cloud

| Project | Outcome | Stack |
|---|---|---|
| [Azure AKS platform](devops-cloud/azure-aks-terraform) | Production-style Kubernetes on Azure with private networking and password-free registry access | Terraform, AKS, Entra ID, Key Vault, ACR |
| [Hardened Helm chart](devops-cloud/k8s-helm-platform) | Secure, repeatable deploys of a web API to Kubernetes with automatic TLS | Helm, ingress-nginx, cert-manager |
| [CI/CD pipelines](devops-cloud/cicd-pipelines) | Test, scan and deploy on every push, with no stored cloud secrets | GitHub Actions, Azure DevOps, Trivy, OIDC |
| [Ansible server baseline](devops-cloud/ansible-server-baseline) | Fresh Ubuntu VPS to hardened web server with free SSL in one run | Ansible, nginx, Docker, Let's Encrypt |
| [Linux & networking toolkit](devops-cloud/linux-networking-toolkit) | Server bootstrap, SSL-expiry and DNS checks that run from cron or CI | Bash, ufw, fail2ban |

**Need one of these for your business? [Hire me on Upwork](https://www.upwork.com/freelancers/~012f2063994fca9537).**

## How the pieces fit

```mermaid
flowchart LR
  subgraph Channels
    PH[Phone calls] --> TW[Twilio]
    FORM[Web / Facebook / Google leads]
  end
  TW --> FD[AI front desk<br/>FastAPI]
  FORM --> N8N[n8n workflows] --> GHL[GoHighLevel CRM]
  N8N --> FD
  FD <--> RT[Retell voice agent]
  FD --> GHL
  FD --> RAG[RAG assistant<br/>pgvector]
  subgraph Azure
    AKS[AKS cluster<br/>Terraform] --- ACR[ACR] --- KV[Key Vault]
  end
  CI[GitHub Actions / Azure DevOps<br/>test · scan · deploy] --> AKS
  RAG -. Helm chart .-> AKS
```

## Certifications

| Certification | Issuer |
|---|---|
| [Microsoft Certified: DevOps Engineer Expert (AZ-400)](https://learn.microsoft.com/credentials/certifications/devops-engineer/) | Microsoft |
| [Microsoft Certified: Azure Administrator Associate (AZ-104)](https://learn.microsoft.com/credentials/certifications/azure-administrator/) | Microsoft |

## Toolbox

**Languages:** Python, TypeScript/JavaScript, Bash, HCL, SQL
**AI:** OpenAI-compatible and Anthropic APIs, Ollama, sentence-transformers, pgvector, MCP, Retell AI
**Backend:** FastAPI, Django REST Framework, Express, SQLAlchemy, Mongoose
**Frontend:** Next.js, React, three.js, Lenis, GSAP
**Data:** PostgreSQL, MySQL, MongoDB, SQLite, Redis, Firestore
**Cloud & ops:** Azure (AKS, ACR, Key Vault, Monitor, Entra ID), Docker, Kubernetes, Helm, Terraform, Ansible, GitHub Actions, Azure DevOps, nginx, Let's Encrypt, Hostinger
**Automation:** n8n, Zapier, Make, GoHighLevel, Twilio

## Running anything here

Each folder has its own README with setup, configuration and test commands. Quick check of everything:

```bash
# Python projects
(cd ai-engineering/rag-knowledge-assistant && pip install -r requirements.txt -r requirements-dev.txt && pytest -q)
# ...or open .github/workflows/ci.yml to see the exact commands CI runs for every project
```

Business names, phone numbers (555) and customer data in this repository are fictional sample data.
