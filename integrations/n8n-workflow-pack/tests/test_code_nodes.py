"""Unit tests for the JavaScript inside the workflows' Code nodes (run with Node.js, no n8n needed)."""
import json
import shutil
import subprocess
from datetime import date, timedelta
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
HARNESS = ROOT / "tests" / "code_node.mjs"
pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="Node.js is required to run Code node logic")


def run(workflow, node, input_items=None, nodes=None, static=None):
    payload = {"input": [{"json": j} for j in (input_items or [])],
               "nodes": {k: [{"json": j} for j in v] for k, v in (nodes or {}).items()},
               "staticData": static or {}}
    proc = subprocess.run(["node", str(HARNESS), str(ROOT / "workflows" / workflow), node],
                          input=json.dumps(payload), capture_output=True, text=True, check=True)
    out = json.loads(proc.stdout)
    return [i["json"] for i in out["items"]], out["staticData"]


# ---------- 01 lead capture ----------
LEAD = "01-lead-capture-enrich-crm.json"
CFG_LEAD = {"hotLeadScore": 70}


def normalise(body):
    items, _ = run(LEAD, "Validate & normalise", nodes={"Lead form webhook": [{"body": body}]})
    return items[0]


def test_normalise_splits_name_and_detects_company_domain():
    out = normalise({"name": "  Sam  de la Cruz ", "email": "Sam@Acme-Robotics.com ", "phone": "+1 (555) 010-0199", "utm_source": "google-ads"})
    assert out["valid"] is True
    lead = out["lead"]
    assert (lead["firstName"], lead["lastName"]) == ("Sam", "de la Cruz")
    assert lead["email"] == "sam@acme-robotics.com"
    assert lead["companyDomain"] == "acme-robotics.com"
    assert lead["phone"] == "+15550100199"
    assert lead["source"] == "google-ads"


def test_normalise_uses_website_when_email_is_free_and_rejects_bad_input():
    out = normalise({"first_name": "Ana", "email": "ana@gmail.com", "website": "https://www.ana-builds.com/about"})
    assert out["lead"]["companyDomain"] == "ana-builds.com"
    bad = normalise({"email": "not-an-email", "phone": "12", "hp_field": "bot"})
    assert bad["valid"] is False
    assert set(bad["errors"]) == {"email is missing or invalid", "name is required", "phone looks too short", "spam trap field was filled"}


def score(lead, enrichment):
    items, _ = run(LEAD, "Score lead", input_items=[enrichment],
                   nodes={"Config": [CFG_LEAD], "Validate & normalise": [{"lead": lead}]})
    return items[0]


BASE_LEAD = {"email": "sam@acme.io", "firstName": "Sam", "lastName": "R", "phone": "+15550100", "company": "",
             "companyDomain": "acme.io", "jobTitle": "VP Operations", "message": "Can you send a quote?", "source": "website"}


def test_score_with_enrichment_is_hot():
    out = score(BASE_LEAD, {"name": "Acme", "employees": 250, "industry": "Computer Software"})
    assert out["score"] == 15 + 10 + 20 + 15 + 25 + 10
    assert out["tier"] == "hot" and out["enriched"] is True and out["company"] == "Acme"


def test_score_survives_failed_enrichment():
    out = score(BASE_LEAD, {"error": {"message": "502 Bad Gateway"}})
    assert out["enriched"] is False
    assert out["score"] == 60 and out["tier"] == "warm"


def test_score_cold_lead_is_clamped_at_zero():
    lead = {**BASE_LEAD, "companyDomain": "", "phone": "", "jobTitle": "", "message": "hi"}
    out = score(lead, {"valid": True})
    assert out["score"] == 0 and out["tier"] == "cold"
    assert out["reasons"] == ["-10 free email domain"]


# ---------- 02 invoice reminders ----------
INV = "02-invoice-reminders.json"
CFG_INV = {"companyName": "Example Studio LLC", "payUrlBase": "https://pay.example.com/invoice/"}


def reminders(invoices):
    items, _ = run(INV, "Pick reminders due today", input_items=[{"invoices": invoices}], nodes={"Config": [CFG_INV]})
    return items


