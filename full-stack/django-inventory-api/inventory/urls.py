from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register("warehouses", views.WarehouseViewSet)
router.register("products", views.ProductViewSet, basename="product")
router.register("stock", views.StockLevelViewSet)
router.register("movements", views.MovementViewSet)

urlpatterns = [
    path("", include(router.urls)),
    path("reports/low-stock/", views.low_stock),
    path("reports/valuation/", views.valuation),
]
