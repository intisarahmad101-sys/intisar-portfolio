"""Static checks for exported n8n workflows.

Run it before importing a workflow into a client's n8n instance, and in CI on every push:

    python validate.py                 # checks workflows/*.json and README credential coverage
    python validate.py path/to/a.json  # checks specific files

A workflow passes when:
  * the export has the shape n8n imports (name, nodes, connections, settings)
  * every node has a unique id and name, a known package prefix, a typeVersion and a position
  * there is a trigger, every connection points at a real node and input type,
    and no node is left disconnected
  * nodes that call external services handle failure (error output, retries, or continue)
  * an error output that is switched on is actually wired to something
  * no secrets are hard-coded: API keys, tokens, webhook URLs, passwords or auth headers
    must come from n8n credentials, never from node parameters
  * no pinned test data is left in the export
"""
from __future__ import annotations

import json
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent

PACKAGE_PREFIXES = ("n8n-nodes-base.", "@n8n/n8n-nodes-langchain.")

TRIGGER_TYPES = {
    "n8n-nodes-base.webhook",
    "n8n-nodes-base.scheduleTrigger",
    "n8n-nodes-base.manualTrigger",
    "n8n-nodes-base.errorTrigger",
    "n8n-nodes-base.emailReadImap",
    "n8n-nodes-base.executeWorkflowTrigger",
}

# Nodes that talk to the outside world and therefore must say what happens when they fail.
EXTERNAL_TYPES = {
    "n8n-nodes-base.httpRequest",
    "n8n-nodes-base.slack",
    "n8n-nodes-base.emailSend",
    "n8n-nodes-base.hubspot",
    "n8n-nodes-base.twilio",
    "n8n-nodes-base.googleSheets",
    "@n8n/n8n-nodes-langchain.chainLlm",
    "@n8n/n8n-nodes-langchain.openAi",
}

CONNECTION_TYPES = {"main", "ai_languageModel", "ai_outputParser", "ai_memory", "ai_tool"}

UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")

