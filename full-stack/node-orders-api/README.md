# Node.js Orders API

Checkout and order management for an online store: Express 5, MongoDB with Mongoose, and Firebase Authentication. Built to be safe under real traffic: no overselling, no double charges on retry, no trusting prices from the browser.

```mermaid
sequenceDiagram
  participant App as Web / mobile app
  participant FB as Firebase Auth
  participant API as Orders API
  participant DB as MongoDB
  App->>FB: sign in (email, Google, phone)
  FB-->>App: ID token
  App->>API: POST /orders (Bearer token, Idempotency-Key)
  API->>FB: verifyIdToken (firebase-admin)
  API->>DB: atomic stock check-and-decrement per line
  API->>DB: create order (catalogue prices + 5% VAT)
  API-->>App: 201 order
```

## Features

- **Firebase Authentication:** the app signs in with the Firebase SDK; the API verifies the ID token with `firebase-admin` (revocation checked). Admins are users with the custom claim `{ admin: true }`.
- **No overselling:** each line is reserved with one atomic `findOneAndUpdate({ stock: { $gte: qty } }, { $inc })`. If any line fails, earlier lines are released and the response says how many are left. Four simultaneous buyers of the last 2 mugs: exactly 2 succeed (covered by a test).
- **Safe retries:** an `Idempotency-Key` header returns the original order instead of creating a duplicate, backed by a unique partial index.
- **Server-side pricing:** clients send only SKU and quantity; prices come from the catalogue, in minor units (fils) to avoid float rounding, with 5% UAE VAT.
- **Order lifecycle:** `pending → paid → fulfilled → refunded`, `pending → cancelled`; illegal moves return 409 with the allowed next states. Every change is recorded in `history`. Cancelling restocks exactly once, even on a double click.
- **Admin summary:** MongoDB aggregation for revenue per day (Asia/Dubai), orders by status and top products.
- **Hardening:** helmet headers, rate limiting, 100 kB body limit, field-level validation errors (zod), graceful shutdown.

## Endpoints

| Method | Path | Who |
|---|---|---|
| GET | `/products` | public |
| POST | `/orders` | signed-in customer |
| GET | `/orders`, `/orders/:id` | owner (admin: `?all=true`) |
| POST | `/orders/:id/cancel` | owner, while pending |
| PATCH | `/orders/:id/status` | admin |
| GET | `/admin/summary?days=30` | admin |

## Run

```bash
cp .env.example .env    # set FIREBASE_PROJECT_ID
# put the Firebase service-account JSON at ./firebase-service-account.json (git-ignored)
docker compose up --build
docker compose exec api node src/seed.js     # sample catalogue
```

Make a user an admin once with the Admin SDK: `getAuth().setCustomUserClaims(uid, { admin: true })`.

## Tests

```bash
npm install
npm test       # 12 integration tests against an in-memory MongoDB 8.0
```

The tests inject a fake token verifier in place of Firebase, so they run offline without credentials.
