import 'package:flutter/foundation.dart';

import 'logic.dart';
import 'models.dart';

/// Source of orders. Swap [DemoOrderRepository] for an HTTP or WebSocket
/// implementation without touching the UI.
abstract class OrderRepository extends ChangeNotifier {
  List<Order> get orders;
  Order? byId(String id);

  /// Moves an order to its next status (driven by the kitchen and courier apps in production).
  void advance(String id);

  /// Cancels an order if it hasn't been started. Returns false when it is too late.
  bool cancel(String id);
}

class DemoOrderRepository extends OrderRepository {
  DemoOrderRepository({DateTime Function()? clock, List<Order>? seed})
    : _clock = clock ?? DateTime.now,
      _orders = [...?seed] {
    if (seed == null) _orders.addAll(demoOrders(_clock()));
  }

  final DateTime Function() _clock;
  final List<Order> _orders;

  @override
  List<Order> get orders => List.unmodifiable(sortOrders(_orders));

  @override
  Order? byId(String id) {
    for (final o in _orders) {
      if (o.id == id) return o;
    }
    return null;
  }

  void _replace(Order updated) {
    final i = _orders.indexWhere((o) => o.id == updated.id);
    _orders[i] = updated;
    notifyListeners();
  }

  @override
  void advance(String id) {
    final order = byId(id);
    if (order == null) return;
    final next = nextStatus(order.status);
    if (next == null) return;
    _replace(
      order.copyWith(
        history: [...order.history, StatusEvent(next, _clock())],
        courierName: next == OrderStatus.outForDelivery ? (order.courierName ?? 'Sam Ortiz') : null,
      ),
    );
  }

  @override
  bool cancel(String id) {
    final order = byId(id);
    if (order == null || !canCancel(order)) return false;
    _replace(order.copyWith(history: [...order.history, StatusEvent(OrderStatus.cancelled, _clock())]));
    return true;
  }
}

/// Demo data for Kettle & Crumb Bakery, a fictional business.
List<Order> demoOrders(DateTime now) {
  DateTime ago(int minutes) => now.subtract(Duration(minutes: minutes));
  DateTime inMin(int minutes) => now.add(Duration(minutes: minutes));
  return [
    Order(
      id: 'KC-1042',
      customerName: 'Maya Chen',
      address: '22 Linden Street, Apt 4B',
      items: const [
        OrderItem(name: 'Sourdough loaf', quantity: 1, unitPriceCents: 750),
        OrderItem(name: 'Almond croissant', quantity: 2, unitPriceCents: 425),
        OrderItem(name: 'Flat white', quantity: 2, unitPriceCents: 450),
      ],
      placedAt: ago(18),
      estimatedDelivery: inMin(14),
      courierName: 'Sam Ortiz',
      history: [
        StatusEvent(OrderStatus.placed, ago(18)),
        StatusEvent(OrderStatus.preparing, ago(15)),
        StatusEvent(OrderStatus.outForDelivery, ago(4)),
      ],
      note: 'Leave with the concierge',
    ),
    Order(
      id: 'KC-1043',
      customerName: 'Daniel Brooks',
      address: '8 Harbor View Road',
      items: const [
        OrderItem(name: 'Cinnamon roll box (6)', quantity: 1, unitPriceCents: 1800),
        OrderItem(name: 'Cold brew', quantity: 1, unitPriceCents: 500),
      ],
      placedAt: ago(6),
      estimatedDelivery: inMin(32),
      history: [StatusEvent(OrderStatus.placed, ago(6)), StatusEvent(OrderStatus.preparing, ago(2))],
    ),
    Order(
      id: 'KC-1044',
      customerName: 'Priya Raman',
      address: '140 Maple Avenue',
      items: const [
        OrderItem(name: 'Celebration cake (8")', quantity: 1, unitPriceCents: 4200),
        OrderItem(name: 'Birthday candles', quantity: 1, unitPriceCents: 300),
      ],
      placedAt: ago(1),
      estimatedDelivery: inMin(55),
      history: [StatusEvent(OrderStatus.placed, ago(1))],
      note: 'Write "Happy 30th, Leo" on the cake',
    ),
    Order(
      id: 'KC-1039',
      customerName: 'Maya Chen',
      address: '22 Linden Street, Apt 4B',
      items: const [OrderItem(name: 'Seeded rye loaf', quantity: 1, unitPriceCents: 800)],
      placedAt: ago(60 * 26),
      estimatedDelivery: ago(60 * 26 - 35),
      courierName: 'Ana Silva',
      history: [
        StatusEvent(OrderStatus.placed, ago(60 * 26)),
        StatusEvent(OrderStatus.preparing, ago(60 * 26 - 5)),
        StatusEvent(OrderStatus.outForDelivery, ago(60 * 26 - 20)),
        StatusEvent(OrderStatus.delivered, ago(60 * 26 - 33)),
      ],
    ),
    Order(
      id: 'KC-1037',
      customerName: 'Tom Walsh',
      address: '3 Mill Lane',
      items: const [OrderItem(name: 'Baguette', quantity: 2, unitPriceCents: 350)],
      placedAt: ago(60 * 50),
      estimatedDelivery: ago(60 * 50 - 30),
      history: [StatusEvent(OrderStatus.placed, ago(60 * 50)), StatusEvent(OrderStatus.cancelled, ago(60 * 50 - 3))],
    ),
  ];
}
