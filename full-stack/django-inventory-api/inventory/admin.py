from django.contrib import admin

from .models import Product, StockLevel, StockMovement, Warehouse


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ["sku", "name", "unit_cost", "reorder_level", "is_active"]
    search_fields = ["sku", "name"]


@admin.register(StockMovement)
class MovementAdmin(admin.ModelAdmin):
    list_display = ["created_at", "kind", "product", "warehouse", "to_warehouse", "quantity", "reference", "created_by"]
    list_filter = ["kind", "warehouse"]

    def has_change_permission(self, request, obj=None):
        return False  # audit trail is append-only


admin.site.register(Warehouse)
admin.site.register(StockLevel)