# Literal secrets that must never appear in an export.
SECRET_PATTERNS = [
    ("OpenAI-style API key", re.compile(r"\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}")),
    ("Slack token", re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}")),
    ("Slack incoming webhook URL", re.compile(r"hooks\.slack\.com/services/T[A-Za-z0-9]+/")),
    ("AWS access key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("GitHub token", re.compile(r"\bgh[pousr]_[A-Za-z0-9]{30,}")),
    ("Google API key", re.compile(r"\bAIza[0-9A-Za-z_-]{30,}")),
    ("Stripe secret key", re.compile(r"\b[rs]k_live_[0-9A-Za-z]{16,}")),
    ("HubSpot private app token", re.compile(r"\bpat-(?:na|eu)\d-[0-9a-f-]{20,}")),
    ("Twilio account SID", re.compile(r"\bAC[0-9a-f]{32}\b")),
    ("private key block", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
    ("JSON web token", re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}")),
    ("literal bearer token", re.compile(r"\bBearer\s+(?!\{\{)[A-Za-z0-9._~+/=-]{16,}")),
    ("credentials in URL", re.compile(r"https?://[^/\s:@{}]+:[^/\s@{}]+@")),
]

SENSITIVE_KEYS = re.compile(r"(password|passwd|secret|api[_-]?key|apikey|access[_-]?token|auth[_-]?token|private[_-]?key)$", re.I)
SENSITIVE_HEADERS = {"authorization", "x-api-key", "api-key", "x-auth-token", "x-webhook-secret", "cookie"}


@dataclass
class Report:
    path: str
    errors: list[str] = field(default_factory=list)
    credentials: set[str] = field(default_factory=set)

    @property
    def ok(self) -> bool:
        return not self.errors


def _is_expression(value: str) -> bool:
    return value.startswith("=") or "{{" in value


def _walk_strings(obj, path=""):
    """Yield (path, key, value) for every string inside a parameters tree."""
    if isinstance(obj, dict):
        for k, v in obj.items():
            if isinstance(v, str):
                yield f"{path}.{k}", k, v
            else:
                yield from _walk_strings(v, f"{path}.{k}")
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            if isinstance(v, str):
                yield f"{path}[{i}]", "", v
            else:
                yield from _walk_strings(v, f"{path}[{i}]")


def _header_pairs(obj):
    """Find {name, value} pairs anywhere in the tree (HTTP Request header and query parameters)."""
    if isinstance(obj, dict):
        if isinstance(obj.get("name"), str) and isinstance(obj.get("value"), str):
            yield obj["name"], obj["value"]
        for v in obj.values():
            yield from _header_pairs(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from _header_pairs(v)


def check_secrets(node: dict) -> list[str]:
    errs = []
    name = node.get("name", "?")
    params = node.get("parameters", {})
    for p, key, value in _walk_strings(params, "parameters"):
        for label, rx in SECRET_PATTERNS:
            if rx.search(value):
                errs.append(f"{name}: hard-coded {label} at {p}")
        if key and SENSITIVE_KEYS.search(key) and value and not _is_expression(value):
            errs.append(f"{name}: literal value for sensitive field {p}; use a credential")
    for hname, hvalue in _header_pairs(params):
        if hname.strip().lower() in SENSITIVE_HEADERS and hvalue and not _is_expression(hvalue):
            errs.append(f"{name}: literal '{hname}' header; use a Header Auth credential")
    return errs


def validate_workflow(wf: dict, path: str = "<workflow>") -> Report:
    r = Report(path)
    e = r.errors

    for key, typ in (("name", str), ("nodes", list), ("connections", dict)):
        if not isinstance(wf.get(key), typ):
            e.append(f"top-level '{key}' missing or not a {typ.__name__}")
    if e:
        return r
    settings = wf.get("settings")
    if not isinstance(settings, dict) or settings.get("executionOrder") != "v1":
        e.append("settings.executionOrder must be 'v1'")
    if wf.get("pinData"):
        e.append("pinData is not empty: remove pinned test data before exporting")

    nodes = wf["nodes"]
    by_name: dict[str, dict] = {}
    ids = set()
    for i, n in enumerate(nodes):
        label = n.get("name", f"node[{i}]")
        for key, typ in (("id", str), ("name", str), ("type", str), ("parameters", dict)):
            if not isinstance(n.get(key), typ):
                e.append(f"{label}: '{key}' missing or not a {typ.__name__}")
        if not isinstance(n.get("typeVersion"), (int, float)) or n.get("typeVersion", 0) <= 0:
            e.append(f"{label}: typeVersion missing or invalid")
        pos = n.get("position")
        if not (isinstance(pos, list) and len(pos) == 2 and all(isinstance(x, (int, float)) for x in pos)):
            e.append(f"{label}: position must be [x, y]")
        if isinstance(n.get("type"), str) and not n["type"].startswith(PACKAGE_PREFIXES):
            e.append(f"{label}: unknown node package in type '{n['type']}'")
        if isinstance(n.get("id"), str):
            if not UUID_RE.match(n["id"]):
                e.append(f"{label}: id is not a UUID")
            if n["id"] in ids:
                e.append(f"{label}: duplicate node id")
            ids.add(n["id"])
        if label in by_name:
            e.append(f"duplicate node name '{label}'")
        by_name[label] = n
        creds = n.get("credentials", {})
        if not isinstance(creds, dict):
            e.append(f"{label}: credentials must be an object")
        else:
            for ctype, ref in creds.items():
                if not isinstance(ref, dict) or not isinstance(ref.get("name"), str):
                    e.append(f"{label}: credential '{ctype}' must reference a stored credential by name")
                elif set(ref) - {"id", "name"}:
                    e.append(f"{label}: credential '{ctype}' carries inline data; keep only id and name")
                else:
                    r.credentials.add(ref["name"])
        e.extend(check_secrets(n))
    if e:
        return r

    if not any(n["type"] in TRIGGER_TYPES for n in nodes):
        e.append("no trigger node")

    incoming: dict[str, set[str]] = {name: set() for name in by_name}
    sub_node_sources = set()
    used_outputs: dict[str, set[int]] = {name: set() for name in by_name}
    for src, outputs in wf["connections"].items():
        if src not in by_name:
            e.append(f"connection from missing node '{src}'")
            continue
        if not isinstance(outputs, dict):
            e.append(f"connections of '{src}' must be an object")
            continue
        for ctype, branches in outputs.items():
            if ctype not in CONNECTION_TYPES:
                e.append(f"'{src}': unknown connection type '{ctype}'")
                continue
            for idx, branch in enumerate(branches or []):
                for c in branch or []:
                    tgt = c.get("node")
                    if tgt not in by_name:
                        e.append(f"'{src}' connects to missing node '{tgt}'")
                        continue
                    if c.get("type") != ctype:
                        e.append(f"'{src}' -> '{tgt}': input type '{c.get('type')}' does not match '{ctype}'")
                    if not isinstance(c.get("index"), int) or c["index"] < 0:
                        e.append(f"'{src}' -> '{tgt}': input index must be a non-negative integer")
                    if ctype == "main":
                        incoming[tgt].add(src)
                        used_outputs[src].add(idx)
                    else:
                        sub_node_sources.add(src)
                        incoming[tgt].add(src)

    for name, n in by_name.items():
        if n["type"] in TRIGGER_TYPES or n["type"] == "n8n-nodes-base.stickyNote":
            continue
        if not incoming[name] and name not in sub_node_sources:
            e.append(f"node not connected: '{name}'")

    for name, n in by_name.items():
        on_error = n.get("onError")
        if on_error == "continueErrorOutput" and 1 not in used_outputs[name] and not _error_output_beyond(n, used_outputs[name]):
            e.append(f"'{name}' has an error output that is not connected")
        if n["type"] in EXTERNAL_TYPES:
            handled = on_error in {"continueErrorOutput", "continueRegularOutput"} or n.get("retryOnFail") is True
            if not handled:
                e.append(f"'{name}' calls an external service without error handling (set onError or retryOnFail)")
    return r


def _error_output_beyond(node: dict, used: set[int]) -> bool:
    """Switch/If nodes put the error output after their regular outputs; accept any index past the first."""
    return node["type"] in {"n8n-nodes-base.switch", "n8n-nodes-base.if"} and any(i >= 1 for i in used)


def check_readme_credentials(reports: list[Report], readme: Path) -> list[str]:
    text = readme.read_text(encoding="utf-8")
    needed = set().union(*(r.credentials for r in reports)) if reports else set()
    return [f"README does not document credential '{c}'" for c in sorted(needed) if f"`{c}`" not in text]


def main(argv: list[str]) -> int:
    paths = [Path(a) for a in argv] or sorted((ROOT / "workflows").glob("*.json"))
    reports = []
    for p in paths:
        try:
            wf = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            reports.append(Report(str(p), [f"cannot read JSON: {exc}"]))
            continue
        reports.append(validate_workflow(wf, str(p)))
    failed = False
    for r in reports:
        n = Path(r.path).name
        print(("ok   " if r.ok else "FAIL ") + n + "".join(f"\n     - {x}" for x in r.errors))
        failed |= not r.ok
    if not argv:
        doc_errs = check_readme_credentials(reports, ROOT / "README.md")
        for x in doc_errs:
            print(f"FAIL README.md\n     - {x}")
        failed |= bool(doc_errs)
    print(f"{sum(r.ok for r in reports)}/{len(reports)} workflows valid")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
