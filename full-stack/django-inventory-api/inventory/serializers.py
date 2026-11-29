from rest_framework import serializers

from .models import Product, StockLevel, StockMovement, Warehouse


class WarehouseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Warehouse
        fields = ["id", "code", "name", "city"]


class ProductSerializer(serializers.ModelSerializer):
    on_hand = serializers.IntegerField(read_only=True)

    class Meta:
        model = Product
        fields = ["id", "sku", "name", "unit", "unit_cost", "reorder_level", "is_active", "on_hand"]


class StockLevelSerializer(serializers.ModelSerializer):
    sku = serializers.CharField(source="product.sku")
    warehouse = serializers.CharField(source="warehouse.code")

    class Meta:
        model = StockLevel
        fields = ["sku", "warehouse", "quantity"]


class MovementSerializer(serializers.ModelSerializer):
    product = serializers.SlugRelatedField(slug_field="sku", queryset=Product.objects.all())
    warehouse = serializers.SlugRelatedField(slug_field="code", queryset=Warehouse.objects.all())
    to_warehouse = serializers.SlugRelatedField(slug_field="code", queryset=Warehouse.objects.all(),
                                                required=False, allow_null=True)
    created_by = serializers.CharField(source="created_by.username", read_only=True)

    class Meta:
        model = StockMovement
        fields = ["id", "product", "warehouse", "to_warehouse", "kind", "quantity", "reference", "created_by",
                  "created_at"]
        read_only_fields = ["created_at"]
