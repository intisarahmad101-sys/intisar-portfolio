import copy
import json
from pathlib import Path

import pytest

import validate

ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = sorted((ROOT / "workflows").glob("*.json"))


def minimal():
    return {
        "name": "t",
        "settings": {"executionOrder": "v1"},
        "nodes": [
            {"id": "00000000-0000-4000-8000-000000000001", "name": "Hook", "type": "n8n-nodes-base.webhook",
             "typeVersion": 2, "position": [0, 0], "parameters": {"path": "x"}},
            {"id": "00000000-0000-4000-8000-000000000002", "name": "Call API", "type": "n8n-nodes-base.httpRequest",
             "typeVersion": 4.2, "position": [200, 0], "parameters": {"url": "https://api.example.com"},
             "retryOnFail": True, "credentials": {"httpHeaderAuth": {"name": "API key"}}},
        ],
        "connections": {"Hook": {"main": [[{"node": "Call API", "type": "main", "index": 0}]]}},
    }


def errors(wf):
    return validate.validate_workflow(wf).errors


def test_minimal_workflow_is_valid():
    assert errors(minimal()) == []


@pytest.mark.parametrize("path", WORKFLOWS, ids=lambda p: p.name)
def test_shipped_workflow_passes(path):
    report = validate.validate_workflow(json.loads(path.read_text()), str(path))
    assert report.errors == []
    assert report.credentials, "every shipped workflow uses at least one credential"


def test_pack_has_five_workflows_plus_error_handler():
    names = [p.name for p in WORKFLOWS]
    assert len(names) == 6 and names[0] == "00-error-handler.json"


def test_readme_documents_every_credential():
    reports = [validate.validate_workflow(json.loads(p.read_text())) for p in WORKFLOWS]
    assert validate.check_readme_credentials(reports, ROOT / "README.md") == []


def test_cli_exit_code(capsys):
    assert validate.main([]) == 0
    assert "6/6 workflows valid" in capsys.readouterr().out


def test_cli_fails_on_bad_json(tmp_path):
    bad = tmp_path / "bad.json"
    bad.write_text("{not json")
    assert validate.main([str(bad)]) == 1


@pytest.mark.parametrize("mutate, expected", [
    (lambda w: w.pop("connections"), "top-level 'connections'"),
    (lambda w: w.update(settings={}), "executionOrder"),
    (lambda w: w.update(pinData={"Hook": [{"json": {"email": "a@b.co"}}]}), "pinData"),
    (lambda w: w["nodes"][1].update(name="Hook"), "duplicate node name"),
    (lambda w: w["nodes"][1].update(id=w["nodes"][0]["id"]), "duplicate node id"),
    (lambda w: w["nodes"][1].update(id="abc"), "not a UUID"),
    (lambda w: w["nodes"][1].update(type="community.thing"), "unknown node package"),
    (lambda w: w["nodes"][1].pop("typeVersion"), "typeVersion"),
    (lambda w: w["nodes"][1].update(position=[1]), "position"),
    (lambda w: w["nodes"][0].update(type="n8n-nodes-base.set"), "no trigger node"),
    (lambda w: w["connections"]["Hook"]["main"][0][0].update(node="Ghost"), "missing node 'Ghost'"),
    (lambda w: w["connections"].update(Ghost={"main": [[]]}), "connection from missing node"),
    (lambda w: w["connections"]["Hook"]["main"][0][0].update(type="ai_tool"), "does not match"),
    (lambda w: w["connections"]["Hook"].update(weird=[[]]), "unknown connection type"),
    (lambda w: w.update(connections={}), "node not connected: 'Call API'"),
    (lambda w: w["nodes"][1].pop("retryOnFail"), "without error handling"),
    (lambda w: w["nodes"][1].update(onError="continueErrorOutput"), "error output that is not connected"),
    (lambda w: w["nodes"][1]["credentials"].update(httpHeaderAuth={"name": "k", "data": {"value": "x"}}), "inline data"),
    (lambda w: w["nodes"][1]["credentials"].update(httpHeaderAuth="k"), "reference a stored credential"),
])
def test_structural_errors_are_reported(mutate, expected):
    wf = minimal()
    mutate(wf)
    assert any(expected in e for e in errors(wf)), errors(wf)


SECRETS = {
    "OpenAI-style API key": "sk-proj-" + "a1B2c3D4" * 4,
    "Slack token": "xoxb-1234567890-abcdefghij",
    "Slack incoming webhook URL": "https://hooks.slack.com/services/T000/B000/XXXX",
    "AWS access key": "AKIA" + "ABCDEFGHIJKLMNOP",
    "GitHub token": "ghp_" + "a" * 36,
    "Stripe secret key": "sk_live_" + "a" * 24,
    "HubSpot private app token": "pat-na1-" + "0123abcd-" * 3,
    "JSON web token": "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U",
    "literal bearer token": "Bearer abcdefghijklmnopqrstuvwxyz",
    "credentials in URL": "https://admin:hunter2@db.example.com/x",
    "private key block": "-----BEGIN RSA PRIVATE KEY-----",
}


@pytest.mark.parametrize("label, value", SECRETS.items(), ids=list(SECRETS))
def test_hard_coded_secrets_are_caught(label, value):
    wf = minimal()
    wf["nodes"][1]["parameters"]["jsonBody"] = f"{{\"note\": \"{value}\"}}"
    assert any(f"hard-coded {label}" in e for e in errors(wf)), errors(wf)


def test_literal_auth_header_is_caught_but_expression_is_allowed():
    wf = minimal()
    headers = wf["nodes"][1]["parameters"]["headerParameters"] = {"parameters": [{"name": "Authorization", "value": "token123"}]}
    assert any("literal 'Authorization' header" in e for e in errors(wf))
    headers["parameters"][0]["value"] = "={{ $json.token }}"
    assert errors(wf) == []


def test_sensitive_field_names_need_expressions():
    wf = minimal()
    wf["nodes"][1]["parameters"]["options"] = {"apiKey": "plain-value"}
    assert any("sensitive field" in e for e in errors(wf))
    wf["nodes"][1]["parameters"]["options"] = {"apiKey": "={{ $env.API_KEY }}"}
    assert errors(wf) == []


def test_sub_nodes_count_as_connected():
    wf = minimal()
    wf["nodes"].append({"id": "00000000-0000-4000-8000-000000000003", "name": "Model",
                        "type": "@n8n/n8n-nodes-langchain.lmChatOpenAi", "typeVersion": 1.2,
                        "position": [0, 200], "parameters": {}})
    wf["connections"]["Model"] = {"ai_languageModel": [[{"node": "Call API", "type": "ai_languageModel", "index": 0}]]}
    assert errors(wf) == []


def test_error_branch_on_shipped_llm_node_is_wired():
    wf = json.loads((ROOT / "workflows" / "04-inbound-email-triage-llm.json").read_text())
    broken = copy.deepcopy(wf)
    broken["connections"]["Classify with LLM"]["main"] = broken["connections"]["Classify with LLM"]["main"][:1]
    assert any("Classify with LLM" in e and "not connected" in e for e in errors(broken))
