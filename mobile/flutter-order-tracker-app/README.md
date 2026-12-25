# Order Tracker App (Flutter)

![Three phone screens: active orders, live order status, dark mode](docs/cover.png)

A customer-facing order tracking app for a food delivery business, built with **Flutter 3.50 and Dart 3** using Material 3. Customers see every active order with a progress bar and arrival time, open an order to follow a step-by-step status timeline, check items and totals, and cancel while the kitchen hasn't started. Light and dark themes follow the phone's setting.

This is a smaller companion to my [React Native booking app](../react-native-booking-app), showing the same standards in Flutter. **Kettle & Crumb Bakery is a fictional business; all orders, names and addresses are demo data.**

## The problem

After ordering, customers of small delivery businesses usually get no updates. They phone the shop to ask "where is my order?", staff stop what they're doing to check, and a late or cancelled order turns into a complaint because nobody told the customer.

## The solution

| Need | How the app handles it |
|---|---|
| "Where is my order?" | Every active order shows its status, a progress bar and "Arriving in 14 min", "Arriving now" or "Running 5 min late". |
| Trust in the update | Detail screen shows a timeline with the time each step happened (placed, being prepared, out for delivery, delivered) and who the courier is. |
| Clear money | Item lines, subtotal, delivery fee (free from $40), tax rounded to the cent and total. All money is integer cents, so there are no floating-point errors. |
| Cancel without calling | Cancel is offered only while the order is "placed"; once preparation starts the button disappears, and the rule is enforced in the repository as well as the UI. |
| Find an old order | Search by order number, customer, address or item; separate Active and Past tabs with counts. |
| Accessible | Each timeline step is its own screen-reader item ("Being prepared at 11:58 AM", "Delivered, not yet"); status chips have spoken labels; 48 dp touch targets. |

## Screens

| Active orders | Order detail | Dark mode |
|---|---|---|
| ![Active orders](docs/orders.png) | ![Order detail with timeline and totals](docs/order-detail.png) | ![Active orders in dark mode](docs/orders-dark.png) |

Empty states cover "no active orders", "no past orders" and "no matching orders" for searches. A demo button on the detail screen moves an order to its next status so you can watch the timeline update live.

## Architecture

```mermaid
flowchart LR
  UI[Screens<br/>OrdersScreen · OrderDetailScreen] -->|OrdersScope.of| SC[OrdersScope<br/>InheritedNotifier]
  SC --> RP{{OrderRepository<br/>ChangeNotifier}}
  RP --> DEMO[DemoOrderRepository<br/>in-memory demo data]
  RP -. swap in .-> LIVE[HTTP / WebSocket repository]
  UI --> LG[logic.dart<br/>totals · ETA · status rules · search]
  RP --> LG
```

- **Navigation**: `MaterialApp` with `Navigator.push` from the list to the detail screen. Two screens don't need a routing package; `go_router` slots in when deep links are required.
- **State**: `OrderRepository` is a `ChangeNotifier`. `OrdersScope` (an `InheritedNotifier`) provides it to the tree, so any status change rebuilds the open screens with no extra packages.
- **Data layer**: the UI talks only to the abstract `OrderRepository` (`orders`, `byId`, `advance`, `cancel`). The demo implementation is in memory; a production version would subscribe to the kitchen system over WebSockets or poll a REST API and call `notifyListeners()` on each update.
- **Business rules** live in plain Dart functions in `lib/src/logic.dart` (totals, progress, next status, cancel rule, ETA text, sorting, search), so they are tested without widgets.
- **Clock injection**: the app and repository take a `clock` function, which makes ETA text and timestamps deterministic in tests.
- **Dependencies**: only the Flutter SDK (`material_ui`, `flutter_test`, `flutter_lints`). No third-party runtime packages to audit or update.

```
lib/main.dart                     entry point
lib/src/app.dart                  theme (Material 3, light + dark), OrdersScope, MaterialApp
lib/src/models.dart               Order, OrderItem, StatusEvent, OrderStatus
lib/src/logic.dart                totals, ETA, status rules, sorting, search
lib/src/repository.dart           OrderRepository contract + demo implementation and data
lib/src/screens/                  orders list, order detail
lib/src/widgets/status_widgets.dart  status chip and timeline
test/                             unit, repository and widget tests
```

## Run it

Requires Flutter 3.50 (stable) and an Android emulator, iOS simulator or a connected phone.

```bash
flutter pub get
flutter run                 # picks the connected device or emulator
flutter run -d chrome       # quick look in a browser
```

## Build for the stores

```bash
flutter build appbundle --release    # Android App Bundle for Google Play
flutter build ipa --release          # iOS archive for App Store Connect (needs macOS + Xcode)
```

Before a store release: set the real application id (`com.example.order_tracker` in `android/app/build.gradle.kts` and the iOS bundle identifier in Xcode), configure Android signing with the client's upload key, add the client's Apple team in Xcode, and complete the Play data-safety form and the App Store privacy details. Codemagic or GitHub Actions can run the same commands in CI for signed builds.

## Testing

```bash
flutter analyze                      # strict analyzer settings, zero issues
dart format -l 120 --set-exit-if-changed lib test
flutter test --coverage              # 25 tests
```

| Area | What is tested |
|---|---|
| Logic | Totals with fee, free delivery from $40 and tax rounding; progress; next status; cancel rule; ETA countdown, "now" and "late"; money and clock formatting; sorting; search across fields. |
| Repository | Demo data ordering, advancing through every step (courier assigned, listeners notified, no change after delivered), cancel allowed only before preparation, injected seed data. |
| Widgets | List order and counts, Active/Past switch, search and empty states, detail with timeline, items and totals, cancel with confirm and "keep order", live status updates on the open screen, screen-reader labels on the timeline, dark theme. |

Line coverage is 99% (382 of 385 lines; `flutter test --coverage`). CI runs analyze, the format check and the tests on every push ([`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)).

## Stack

Flutter 3.50 · Dart 3.14 · Material 3 · ChangeNotifier + InheritedNotifier · flutter_test · flutter_lints (strict analyzer)

## Limitations

- Orders are in memory and reset on restart. Connect `OrderRepository` to the client's ordering backend for real use.
- The "Demo: move to next status" button stands in for updates that would come from the kitchen and courier apps; remove it in production.
- No sign-in: a real customer app would show only that customer's orders, behind the client's auth provider.
- Push notifications for status changes (Firebase Cloud Messaging / APNs) are not included in this sample.
