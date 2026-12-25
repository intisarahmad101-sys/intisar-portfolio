import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:order_tracker/src/app.dart';
import 'package:order_tracker/src/models.dart';
import 'package:order_tracker/src/repository.dart';

void main() {
  final now = DateTime(2027, 3, 2, 12, 0);
  late DemoOrderRepository repo;

  Future<void> pumpApp(WidgetTester tester, {List<Order>? seed}) async {
    tester.view.physicalSize = const Size(1170, 2532);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    repo = DemoOrderRepository(clock: () => now, seed: seed);
    await tester.pumpWidget(OrderTrackerApp(repository: repo, clock: () => now));
  }

  testWidgets('lists active orders with ETA and progress, soonest first', (tester) async {
    await pumpApp(tester);
    expect(find.text('Active (3)'), findsOneWidget);
    expect(find.text('Arriving in 14 min'), findsOneWidget);
    expect(find.byType(LinearProgressIndicator), findsNWidgets(3));
    final first = tester.getTopLeft(find.byKey(const Key('order-KC-1042')));
    final second = tester.getTopLeft(find.byKey(const Key('order-KC-1043')));
    expect(first.dy, lessThan(second.dy));
    expect(find.byKey(const Key('order-KC-1039')), findsNothing);
  });

  testWidgets('switches to past orders', (tester) async {
    await pumpApp(tester);
    await tester.tap(find.text('Past (2)'));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('order-KC-1039')), findsOneWidget);
    expect(find.byKey(const Key('order-KC-1037')), findsOneWidget);
    expect(find.byKey(const Key('order-KC-1042')), findsNothing);
  });

  testWidgets('search filters and shows an empty state', (tester) async {
    await pumpApp(tester);
    await tester.enterText(find.byKey(const Key('search')), 'cake');
    await tester.pump();
    expect(find.byKey(const Key('order-KC-1044')), findsOneWidget);
    expect(find.byKey(const Key('order-KC-1042')), findsNothing);
    await tester.enterText(find.byKey(const Key('search')), 'pizza');
    await tester.pump();
    expect(find.text('No matching orders'), findsOneWidget);
  });

  testWidgets('shows an empty state when there are no orders', (tester) async {
    await pumpApp(tester, seed: const []);
    expect(find.text('No active orders'), findsOneWidget);
  });

  testWidgets('order detail shows status, timeline, items and totals', (tester) async {
    await pumpApp(tester);
    await tester.tap(find.byKey(const Key('order-KC-1042')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('eta')), findsOneWidget);
    expect(find.text('Sam Ortiz is on the way'), findsOneWidget);
    expect(find.text('Being prepared'), findsOneWidget);
    expect(find.text('Almond croissant'), findsOneWidget);
    // 7.50 + 2 x 4.25 + 2 x 4.50 = 25.00, fee 2.99, tax 2.00
    expect(find.text('\$29.99'), findsOneWidget);
    expect(find.byKey(const Key('cancel')), findsNothing); // already being prepared
  });

  testWidgets('customer cancels a new order after confirming', (tester) async {
    await pumpApp(tester);
    await tester.tap(find.byKey(const Key('order-KC-1044')));
    await tester.pumpAndSettle();
    expect(find.text('Free'), findsOneWidget); // over the free-delivery threshold

    await tester.ensureVisible(find.byKey(const Key('cancel')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('cancel')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Keep order'));
    await tester.pumpAndSettle();
    expect(repo.byId('KC-1044')!.status, OrderStatus.placed);

    await tester.tap(find.byKey(const Key('cancel')));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Cancel order'));
    await tester.pumpAndSettle();
    expect(repo.byId('KC-1044')!.status, OrderStatus.cancelled);
    expect(find.text('Order KC-1044 cancelled'), findsOneWidget);
    expect(find.byKey(const Key('cancel')), findsNothing);
  });

  testWidgets('status updates flow through to the open screen', (tester) async {
    await pumpApp(tester);
    await tester.tap(find.byKey(const Key('order-KC-1043')));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.byKey(const Key('advance')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('advance')));
    await tester.pumpAndSettle();
    expect(repo.byId('KC-1043')!.status, OrderStatus.outForDelivery);
    await tester.ensureVisible(find.byKey(const Key('advance')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('advance')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('advance')), findsNothing);
    await tester.drag(find.byType(SingleChildScrollView), const Offset(0, 2000));
    await tester.pumpAndSettle();
    expect(find.text('Delivered at 12:00 PM'), findsOneWidget);
    expect(find.text('Sam Ortiz is on the way'), findsNothing);
  });

  testWidgets('timeline is readable by screen readers', (tester) async {
    final handle = tester.ensureSemantics();
    await pumpApp(tester);
    await tester.tap(find.byKey(const Key('order-KC-1043')));
    await tester.pumpAndSettle();
    expect(find.bySemanticsLabel('Being prepared at 11:58 AM'), findsOneWidget);
    expect(find.bySemanticsLabel('Delivered, not yet'), findsOneWidget);
    expect(find.bySemanticsLabel(RegExp(r'^Status: Being prepared')), findsWidgets);
    handle.dispose();
  });

  testWidgets('renders in dark mode', (tester) async {
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    await pumpApp(tester);
    final context = tester.element(find.text('Orders'));
    expect(Theme.of(context).brightness, Brightness.dark);
  });
}
