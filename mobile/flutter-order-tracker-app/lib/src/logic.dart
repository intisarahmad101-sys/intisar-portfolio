import 'models.dart';

/// The normal path an order follows. Cancelled is a side exit.
const deliverySteps = [OrderStatus.placed, OrderStatus.preparing, OrderStatus.outForDelivery, OrderStatus.delivered];

class OrderTotals {
  const OrderTotals({required this.subtotal, required this.deliveryFee, required this.tax, required this.total});

  final int subtotal;
  final int deliveryFee;
  final int tax;
  final int total;
}

/// Subtotal, delivery fee and sales tax (rounded to the nearest cent).
/// Delivery is free from [freeDeliveryFromCents].
OrderTotals calculateTotals(Order order, {double taxRate = 0.08, int freeDeliveryFromCents = 4000}) {
  final subtotal = order.items.fold<int>(0, (sum, i) => sum + i.totalCents);
  final fee = subtotal >= freeDeliveryFromCents ? 0 : order.deliveryFeeCents;
  final tax = (subtotal * taxRate).round();
  return OrderTotals(subtotal: subtotal, deliveryFee: fee, tax: tax, total: subtotal + fee + tax);
}

/// 0.0 to 1.0 along the delivery steps. Cancelled orders report 0.
double progressOf(OrderStatus status) {
  if (status == OrderStatus.cancelled) return 0;
  return deliverySteps.indexOf(status) / (deliverySteps.length - 1);
}

/// The next status, or null when the order is finished.
OrderStatus? nextStatus(OrderStatus status) {
  final i = deliverySteps.indexOf(status);
  if (i < 0 || i == deliverySteps.length - 1) return null;
  return deliverySteps[i + 1];
}

/// Customers can cancel until the kitchen starts on the order.
bool canCancel(Order order) => order.status == OrderStatus.placed;

/// "Arriving in 25 min", "Arriving now", "Running 5 min late" or the delivered time.
String etaLabel(Order order, DateTime now) {
  switch (order.status) {
    case OrderStatus.delivered:
      return 'Delivered at ${formatClock(order.history.last.at)}';
    case OrderStatus.cancelled:
      return 'Cancelled at ${formatClock(order.history.last.at)}';
    default:
      final minutes = order.estimatedDelivery.difference(now).inMinutes;
      if (minutes > 0) return 'Arriving in $minutes min';
      if (minutes > -3) return 'Arriving now';
      return 'Running ${-minutes} min late';
  }
}

String formatClock(DateTime t) {
  final h = t.hour % 12 == 0 ? 12 : t.hour % 12;
  final m = t.minute.toString().padLeft(2, '0');
  return '$h:$m ${t.hour < 12 ? 'AM' : 'PM'}';
}

String formatMoney(int cents) {
  final dollars = cents ~/ 100;
  final rest = (cents % 100).toString().padLeft(2, '0');
  return '\$$dollars.$rest';
}

/// Active orders first (soonest delivery first), then finished orders newest first.
List<Order> sortOrders(List<Order> orders) {
  final active = orders.where((o) => o.status.isActive).toList()
    ..sort((a, b) => a.estimatedDelivery.compareTo(b.estimatedDelivery));
  final done = orders.where((o) => !o.status.isActive).toList()..sort((a, b) => b.placedAt.compareTo(a.placedAt));
  return [...active, ...done];
}

/// Matches order number, customer, address or any item name, ignoring case.
List<Order> searchOrders(List<Order> orders, String query) {
  final q = query.trim().toLowerCase();
  if (q.isEmpty) return orders;
  return orders.where((o) {
    final haystack = [o.id, o.customerName, o.address, ...o.items.map((i) => i.name)].join(' ').toLowerCase();
    return haystack.contains(q);
  }).toList();
}
