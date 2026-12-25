/// Domain models for the order tracker. Money is stored in cents.
library;

enum OrderStatus { placed, preparing, outForDelivery, delivered, cancelled }

extension OrderStatusLabel on OrderStatus {
  String get label => switch (this) {
    OrderStatus.placed => 'Order placed',
    OrderStatus.preparing => 'Being prepared',
    OrderStatus.outForDelivery => 'Out for delivery',
    OrderStatus.delivered => 'Delivered',
    OrderStatus.cancelled => 'Cancelled',
  };

  bool get isActive =>
      this == OrderStatus.placed || this == OrderStatus.preparing || this == OrderStatus.outForDelivery;
}

class OrderItem {
  const OrderItem({required this.name, required this.quantity, required this.unitPriceCents});

  final String name;
  final int quantity;
  final int unitPriceCents;

  int get totalCents => quantity * unitPriceCents;
}

class StatusEvent {
  const StatusEvent(this.status, this.at);

  final OrderStatus status;
  final DateTime at;
}

class Order {
  const Order({
    required this.id,
    required this.customerName,
    required this.address,
    required this.items,
    required this.placedAt,
    required this.estimatedDelivery,
    required this.history,
    this.courierName,
    this.deliveryFeeCents = 299,
    this.note,
  });

  final String id;
  final String customerName;
  final String address;
  final List<OrderItem> items;
  final DateTime placedAt;
  final DateTime estimatedDelivery;

  /// Status changes in the order they happened. The last one is the current status.
  final List<StatusEvent> history;
  final String? courierName;
  final int deliveryFeeCents;
  final String? note;

  OrderStatus get status => history.last.status;

  Order copyWith({List<StatusEvent>? history, String? courierName, DateTime? estimatedDelivery}) => Order(
    id: id,
    customerName: customerName,
    address: address,
    items: items,
    placedAt: placedAt,
    estimatedDelivery: estimatedDelivery ?? this.estimatedDelivery,
    history: history ?? this.history,
    courierName: courierName ?? this.courierName,
    deliveryFeeCents: deliveryFeeCents,
    note: note,
  );
}
