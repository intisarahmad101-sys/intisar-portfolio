import 'package:material_ui/material_ui.dart';

import 'repository.dart';
import 'screens/orders_screen.dart';

const _brand = Color(0xFF8A4B2A);

ThemeData buildTheme(Brightness brightness) {
  final scheme = ColorScheme.fromSeed(seedColor: _brand, brightness: brightness);
  return ThemeData(
    colorScheme: scheme,
    useMaterial3: true,
    scaffoldBackgroundColor: brightness == Brightness.light ? const Color(0xFFFAF6F2) : scheme.surface,
    cardTheme: CardThemeData(
      elevation: 0,
      color: scheme.surfaceContainerLowest,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: BorderSide(color: scheme.outlineVariant),
      ),
    ),
    appBarTheme: const AppBarTheme(centerTitle: false, scrolledUnderElevation: 0),
  );
}

/// Makes the repository available to every screen and rebuilds them when it changes.
class OrdersScope extends InheritedNotifier<OrderRepository> {
  const OrdersScope({super.key, required OrderRepository repository, required super.child})
    : super(notifier: repository);

  static OrderRepository of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<OrdersScope>()!.notifier!;
}

class OrderTrackerApp extends StatelessWidget {
  const OrderTrackerApp({super.key, required this.repository, this.clock = DateTime.now});

  final OrderRepository repository;
  final DateTime Function() clock;

  @override
  Widget build(BuildContext context) {
    return OrdersScope(
      repository: repository,
      child: MaterialApp(
        title: 'Kettle & Crumb Orders',
        debugShowCheckedModeBanner: false,
        theme: buildTheme(Brightness.light),
        darkTheme: buildTheme(Brightness.dark),
        home: OrdersScreen(clock: clock),
      ),
    );
  }
}
