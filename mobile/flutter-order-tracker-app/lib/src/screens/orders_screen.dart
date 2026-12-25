import 'package:material_ui/material_ui.dart';

import '../app.dart';
import '../logic.dart';
import '../models.dart';
import '../widgets/status_widgets.dart';
import 'order_detail_screen.dart';

enum OrderFilter { active, past }

class OrdersScreen extends StatefulWidget {
  const OrdersScreen({super.key, required this.clock});

  final DateTime Function() clock;

  @override
  State<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends State<OrdersScreen> {
  OrderFilter _filter = OrderFilter.active;
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final repo = OrdersScope.of(context);
    final scheme = Theme.of(context).colorScheme;
    final all = repo.orders;
    final activeCount = all.where((o) => o.status.isActive).length;
    final filtered = searchOrders(
      all.where((o) => _filter == OrderFilter.active ? o.status.isActive : !o.status.isActive).toList(),
      _query,
    );

    return Scaffold(
      appBar: AppBar(
        title: const Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Orders', style: TextStyle(fontWeight: FontWeight.w700)),
            Text('Kettle & Crumb Bakery', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w400)),
          ],
        ),
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
        children: [
          TextField(
            key: const Key('search'),
            onChanged: (v) => setState(() => _query = v),
            decoration: InputDecoration(
              hintText: 'Search by order, customer or item',
              prefixIcon: const Icon(Icons.search),
              filled: true,
              fillColor: scheme.surfaceContainerLowest,
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(14),
                borderSide: BorderSide(color: scheme.outlineVariant),
              ),
              enabledBorder: OutlineInputBorder(
                borderRadius: BorderRadius.circular(14),
                borderSide: BorderSide(color: scheme.outlineVariant),
              ),
            ),
          ),
          const SizedBox(height: 12),
          SegmentedButton<OrderFilter>(
            segments: [
              ButtonSegment(
                value: OrderFilter.active,
                label: Text('Active ($activeCount)'),
                icon: const Icon(Icons.delivery_dining),
              ),
              ButtonSegment(
                value: OrderFilter.past,
                label: Text('Past (${all.length - activeCount})'),
                icon: const Icon(Icons.history),
              ),
            ],
            selected: {_filter},
            onSelectionChanged: (s) => setState(() => _filter = s.first),
          ),
          const SizedBox(height: 16),
          if (filtered.isEmpty)
            _EmptyState(searching: _query.trim().isNotEmpty, filter: _filter)
          else
            for (final order in filtered) ...[
              _OrderCard(order: order, now: widget.clock()),
              const SizedBox(height: 12),
            ],
        ],
      ),
    );
  }
}

class _OrderCard extends StatelessWidget {
  const _OrderCard({required this.order, required this.now});

  final Order order;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final scheme = Theme.of(context).colorScheme;
    final totals = calculateTotals(order);
    final itemCount = order.items.fold<int>(0, (s, i) => s + i.quantity);
    return Card(
      key: Key('order-${order.id}'),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => OrderDetailScreen(orderId: order.id, clock: () => now),
          ),
        ),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(order.id, style: text.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
                  ),
                  StatusChip(order.status),
                ],
              ),
              const SizedBox(height: 4),
              Text(
                '${order.customerName} · $itemCount ${itemCount == 1 ? 'item' : 'items'} · ${formatMoney(totals.total)}',
                style: text.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
              ),
              if (order.status.isActive) ...[
                const SizedBox(height: 14),
                ClipRRect(
                  borderRadius: BorderRadius.circular(999),
                  child: LinearProgressIndicator(
                    value: progressOf(order.status),
                    minHeight: 6,
                    semanticsLabel: 'Delivery progress',
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Icon(Icons.schedule, size: 16, color: scheme.primary),
                    const SizedBox(width: 6),
                    Text(etaLabel(order, now), style: text.labelLarge?.copyWith(color: scheme.primary)),
                  ],
                ),
              ] else ...[
                const SizedBox(height: 8),
                Text(etaLabel(order, now), style: text.bodySmall?.copyWith(color: scheme.onSurfaceVariant)),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _EmptyState extends StatelessWidget {
  const _EmptyState({required this.searching, required this.filter});

  final bool searching;
  final OrderFilter filter;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final text = Theme.of(context).textTheme;
    final (icon, title, body) = searching
        ? (Icons.search_off, 'No matching orders', 'Try an order number like KC-1042 or a customer name.')
        : filter == OrderFilter.active
        ? (Icons.bakery_dining, 'No active orders', 'New orders appear here as soon as they are placed.')
        : (Icons.inventory_2_outlined, 'No past orders yet', 'Delivered and cancelled orders are kept here.');
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 48, horizontal: 24),
      child: Column(
        children: [
          CircleAvatar(
            radius: 32,
            backgroundColor: scheme.primaryContainer,
            child: Icon(icon, size: 30, color: scheme.onPrimaryContainer),
          ),
          const SizedBox(height: 16),
          Text(title, style: text.titleMedium, textAlign: TextAlign.center),
          const SizedBox(height: 6),
          Text(
            body,
            style: text.bodyMedium?.copyWith(color: scheme.onSurfaceVariant),
            textAlign: TextAlign.center,
          ),
        ],
      ),
    );
  }
}