def inv(i, days_past_due, **kw):
    due = date.today() - timedelta(days=days_past_due)
    return {"id": f"inv_{i}", "number": f"INV-{i}", "customerName": "Dana <script>", "customerEmail": "dana@example.com",
            "amountDue": 1250, "currency": "USD", "dueDate": due.isoformat(), **kw}


def test_reminder_stages_by_days_past_due():
    out = reminders([inv(1, -5), inv(2, -3), inv(3, 0), inv(4, 8), inv(5, 20), inv(6, -1)])
    assert {o["number"]: o["stage"] for o in out} == {"INV-2": "upcoming", "INV-3": "due", "INV-4": "overdue", "INV-5": "final", "INV-6": "upcoming"}


def test_reminders_never_repeat_a_stage_and_skip_paid_or_paused():
    out = reminders([
        inv(1, 9, lastReminderStage="overdue"),   # already sent
        inv(2, 15, lastReminderStage="overdue"),  # moves on to final
        inv(3, 9, amountDue=0),                   # paid
        inv(4, 9, paused=True),                   # on hold
        inv(5, 9, customerEmail=""),              # nobody to email
        {"id": "x", "dueDate": "not a date", "amountDue": 5, "customerEmail": "a@b.co"},
    ])
    assert [(o["number"], o["stage"]) for o in out] == [("INV-2", "final")]


def test_reminder_email_content_is_escaped_and_has_pay_link():
    (out,) = reminders([inv(7, 8)])
    assert out["subject"] == "Overdue: invoice INV-7 for $1,250.00"
    assert "Dana &lt;script&gt;" in out["html"] and "<script>" not in out["html"]
    assert 'href="https://pay.example.com/invoice/inv_7"' in out["html"]
    assert "8 days past its due date" in out["html"]


def test_reminders_accept_a_bare_array_response():
    items, _ = run(INV, "Pick reminders due today", input_items=[inv(1, 0), inv(2, 1)], nodes={"Config": [CFG_INV]})
    assert [i["stage"] for i in items] == ["due", "due"]


# ---------- 03 review request ----------
REV = "03-review-request-after-job.json"


def job(body):
    items, _ = run(REV, "Validate job", nodes={"Job completed webhook": [{"body": body}]})
    return items[0]


def test_job_prefers_email_unless_sms_requested():
    both = {"jobId": "J1", "status": "completed", "customer": {"name": "Maria Lopez", "email": "m@example.com", "phone": "+15555550123"}}
    assert job(both)["channel"] == "email"
    both["customer"]["preferredChannel"] = "SMS"
    out = job(both)
    assert out["channel"] == "sms" and out["firstName"] == "Maria" and out["valid"]


def test_job_rejects_opt_outs_incomplete_jobs_and_unreachable_customers():
    out = job({"jobId": "", "status": "scheduled", "customer": {"email": "nope", "phone": "555", "optedOut": True}})
    assert out["valid"] is False and out["channel"] == "none"
    assert len(out["errors"]) == 4


# ---------- 04 email triage ----------
TRI = "04-inbound-email-triage-llm.json"


def clean(email):
    items, _ = run(TRI, "Clean email", input_items=[{}], nodes={"New email (IMAP)": [email]})
    return items[0]


def test_clean_email_strips_quotes_and_signature():
    out = clean({"from": "Pat Doe <Pat@Client.Example>", "subject": "Help",
                 "textPlain": "The portal is down.\nPlease help.\n-- \nPat\nCEO\n\nOn Mon, Bob wrote:\n> older text"})
    assert out["fromAddress"] == "pat@client.example"
    assert out["body"] == "The portal is down.\nPlease help."
    assert out["autoReply"] is False


def test_clean_email_flags_auto_replies_and_reads_html():
    out = clean({"from": "x@y.z", "subject": "Out of Office: back Monday", "textHtml": "<style>p{}</style><p>Away</p>"})
    assert out["autoReply"] is True and out["body"] == "Away"


EMAIL = {"from": "Pat <pat@client.example>", "fromAddress": "pat@client.example", "subject": "Refund please",
         "body": "I was charged twice on my last invoice.", "autoReply": False}


def parse(llm_text):
    items, _ = run(TRI, "Parse LLM result", input_items=[{"text": llm_text}], nodes={"Clean email": [EMAIL]})
    return items[0]


