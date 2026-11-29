# Clinic Booking Platform

Online appointment booking for a multi-doctor clinic: patients book and cancel online, the front desk runs the day from a dashboard. FastAPI + PostgreSQL backend, Next.js frontend, JWT auth, Docker Compose.

| Book (patient) | Front desk dashboard (admin) |
|---|---|
| ![Booking page](docs/book.png) | ![Admin dashboard](docs/admin.png) |

*Harbour Clinic is a fictional clinic; doctors and patients are sample data.*

## Features

- **Patients:** register/login, browse doctors, see only genuinely free slots for a day, book with a reason, view and cancel their own appointments (online cancellation closes 2 hours before the visit).
- **Front desk:** day view of every appointment, mark completed / no-show / cancelled, KPIs for bookings, no-shows, expected revenue and chair utilisation.
- **Role-based access:** JWT bearer tokens carry the role; admin routes return 403 for patients; patients can't see or cancel other people's bookings.
- Every error message says what to do next ("That time is no longer available. Pick another slot from the list.").

## Engineering decisions

| Decision | Why |
|---|---|
| Partial unique index `(doctor_id, start_at) WHERE status <> 'cancelled'` | the **database** rejects double bookings even when two requests race for the last slot; cancelled slots can be re-booked |
| Timestamps stored in UTC, slots generated in the clinic's time zone (`CLINIC_TZ`) | correct for clinics outside the server's zone and across DST |
| scrypt password hashing from the standard library, constant-time compare | strong KDF without native build dependencies |
| SQLAlchemy 2.0 typed models | same code runs on PostgreSQL in production and SQLite in tests |
| Next.js `output: "standalone"` | small runtime image (no `node_modules` copy) |

## Run

```bash
cp .env.example .env        # set JWT_SECRET and ADMIN_PASSWORD
docker compose up --build
# web: http://localhost:3000   api docs: http://localhost:8000/docs
```

Local development without Docker:

```bash
cd backend && pip install -r requirements.txt -r requirements-dev.txt && uvicorn app.main:app --reload
cd frontend && npm install && npm run dev
```

## Tests

```bash
cd backend && pytest -q        # 8 API tests: auth, slots, double booking, cancellation, permissions, stats
cd frontend && npx tsc --noEmit && npm run build
```

The booking flow and dashboard were also checked end to end in a real browser against PostgreSQL 16.

## API

| Method | Path | Who |
|---|---|---|
| POST | `/auth/register`, `/auth/login` | anyone |
| GET | `/doctors`, `/doctors/{id}/slots?day=YYYY-MM-DD` | anyone |
| POST | `/appointments` | patient |
| GET | `/appointments/me` | patient |
| POST | `/appointments/{id}/cancel` | owner or admin |
| GET | `/admin/appointments?day=`, `/admin/stats?day=` | admin |
| PATCH | `/admin/appointments/{id}` | admin |
