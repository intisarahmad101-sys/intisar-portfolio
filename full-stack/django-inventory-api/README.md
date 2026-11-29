# Django Inventory API

Multi-warehouse stock control for a trading or service business: receive, issue, transfer and count stock with a full audit trail, plus low-stock and valuation reports. Django 5 + Django REST Framework, MySQL in production.

## What it handles

- **Catalogue and warehouses:** products (SKU, unit cost, reorder level), any number of warehouses, search, filtering, ordering and pagination.
- **Stock movements:** `receive`, `issue`, `transfer` (between warehouses) and signed `adjust` (stock counts). Movements are **append-only**: edits and deletes return 405, and mistakes are corrected with an adjustment, so the audit trail is never rewritten.
- **Reports:** low stock with a suggested order quantity, and stock valuation per warehouse.
- **Roles:** any signed-in user can read; only staff can change stock or the catalogue. Token auth for apps and integrations, session auth for the browsable API and Django admin.

## Correctness under concurrency

All stock changes go through one service function (`inventory/services.py`):

1. Runs in a single transaction (`@transaction.atomic`).
2. Locks the affected stock rows with `SELECT ... FOR UPDATE`, in a fixed order, so two opposite transfers cannot deadlock.
3. Refuses to go below zero with a message that says what is available ("Only 5 pcs of FLT-2025 in dxb; cannot remove 6.").
4. Updates with `F("quantity") + delta`, and a database `CHECK (quantity >= 0)` constraint is the last line of defence.

A product with history is never hard-deleted; `DELETE` marks it inactive instead.

## Run

```bash
docker compose up --build                  # MySQL 8.4 + API on http://localhost:8001
docker compose exec api python manage.py createsuperuser
curl -X POST localhost:8001/api/auth/token/ -d "username=<user>&password=<password>"
```

Without Docker (SQLite):

```bash
pip install -r requirements.txt
python manage.py migrate && python manage.py createsuperuser && python manage.py runserver
```

## Endpoints

| Path | Notes |
|---|---|
| `/api/products/` | CRUD; `?search=`, `?is_active=`, `?ordering=-on_hand`; includes `on_hand` across warehouses |
| `/api/warehouses/` | CRUD |
| `/api/stock/` | per-warehouse levels; `?warehouse__code=dxb&quantity__lte=10` |
| `/api/movements/` | create and list only; filter by kind, SKU, warehouse, date range |
| `/api/reports/low-stock/` | active products at or below reorder level |
| `/api/reports/valuation/` | units and value per warehouse, total value |

## Tests

```bash
python manage.py test        # 10 API tests
DJANGO_DEBUG=0 DJANGO_SECRET_KEY=... python manage.py check --deploy
```
