import 'package:material_ui/material_ui.dart';

import '../app.dart';
import '../logic.dart';
import '../models.dart';
import '../widgets/status_widgets.dart';

class OrderDetailScreen extends StatelessWidget {
  const OrderDetailScreen({super.key, required this.orderId, required this.clock});

  final String orderId;
  final DateTime Function() clock;

  Future<void> _confirmCancel(BuildContext context, Order order) async {
    final repo = OrdersScope.of(context);
    final messenger = ScaffoldMessenger.of(context);
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Cancel ${order.id}?'),
        content: const Text('The bakery hasn\'t started on it yet, so you won\'t be charged.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Keep order')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Cancel order')),
        ],
      ),
    );
    if (yes != true) return;
    final ok = repo.cancel(order.id);
    messenger.showSnackBar(
      SnackBar(content: Text(ok ? 'Order ${order.id} cancelled' : 'Too late to cancel: the bakery has started on it')),
    );
  }

  @override
  Widget build(BuildContext context) {
    final repo = OrdersScope.of(context);
    final order = repo.byId(orderId);
    final text = Theme.of(context).textTheme;
    final scheme = Theme.of(context).colorScheme;

    if (order == null) {
      return Scaffold(
        appBar: AppBar(),
        body: const Center(child: Text('This order no longer exists.')),
      );
    }

    final totals = calculateTotals(order);
    final now = clock();

    return Scaffold(
      appBar: AppBar(title: Text(order.id)),
      body: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Card(
              color: order.status.isActive ? scheme.primaryContainer : null,
              child: Padding(
                padding: const EdgeInsets.all(18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    StatusChip(order.status),
                    const SizedBox(height: 10),
                    Text(
                      etaLabel(order, now),
                      key: const Key('eta'),
                      style: text.headlineSmall?.copyWith(fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 4),
                    Text(order.address, style: text.bodyMedium),
                    if (order.courierName != null && order.status == OrderStatus.outForDelivery) ...[
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          CircleAvatar(
                            radius: 16,
                            backgroundColor: scheme.primary,
                            foregroundColor: scheme.onPrimary,
                            child: Text(order.courierName![0]),
                          ),
                          const SizedBox(width: 10),
                          Expanded(child: Text('${order.courierName} is on the way', style: text.bodyMedium)),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
            Card(
              // Each step is its own screen-reader item instead of one merged block.
              semanticContainer: false,
              child: Padding(
                padding: const EdgeInsets.all(18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Progress', style: text.titleMedium),
                    const SizedBox(height: 16),
                    StatusTimeline(order: order),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Items', style: text.titleMedium),
                    const SizedBox(height: 8),
                    for (final item in order.items)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 6),
                        child: Row(
                          children: [
                            Text('${item.quantity}×', style: text.bodyMedium?.copyWith(color: scheme.onSurfaceVariant)),
                            const SizedBox(width: 10),
                            Expanded(child: Text(item.name, style: text.bodyMedium)),
                            Text(formatMoney(item.totalCents), style: text.bodyMedium),
                          ],
                        ),
                      ),
                    const Divider(height: 24),
                    _TotalRow('Subtotal', totals.subtotal),
                    _TotalRow('Delivery', totals.deliveryFee, freeLabel: totals.deliveryFee == 0),
                    _TotalRow('Tax', totals.tax),
                    const SizedBox(height: 4),
                    _TotalRow('Total', totals.total, bold: true),
                    if (order.note != null) ...[
                      const Divider(height: 24),
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Icon(Icons.sticky_note_2_outlined, size: 18, color: scheme.onSurfaceVariant),
                          const SizedBox(width: 8),
                          Expanded(child: Text(order.note!, style: text.bodyMedium)),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            ),
            const SizedBox(height: 20),
            if (canCancel(order))
              OutlinedButton.icon(
                key: const Key('cancel'),
                onPressed: () => _confirmCancel(context, order),
                icon: const Icon(Icons.close),
                label: const Text('Cancel order'),
                style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(52), foregroundColor: scheme.error),
              ),
            if (nextStatus(order.status) != null) ...[
              const SizedBox(height: 8),
              TextButton.icon(
                key: const Key('advance'),
                onPressed: () => repo.advance(order.id),
                icon: const Icon(Icons.fast_forward),
                label: Text('Demo: move to "${nextStatus(order.status)!.label}"'),
                style: TextButton.styleFrom(minimumSize: const Size.fromHeight(48)),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _TotalRow extends StatelessWidget {
  const _TotalRow(this.label, this.cents, {this.bold = false, this.freeLabel = false});

  final String label;
  final int cents;
  final bool bold;
  final bool freeLabel;

  @override
  Widget build(BuildContext context) {
    final style = bold
        ? Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)
        : Theme.of(context).textTheme.bodyMedium;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        children: [
          Expanded(child: Text(label, style: style)),
          Text(freeLabel ? 'Free' : formatMoney(cents), style: style),
        ],
      ),
    );
  }
}
