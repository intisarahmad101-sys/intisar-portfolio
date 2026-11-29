# Intisar Ahmad

**AI Engineer · DevOps & Cloud Engineer · Full-Stack Developer**
Islamabad, Pakistan · working remotely with teams in the US, UK, Europe and the Gulf
[calvyrn.com](https://calvyrn.com) · intisar.ahmad.101@gmail.com

I build AI systems that do real work for businesses (voice agents that book jobs, RAG assistants, MCP tools), and the cloud platforms and pipelines that run them in production. This repository collects one working project for each area I work in. Every project has tests, and CI runs all of them on each push.

[![ci](https://github.com/intisarahmad101-sys/intisar-portfolio/actions/workflows/ci.yml/badge.svg)](https://github.com/intisarahmad101-sys/intisar-portfolio/actions/workflows/ci.yml)

## Expertise map

| Area | Projects | Highlights |
|---|---|---|
| **1. AI Engineering** <br/><sub>LLMs · RAG · MCP · AI agents · voice AI</sub> | [RAG knowledge assistant](ai-engineering/rag-knowledge-assistant) · [MCP business tools server](ai-engineering/mcp-business-tools) · [Agent orchestrator](ai-engineering/ai-agent-orchestrator) | Hybrid BM25 + vector retrieval with rank fusion and pgvector HNSW; MCP server exposing safe booking tools; tool-calling agent with JSON-schema tools, approval gates for side effects and full traces |
| **2. DevOps & Cloud** <br/><sub>Azure · CI/CD · Docker · Kubernetes · Terraform · Ansible · Linux · networking · DNS · SSL</sub> | [Azure AKS platform (Terraform)](devops-cloud/azure-aks-terraform) · [Hardened Helm chart](devops-cloud/k8s-helm-platform) · [Ansible server baseline](devops-cloud/ansible-server-baseline) · [Linux & networking toolkit](devops-cloud/linux-networking-toolkit) · [CI/CD pipelines](devops-cloud/cicd-pipelines) | AKS with Entra RBAC, workload identity, Key Vault, ACR, Cilium; zero-secret OIDC deployments; Trivy-gated images; Let's Encrypt automation; SSH/ufw/fail2ban hardening; DNS and certificate-expiry audits |
| **3. Full-Stack Development** <br/><sub>Django · FastAPI · Node.js · React · Next.js · PostgreSQL · MySQL · MongoDB · Firebase</sub> | [Clinic booking platform](full-stack/clinic-booking-platform) · [Django inventory API](full-stack/django-inventory-api) · [Node.js orders API](full-stack/node-orders-api) | Database-enforced double-booking protection; row-locked, audited stock movements; idempotent checkout that can't oversell; JWT and Firebase Auth roles |
| **4. AI Voice & Business Automation** <br/><sub>AI front desk · speed-to-lead · missed-call text-back · revenue recovery · AI operations</sub> | [AI front desk suite](voice-automation/ai-front-desk-suite) | Retell voice agent tools for live booking, text-back within seconds, follow-up sequences that stop on reply, quiet hours and opt-outs, ops metrics |
| **5. Websites & Web Applications** <br/><sub>portals · dashboards · e-commerce · AI-powered web apps</sub> | [46 live builds across 32 industries](web-apps) | Real-photo 360° scroll experiences, WebGL product views, working booking/cart/quote features, Lighthouse-checked |
| **6. Platforms & Integrations** <br/><sub>GoHighLevel · Retell AI · Twilio · n8n · Zapier · Make</sub> | [GoHighLevel API v2 sync](integrations/gohighlevel-sync) · [n8n workflows](integrations/n8n-workflows) · [Zapier & Make recipes](integrations/no-code-recipes) | Typed GHL client with retry/backoff; Twilio and Retell signature verification; importable n8n workflows with a structural validator |
| **7. Independent project: CALVYRN.COM** | [Case study](calvyrn) | Live studio site and invite-only Firebase client portal; AI voice agents, integrations and deployments |
| **8. Microsoft Certifications** | [see below](#certifications) | Azure DevOps Engineer Expert · Azure Administrator Associate |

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
