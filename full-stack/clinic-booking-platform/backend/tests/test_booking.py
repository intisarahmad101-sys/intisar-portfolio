from datetime import date, timedelta

from conftest import admin, register


def next_weekday(offset=1):
    d = date.today() + timedelta(days=offset)
    return d + timedelta(days=1) if d.weekday() == 6 else d


def first_slot(client, doctor_id=1, day=None):
    day = day or next_weekday()
    slots = client.get(f"/doctors/{doctor_id}/slots", params={"day": day.isoformat()}).json()["slots"]
    return day, slots


def test_register_login_and_me(client):
    h = register(client)
    assert client.get("/auth/me", headers=h).json()["role"] == "patient"
    assert client.post("/auth/login", data={"username": "ayesha@example.com", "password": "wrong"}).status_code == 401
    assert client.post("/auth/register", json={"email": "ayesha@example.com", "full_name": "X Y",
                                                "phone": "+971500000000", "password": "abcdefgh"}).status_code == 409


def test_slots_cover_opening_hours(client):
    _, slots = first_slot(client, doctor_id=1)  # 20-minute slots, 09:00-17:00
    assert len(slots) == 24
    assert slots[0].endswith("09:00:00+04:00")


def test_sunday_closed(client):
    d = date.today() + timedelta(days=(6 - date.today().weekday()) % 7 or 7)
    assert first_slot(client, day=d)[1] == []


def test_book_then_slot_disappears_and_no_double_booking(client):
    h1, h2 = register(client), register(client, "bilal@example.com")
    day, slots = first_slot(client)
    r = client.post("/appointments", json={"doctor_id": 1, "start_at": slots[0], "reason": "Check-up"}, headers=h1)
    assert r.status_code == 201, r.text
    assert r.json()["doctor"]["name"] == "Dr. Sara Malik"
    assert r.json()["start_at"].replace("Z", "+00:00").endswith("+00:00")  # stored and returned in UTC
    assert slots[0] not in first_slot(client, day=day)[1]
    clash = client.post("/appointments", json={"doctor_id": 1, "start_at": slots[0]}, headers=h2)
    assert clash.status_code == 409


def test_booking_requires_login_and_valid_slot(client):
    _, slots = first_slot(client)
    assert client.post("/appointments", json={"doctor_id": 1, "start_at": slots[0]}).status_code == 401
    h = register(client)
    odd = slots[0].replace("09:00", "09:07")
    assert client.post("/appointments", json={"doctor_id": 1, "start_at": odd}, headers=h).status_code == 409


def test_cancel_frees_slot(client):
    h = register(client)
    day, slots = first_slot(client)
    appt = client.post("/appointments", json={"doctor_id": 1, "start_at": slots[3]}, headers=h).json()
    assert client.post(f"/appointments/{appt['id']}/cancel", headers=h).json()["status"] == "cancelled"
    assert slots[3] in first_slot(client, day=day)[1]
    # the freed slot can be booked again (partial unique index ignores cancelled rows)
    assert client.post("/appointments", json={"doctor_id": 1, "start_at": slots[3]}, headers=h).status_code == 201


def test_patient_cannot_see_admin_or_others(client):
    h1, h2 = register(client), register(client, "bilal@example.com")
    _, slots = first_slot(client)
    appt = client.post("/appointments", json={"doctor_id": 1, "start_at": slots[0]}, headers=h1).json()
    assert client.post(f"/appointments/{appt['id']}/cancel", headers=h2).status_code == 404
    assert client.get("/admin/stats", headers=h1).status_code == 403


def test_admin_dashboard_stats(client):
    h, a = register(client), admin(client)
    day, slots = first_slot(client, doctor_id=2)  # dermatology, fee 300
    ids = [client.post("/appointments", json={"doctor_id": 2, "start_at": s}, headers=h).json()["id"] for s in slots[:3]]
    client.patch(f"/admin/appointments/{ids[0]}", json={"status": "completed"}, headers=a)
    client.patch(f"/admin/appointments/{ids[1]}", json={"status": "no_show"}, headers=a)
    stats = client.get("/admin/stats", params={"day": day.isoformat()}, headers=a).json()
    assert (stats["booked"], stats["completed"], stats["no_show"]) == (1, 1, 1)
    assert stats["expected_revenue"] == 600
    assert stats["utilisation_pct"] > 0
    rows = client.get("/admin/appointments", params={"day": day.isoformat()}, headers=a).json()
    assert [r["patient"]["full_name"] for r in rows] == ["Ayesha Khan"] * 3
