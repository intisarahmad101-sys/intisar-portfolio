"""Stock changes go through one function so every quantity change is locked, validated and audited."""
from django.db import transaction
from django.db.models import F

from .models import StockLevel, StockMovement


class StockError(ValueError):
    pass


def _locked_level(product, warehouse) -> StockLevel:
    level, _ = StockLevel.objects.get_or_create(product=product, warehouse=warehouse)
    # SELECT ... FOR UPDATE on MySQL/PostgreSQL: concurrent issues of the same item queue up
    return StockLevel.objects.select_for_update().get(pk=level.pk)


def _apply(level: StockLevel, delta: int) -> None:
    if level.quantity + delta < 0:
        raise StockError(
            f"Only {level.quantity} {level.product.unit} of {level.product.sku} in {level.warehouse.code}; "
            f"cannot remove {-delta}."
        )
    StockLevel.objects.filter(pk=level.pk).update(quantity=F("quantity") + delta)


@transaction.atomic
def record_movement(*, product, warehouse, kind, quantity, user, reference="", to_warehouse=None) -> StockMovement:
    K = StockMovement.Kind
    if kind != K.ADJUST and quantity <= 0:
        raise StockError("Quantity must be greater than zero.")
    if kind == K.ADJUST and quantity == 0:
        raise StockError("An adjustment of 0 changes nothing.")
    if kind == K.TRANSFER:
        if to_warehouse is None:
            raise StockError("A transfer needs a destination warehouse (to_warehouse).")
        if to_warehouse == warehouse:
            raise StockError("Source and destination warehouse are the same.")
    elif to_warehouse is not None:
        raise StockError("to_warehouse is only used for transfers.")
    if not product.is_active and kind in (K.RECEIVE, K.TRANSFER):
        raise StockError(f"{product.sku} is discontinued; it can only be issued or adjusted.")

    # lock rows in a stable order (by warehouse id) so two opposite transfers cannot deadlock
    targets = [warehouse] + ([to_warehouse] if to_warehouse else [])
    levels = {w.pk: _locked_level(product, w) for w in sorted(targets, key=lambda w: w.pk)}
    src = levels[warehouse.pk]

    if kind == K.RECEIVE:
        _apply(src, quantity)
    elif kind == K.ISSUE:
        _apply(src, -quantity)
    elif kind == K.ADJUST:
        _apply(src, quantity)
    else:
        _apply(src, -quantity)
        _apply(levels[to_warehouse.pk], quantity)

    return StockMovement.objects.create(product=product, warehouse=warehouse, to_warehouse=to_warehouse, kind=kind,
                                        quantity=quantity, reference=reference, created_by=user)
