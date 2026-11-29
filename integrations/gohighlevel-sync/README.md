# GoHighLevel Sync

A small, typed Python client for the GoHighLevel (LeadConnector) API v2, plus the glue that writes AI-call results back into the CRM.

- **Client** (`ghl/client.py`): contacts upsert (phone/email matching, custom fields), append tags, notes, opportunities create/move. Sends `Version: 2021-07-28`, retries 429/5xx with exponential backoff and honours `Retry-After`, and turns 401/403 into errors that say what to fix (expired token vs. missing scope).
- **Sync** (`ghl/sync.py`):
  - `lead_from_workflow()` normalises the payload of a GHL Workflow *Webhook* action (top-level contact fields + `customData`).
  - `record_call_outcome()` upserts the caller, tags `ai-call` + `booked`/`needs-follow-up`, adds the AI call summary as a note, and creates a pipeline opportunity with the job value when a visit was booked.

```python
from ghl import GHLClient
from ghl.sync import record_call_outcome

ghl = GHLClient(token=os.environ["GHL_TOKEN"], location_id=os.environ["GHL_LOCATION_ID"])
record_call_outcome(ghl, phone="+15125550111", name="Dana Cole", summary="Booked AC repair for Tuesday 10-12.",
                    booked=True, pipeline_id="...", booked_stage_id="...", job_value=350, service="AC repair")
```

Works with a **Private Integration** token (single sub-account) or an OAuth location token (marketplace app). Scopes needed: `contacts.write`, `opportunities.write`.

## Tests

```bash
pip install -e ".[dev]" && pytest -q    # 9 tests with a mocked transport: headers, retries, errors, sync flow
```
