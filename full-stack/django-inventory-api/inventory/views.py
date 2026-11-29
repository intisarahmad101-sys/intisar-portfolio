from decimal import Decimal

from django.db.models import DecimalField, ExpressionWrapper, F, Sum, Value
from django.db.models.functions import Coalesce
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import api_view
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from .models import Product, StockLevel, StockMovement, Warehouse
from .serializers import MovementSerializer, ProductSerializer, StockLevelSerializer, WarehouseSerializer
from .services import StockError, record_movement


def products_with_stock():
    return Product.objects.annotate(on_hand=Coalesce(Sum("levels__quantity"), 0))


class WarehouseViewSet(viewsets.ModelViewSet):
    queryset = Warehouse.objects.order_by("code")
    serializer_class = WarehouseSerializer
    search_fields = ["code", "name", "city"]


class ProductViewSet(viewsets.ModelViewSet):
    serializer_class = ProductSerializer
    filterset_fields = ["is_active", "unit"]
    search_fields = ["sku", "name"]
    ordering_fields = ["sku", "name", "unit_cost", "on_hand"]

    def get_queryset(self):
        return products_with_stock()

    def destroy(self, request, *args, **kwargs):
        product = self.get_object()
        if product.movements.exists():
            product.is_active = False
            product.save(update_fields=["is_active"])
            return Response({"detail": f"{product.sku} has stock history, so it was marked inactive instead of deleted."},
                            status=status.HTTP_200_OK)
        return super().destroy(request, *args, **kwargs)


class StockLevelViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = StockLevel.objects.select_related("product", "warehouse").order_by("product__sku", "warehouse__code")
    serializer_class = StockLevelSerializer
    filterset_fields = {"warehouse__code": ["exact"], "product__sku": ["exact"], "quantity": ["lte", "gte"]}


class MovementViewSet(mixins.CreateModelMixin, viewsets.ReadOnlyModelViewSet):
    """Movements are append-only: mistakes are corrected with an adjustment, never edited away."""

    queryset = StockMovement.objects.select_related("product", "warehouse", "to_warehouse", "created_by")
    serializer_class = MovementSerializer
    filterset_fields = {"kind": ["exact"], "product__sku": ["exact"], "warehouse__code": ["exact"],
                        "created_at": ["date__gte", "date__lte"]}

    def perform_create(self, serializer):
        data = serializer.validated_data
        try:
            serializer.instance = record_movement(user=self.request.user, **data)
        except StockError as exc:
            raise ValidationError({"detail": str(exc)}) from exc


@api_view(["GET"])
def low_stock(request):
    rows = (products_with_stock().filter(is_active=True, on_hand__lte=F("reorder_level"))
            .order_by("on_hand").values("sku", "name", "on_hand", "reorder_level"))
    return Response([{**r, "suggested_order": max(r["reorder_level"] * 2 - r["on_hand"], 0)} for r in rows])


@api_view(["GET"])
def valuation(request):
    value = ExpressionWrapper(F("quantity") * F("product__unit_cost"),
                              output_field=DecimalField(max_digits=16, decimal_places=2))
    per_wh = (StockLevel.objects.values(code=F("warehouse__code"))
              .annotate(units=Sum("quantity"), value=Coalesce(Sum(value), Value(Decimal("0"))))
              .order_by("code"))
    rows = list(per_wh)
    return Response({"warehouses": rows, "total_value": sum((r["value"] for r in rows), Decimal("0"))})
