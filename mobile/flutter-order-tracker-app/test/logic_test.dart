import 'package:flutter_test/flutter_test.dart';
import 'package:order_tracker/src/logic.dart';
import 'package:order_tracker/src/models.dart';

final now = DateTime(2027, 3, 2, 12, 0);

Order order({
  List<OrderItem> items = const [OrderItem(name: 'Loaf', quantity: 2, unitPriceCents: 750)],
  List<OrderStatus> statuses = const [OrderStatus.placed],
  int etaMinutes = 20,
  String id = 'KC-1',
  DateTime? placedAt,
}) => Order(
  id: id,
  customerName: 'Maya Chen',
  address: '22 Linden Street',
  items: items,
  placedAt: placedAt ?? now.subtract(const Duration(minutes: 5)),
  estimatedDelivery: now.add(Duration(minutes: etaMinutes)),
  history: [for (final s in statuses) StatusEvent(s, now)],
);

void main() {
  group('calculateTotals', () {
    test('adds delivery fee and rounded tax below the free-delivery threshold', () {
      final t = calculateTotals(order()); // 2 x 7.50
      expect(t.subtotal, 1500);
      expect(t.deliveryFee, 299);
      expect(t.tax, 120);
      expect(t.total, 1919);
    });

    test('delivery is free from \$40', () {
      final t = calculateTotals(order(items: const [OrderItem(name: 'Cake', quantity: 1, unitPriceCents: 4000)]));
      expect(t.deliveryFee, 0);
      expect(t.total, 4320);
    });

    test('rounds tax to the nearest cent', () {
      final t = calculateTotals(order(items: const [OrderItem(name: 'Roll', quantity: 1, unitPriceCents: 333)]));
      expect(t.tax, 27); // 26.64
    });
  });

  group('status rules', () {
    test('progress moves from 0 to 1 and is 0 for cancelled', () {
      expect(progressOf(OrderStatus.placed), 0);
      expect(progressOf(OrderStatus.outForDelivery), closeTo(0.667, 0.001));
      expect(progressOf(OrderStatus.delivered), 1);
      expect(progressOf(OrderStatus.cancelled), 0);
    });

    test('nextStatus follows the delivery path and stops at the end', () {
      expect(nextStatus(OrderStatus.placed), OrderStatus.preparing);
      expect(nextStatus(OrderStatus.outForDelivery), OrderStatus.delivered);
      expect(nextStatus(OrderStatus.delivered), isNull);
      expect(nextStatus(OrderStatus.cancelled), isNull);
    });

    test('only orders not yet started can be cancelled', () {
      expect(canCancel(order()), isTrue);
      expect(canCancel(order(statuses: const [OrderStatus.placed, OrderStatus.preparing])), isFalse);
    });

    test('active means placed, preparing or out for delivery', () {
      expect(OrderStatus.values.where((s) => s.isActive).toList(), [
        OrderStatus.placed,
        OrderStatus.preparing,
        OrderStatus.outForDelivery,
      ]);
    });
  });

  group('etaLabel', () {
    test('counts down, says now, then late', () {
      expect(etaLabel(order(etaMinutes: 25), now), 'Arriving in 25 min');
      expect(etaLabel(order(etaMinutes: -1), now), 'Arriving now');
      expect(etaLabel(order(etaMinutes: -7), now), 'Running 7 min late');
    });

    test('shows the time for finished orders', () {
      expect(
        etaLabel(order(statuses: const [OrderStatus.placed, OrderStatus.cancelled]), now),
        'Cancelled at 12:00 PM',
      );
      expect(
        etaLabel(
          order(
            statuses: const [
              OrderStatus.placed,
              OrderStatus.preparing,
              OrderStatus.outForDelivery,
              OrderStatus.delivered,
            ],
          ),
          now,
        ),
        'Delivered at 12:00 PM',
      );
    });
  });

  group('formatting', () {
    test('money and clock', () {
      expect(formatMoney(1919), '\$19.19');
      expect(formatMoney(5), '\$0.05');
      expect(formatClock(DateTime(2027, 1, 1, 0, 5)), '12:05 AM');
      expect(formatClock(DateTime(2027, 1, 1, 13, 30)), '1:30 PM');
    });
  });

  group('sorting and search', () {
    test('active soonest first, then finished newest first', () {
      final list = sortOrders([
        order(id: 'late', etaMinutes: 50),
        order(
          id: 'old',
          statuses: const [OrderStatus.placed, OrderStatus.cancelled],
          placedAt: now.subtract(const Duration(days: 3)),
        ),
        order(id: 'soon', etaMinutes: 5),
        order(
          id: 'recent',
          statuses: const [OrderStatus.placed, OrderStatus.cancelled],
          placedAt: now.subtract(const Duration(days: 1)),
        ),
      ]);
      expect(list.map((o) => o.id), ['soon', 'late', 'recent', 'old']);
    });

    test('matches id, customer, address and items, ignoring case', () {
      final list = [
        order(id: 'KC-1042'),
        order(
          id: 'KC-2000',
          items: const [OrderItem(name: 'Almond croissant', quantity: 1, unitPriceCents: 425)],
        ),
      ];
      expect(searchOrders(list, 'kc-1042').map((o) => o.id), ['KC-1042']);
      expect(searchOrders(list, 'CROISSANT').map((o) => o.id), ['KC-2000']);
      expect(searchOrders(list, 'linden'), hasLength(2));
      expect(searchOrders(list, '  '), hasLength(2));
      expect(searchOrders(list, 'pizza'), isEmpty);
    });
  });
}
