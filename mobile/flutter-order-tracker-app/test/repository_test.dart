import 'package:flutter_test/flutter_test.dart';
import 'package:order_tracker/src/models.dart';
import 'package:order_tracker/src/repository.dart';

void main() {
  final now = DateTime(2027, 3, 2, 12, 0);
  DemoOrderRepository repo() => DemoOrderRepository(clock: () => now);

  test('demo data has active and finished orders, active first', () {
    final orders = repo().orders;
    expect(orders, hasLength(5));
    expect(orders.first.id, 'KC-1042'); // soonest delivery
    expect(orders.where((o) => o.status.isActive), hasLength(3));
    expect(orders.last.status, OrderStatus.cancelled);
  });

  test('advance walks the delivery path, assigns a courier and notifies listeners', () {
    final r = repo();
    var notified = 0;
    r.addListener(() => notified++);
    r.advance('KC-1044');
    expect(r.byId('KC-1044')!.status, OrderStatus.preparing);
    r.advance('KC-1044');
    expect(r.byId('KC-1044')!.status, OrderStatus.outForDelivery);
    expect(r.byId('KC-1044')!.courierName, isNotNull);
    r.advance('KC-1044');
    r.advance('KC-1044'); // already delivered: no change
    expect(r.byId('KC-1044')!.status, OrderStatus.delivered);
    expect(r.byId('KC-1044')!.history.last.at, now);
    expect(notified, 3);
    r.advance('missing');
    expect(notified, 3);
  });

  test('cancel works only before preparation starts', () {
    final r = repo();
    expect(r.cancel('KC-1044'), isTrue);
    expect(r.byId('KC-1044')!.status, OrderStatus.cancelled);
    expect(r.cancel('KC-1043'), isFalse); // being prepared
    expect(r.cancel('missing'), isFalse);
  });

  test('accepts injected seed data', () {
    expect(DemoOrderRepository(seed: const []).orders, isEmpty);
  });
}