def test_parse_accepts_valid_llm_json_even_inside_prose():
    out = parse('Sure! {"category":"billing","priority":"normal","summary":"Double charge","suggested_reply":"Sorry, refunding now."}')
    assert out["valid"] and out["category"] == "billing" and out["classifiedBy"] == "llm"


@pytest.mark.parametrize("text", ["not json", '{"category":"lunch","priority":"normal"}', '{"category":"sales"}', ""])
def test_parse_rejects_unusable_llm_output(text):
    assert parse(text)["valid"] is False


@pytest.mark.parametrize("subject, body, category, priority", [
    ("Refund please", "I was charged twice on my invoice", "billing", "normal"),
    ("Site is down", "Checkout is not working, error 500. Fix ASAP", "support", "urgent"),
    ("Quote request", "Interested in pricing for 20 seats, can we book a demo?", "sales", "normal"),
    ("Grow your traffic", "We offer SEO services and guest post backlinks. Click here to unsubscribe", "spam", "low"),
    ("Hello", "Just saying thanks for last week", "other", "normal"),
    ("Download link", "Where can I download the brochure?", "other", "normal"),
])
def test_rule_based_classifier(subject, body, category, priority):
    items, _ = run(TRI, "Rule-based classifier", input_items=[{"error": "LLM timeout"}],
                   nodes={"Clean email": [{**EMAIL, "subject": subject, "body": body}]})
    assert (items[0]["category"], items[0]["priority"], items[0]["classifiedBy"]) == (category, priority, "rules")


# ---------- 05 KPI digest ----------
KPI = "05-daily-kpi-digest.json"
STRIPE = {"data": [{"status": "succeeded", "amount": 12000, "amount_refunded": 2000},
                   {"status": "succeeded", "amount": 5000},
                   {"status": "failed", "amount": 99900}]}
DEALS = {"total": 3, "results": [{"properties": {"amount": "10000"}}, {"properties": {"amount": "2500.5"}}, {"properties": {}}]}
SUPPORT = {"opened": 14, "solved": 17, "backlog": 9, "medianFirstResponseMinutes": 42}


def digest(stripe, deals, support, static=None):
    items, store = run(KPI, "Build digest", input_items=[{}], static=static, nodes={
        "Config": [{"currency": "USD"}], "Fetch yesterday's revenue": [stripe], "Fetch open pipeline": [deals], "Fetch support stats": [support]})
    return items[0], store


def test_digest_computes_metrics_and_saves_them():
    out, store = digest(STRIPE, DEALS, SUPPORT)
    m = out["metrics"]
    assert m["revenue"] == 150.0 and m["orders"] == 2 and m["avgOrder"] == 75.0
    assert m["pipelineValue"] == 12500.5 and m["openDeals"] == 3
    assert m["backlog"] == 9 and m["firstResponseMins"] == 42
    assert "Revenue: *$150*" in out["text"] and out["unavailable"] == []
    assert store["lastDigest"]["metrics"] == m


def test_digest_shows_change_against_previous_run():
    prev = {"lastDigest": {"metrics": {"revenue": 100, "backlog": 12, "orders": 2}}}
    out, _ = digest(STRIPE, DEALS, SUPPORT, static=prev)
    assert "Revenue: *$150* (▲ 50% better)" in out["text"]
    assert "Backlog: *9* (▼ 25% better)" in out["text"]
    assert "Orders: *2* (flat)" in out["text"]


def test_digest_marks_failed_sources_unavailable():
    out, _ = digest({"error": {"message": "401"}}, DEALS, {"error": "timeout"})
    assert out["unavailable"] == ["Sales", "Support"]
    assert "*Sales*: unavailable" in out["text"] and "Open deals: *3*" in out["text"]


# ---------- 00 error handler ----------
def test_error_alert_formatting():
    items, _ = run("00-error-handler.json", "Format alert", input_items=[{}], nodes={"On workflow error": [{
        "workflow": {"name": "Invoice reminders"},
        "execution": {"id": "231", "url": "https://n8n.example.com/execution/231", "lastNodeExecuted": "Fetch open invoices",
                      "error": {"message": "connect ETIMEDOUT"}}}]})
    out = items[0]
    assert out["subject"] == "[n8n] Invoice reminders failed at Fetch open invoices"
    assert "connect ETIMEDOUT" in out["text"] and "Open execution 231" in out["text"]
