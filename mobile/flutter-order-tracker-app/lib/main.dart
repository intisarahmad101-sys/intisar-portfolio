import 'package:material_ui/material_ui.dart';

import 'src/app.dart';
import 'src/repository.dart';

void main() {
  runApp(OrderTrackerApp(repository: DemoOrderRepository()));
}
