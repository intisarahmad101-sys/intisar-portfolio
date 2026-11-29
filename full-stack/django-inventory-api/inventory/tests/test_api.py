from decimal import Decimal

from django.contrib.auth.models import User
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from inventory.models import Product, StockLevel, Warehouse


class InventoryAPITests(APITestCase):
    def setUp(self):
        self.manager = User.objects.create_user("manager", password="pw-12345678", is_staff=True)
        self.viewer = User.objects.create_user("viewer", password="pw-12345678")
        self.dxb = Warehouse.objects.create(code="dxb", name="Dubai main")
        self.shj = Warehouse.objects.create(code="shj", name="Sharjah overflow")
        self.filter = Product.objects.create(sku="FLT-2025", name="HVAC filter 20x25", unit_cost=Decimal("12.50"),
                                             reorder_level=40)
        self.auth(self.manager)

    def auth(self, user):
        token, _ = Token.objects.get_or_create(user=user)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")

    def move(self, **body):
        return self.client.post("/api/movements/", {"product": "FLT-2025", "warehouse": "dxb", **body}, format="json")

    def qty(self, wh):
        level = StockLevel.objects.filter(product=self.filter, warehouse__code=wh).first()
        return level.quantity if level else 0

    def test_token_login(self):
        self.client.credentials()
        r = self.client.post("/api/auth/token/", {"username": "manager", "password": "pw-12345678"})
        self.assertIn("token", r.json())

    def test_receive_issue_and_on_hand(self):
        self.assertEqual(self.move(kind="receive", quantity=100, reference="PO-1001").status_code, 201)
        self.assertEqual(self.move(kind="issue", quantity=30, reference="INV-77").status_code, 201)
        self.assertEqual(self.qty("dxb"), 70)
        product = self.client.get("/api/products/", {"search": "filter"}).json()["results"][0]
        self.assertEqual(product["on_hand"], 70)

    def test_cannot_issue_more_than_on_hand(self):
        self.move(kind="receive", quantity=5)
        r = self.move(kind="issue", quantity=6)
        self.assertEqual(r.status_code, 400)
        self.assertIn("Only 5 pcs of FLT-2025 in dxb", r.json()["detail"])
        self.assertEqual(self.qty("dxb"), 5)

    def test_transfer_moves_stock_between_warehouses(self):
        self.move(kind="receive", quantity=50)
        r = self.move(kind="transfer", quantity=20, to_warehouse="shj")
        self.assertEqual(r.status_code, 201, r.content)
        self.assertEqual((self.qty("dxb"), self.qty("shj")), (30, 20))
        self.assertEqual(self.move(kind="transfer", quantity=1, to_warehouse="dxb").status_code, 400)
        self.assertEqual(self.move(kind="transfer", quantity=1).status_code, 400)

    def test_adjustment_is_signed(self):
        self.move(kind="receive", quantity=10)
        self.assertEqual(self.move(kind="adjust", quantity=-3, reference="COUNT-NOV").status_code, 201)
        self.assertEqual(self.qty("dxb"), 7)
        self.assertEqual(self.move(kind="adjust", quantity=0).status_code, 400)

    def test_movements_are_append_only(self):
        mid = self.move(kind="receive", quantity=10).json()["id"]
        self.assertEqual(self.client.patch(f"/api/movements/{mid}/", {"quantity": 1}, format="json").status_code, 405)
        self.assertEqual(self.client.delete(f"/api/movements/{mid}/").status_code, 405)

    def test_viewer_can_read_but_not_write(self):
        self.auth(self.viewer)
        self.assertEqual(self.client.get("/api/stock/").status_code, 200)
        r = self.move(kind="receive", quantity=1)
        self.assertEqual(r.status_code, 403)
        self.assertIn("Ask a manager", r.json()["detail"])

    def test_anonymous_is_rejected(self):
        self.client.credentials()
        self.assertEqual(self.client.get("/api/products/").status_code, 401)

    def test_low_stock_and_valuation_reports(self):
        self.move(kind="receive", quantity=25)
        low = self.client.get("/api/reports/low-stock/").json()
        self.assertEqual(low, [{"sku": "FLT-2025", "name": "HVAC filter 20x25", "on_hand": 25, "reorder_level": 40,
                                "suggested_order": 55}])
        val = self.client.get("/api/reports/valuation/").json()
        self.assertEqual(Decimal(str(val["total_value"])), Decimal("312.50"))

    def test_delete_with_history_deactivates(self):
        self.move(kind="receive", quantity=1)
        r = self.client.delete(f"/api/products/{self.filter.id}/")
        self.assertEqual(r.status_code, 200)
        self.filter.refresh_from_db()
        self.assertFalse(self.filter.is_active)
        self.assertEqual(self.move(kind="receive", quantity=1).status_code, 400)
