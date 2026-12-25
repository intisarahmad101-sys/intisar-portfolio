import 'package:material_ui/material_ui.dart';

import '../logic.dart';
import '../models.dart';

class StatusChip extends StatelessWidget {
  const StatusChip(this.status, {super.key});

  final OrderStatus status;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final (bg, fg) = switch (status) {
      OrderStatus.delivered => (scheme.secondaryContainer, scheme.onSecondaryContainer),
      OrderStatus.cancelled => (scheme.errorContainer, scheme.onErrorContainer),
      OrderStatus.outForDelivery => (scheme.primary, scheme.onPrimary),
      _ => (scheme.primaryContainer, scheme.onPrimaryContainer),
    };
    return Semantics(
      label: 'Status: ${status.label}',
      excludeSemantics: true,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999)),
        child: Text(status.label, style: Theme.of(context).textTheme.labelMedium?.copyWith(color: fg)),
      ),
    );
  }
}

/// Vertical timeline of the delivery steps with the time each one happened.
class StatusTimeline extends StatelessWidget {
  const StatusTimeline({super.key, required this.order});

  final Order order;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final text = Theme.of(context).textTheme;
    final steps = order.status == OrderStatus.cancelled ? [...order.history.map((e) => e.status)] : deliverySteps;
    return Column(
      children: [
        for (var i = 0; i < steps.length; i++)
          Builder(
            builder: (context) {
              final step = steps[i];
              StatusEvent? event;
              for (final e in order.history) {
                if (e.status == step) event = e;
              }
              final done = event != null;
              final current = step == order.status;
              final color = step == OrderStatus.cancelled
                  ? scheme.error
                  : (done ? scheme.primary : scheme.outlineVariant);
              return Semantics(
                label: '${step.label}${done ? ' at ${formatClock(event.at)}' : ', not yet'}',
                excludeSemantics: true,
                child: IntrinsicHeight(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      SizedBox(
                        width: 28,
                        child: Column(
                          children: [
                            Container(
                              width: current ? 22 : 16,
                              height: current ? 22 : 16,
                              decoration: BoxDecoration(
                                color: done ? color : scheme.surface,
                                shape: BoxShape.circle,
                                border: Border.all(color: color, width: 2),
                              ),
                              child: done
                                  ? Icon(
                                      step == OrderStatus.cancelled ? Icons.close : Icons.check,
                                      size: current ? 14 : 10,
                                      color: scheme.onPrimary,
                                    )
                                  : null,
                            ),
                            if (i < steps.length - 1)
                              Expanded(
                                child: Container(
                                  width: 2,
                                  color: done && i < steps.length - 1 ? color : scheme.outlineVariant,
                                ),
                              ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Padding(
                          padding: EdgeInsets.only(bottom: i < steps.length - 1 ? 20 : 0),
                          child: Row(
                            children: [
                              Expanded(
                                child: Text(
                                  step.label,
                                  style: (current ? text.titleSmall : text.bodyMedium)?.copyWith(
                                    color: done ? scheme.onSurface : scheme.onSurfaceVariant,
                                  ),
                                ),
                              ),
                              Text(
                                done ? formatClock(event.at) : '–',
                                style: text.bodySmall?.copyWith(color: scheme.onSurfaceVariant),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
      ],
    );
  }
}
