from fastapi.testclient import TestClient

from app.main import app


def test_health_and_sample_docs_loaded():
    with TestClient(app) as c:
        r = c.get("/health")
        assert r.status_code == 200 and r.json()["chunks"] >= 2


def test_ask_returns_cited_answer():
    with TestClient(app) as c:
        r = c.post("/ask", json={"question": "How much is the diagnostic fee?"})
        body = r.json()
        assert r.status_code == 200
        assert "$89" in body["answer"] and "[1]" in body["answer"]
        assert body["sources"][0]["doc"] == "hvac-service-policy.md"


def test_ingest_text_file_then_query():
    with TestClient(app) as c:
        r = c.post("/ingest", files={"file": ("returns.md", b"Refunds are issued within 14 days of a return request.", "text/markdown")})
        assert r.status_code == 200 and r.json()["chunks_added"] == 1
        assert "14 days" in c.post("/ask", json={"question": "How fast are refunds issued?"}).json()["answer"]


def test_rejects_unsupported_file():
    with TestClient(app) as c:
        r = c.post("/ingest", files={"file": ("image.png", b"\x89PNG", "image/png")})
        assert r.status_code == 415 and ".pdf" in r.json()["detail"]
