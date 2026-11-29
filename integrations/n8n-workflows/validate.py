"""Structural check for exported n8n workflows: unique ids/names, valid connections, known node types."""
import json
import sys
from pathlib import Path

KNOWN = {"n8n-nodes-base.webhook", "n8n-nodes-base.set", "n8n-nodes-base.if", "n8n-nodes-base.httpRequest",
         "n8n-nodes-base.respondToWebhook", "n8n-nodes-base.scheduleTrigger", "n8n-nodes-base.code"}
TRIGGERS = {"n8n-nodes-base.webhook", "n8n-nodes-base.scheduleTrigger"}

failed = False
for path in sorted(Path(__file__).parent.glob("*.json")):
    wf = json.loads(path.read_text())
    names = [n["name"] for n in wf["nodes"]]
    errs = []
    if len(set(names)) != len(names):
        errs.append("duplicate node names")
    if len({n["id"] for n in wf["nodes"]}) != len(names):
        errs.append("duplicate node ids")
    errs += [f"unknown node type {n['type']}" for n in wf["nodes"] if n["type"] not in KNOWN]
    if not any(n["type"] in TRIGGERS for n in wf["nodes"]):
        errs.append("no trigger node")
    targets = set()
    for src, outs in wf["connections"].items():
        if src not in names:
            errs.append(f"connection from missing node {src}")
        for branch in outs["main"]:
            for c in branch:
                targets.add(c["node"])
                if c["node"] not in names:
                    errs.append(f"connection to missing node {c['node']}")
    orphans = [n["name"] for n in wf["nodes"] if n["type"] not in TRIGGERS and n["name"] not in targets]
    errs += [f"node not connected: {o}" for o in orphans]
    print(("FAIL " if errs else "ok   ") + f"{path.name} ({len(names)} nodes)" + ("".join(f"\n     - {e}" for e in errs)))
    failed |= bool(errs)
sys.exit(1 if failed else 0)
