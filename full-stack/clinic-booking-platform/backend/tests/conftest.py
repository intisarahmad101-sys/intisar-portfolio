import os
import sys
from pathlib import Path

os.environ["DATABASE_URL"] = "sqlite:///./test_clinic.db"
os.environ["ADMIN_PASSWORD"] = "admin-pass-123"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client():
    from app.db import Base, engine
    from app.main import app
    Base.metadata.drop_all(engine)
    with TestClient(app) as c:
        yield c
    Base.metadata.drop_all(engine)


def register(client, email="ayesha@example.com"):
    r = client.post("/auth/register", json={"email": email, "full_name": "Ayesha Khan",
                                             "phone": "+971 50 555 0111", "password": "s3cure-pass"})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def admin(client):
    r = client.post("/auth/login", data={"username": "admin@clinic.example", "password": "admin-pass-123"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}
