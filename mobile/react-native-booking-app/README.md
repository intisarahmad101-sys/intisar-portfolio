# Salon & Spa Booking App (React Native + Expo)

![Three phone screens: home with services, picking a time slot, booking confirmed](docs/cover.png)

A customer booking app for an appointment-based local business, built with **React Native, Expo (SDK 58) and Expo Router** in strict TypeScript. Customers browse services, see real free times for each team member, book in two steps, get a reminder the day before, and move or cancel within the business's policy. It keeps working offline, supports dark mode and screen readers, and includes an FAQ assistant that answers from the business's own data with no API key.

I built it as a reusable starting point for salons, clinics, studios and home-service businesses. **Nuvela Salon & Spa is a fictional business; every name, price, booking and phone number (555) in the app is demo data.**

## The problem

Small appointment businesses usually take bookings by phone, Instagram DMs or a generic web form. That means:

1. **Phone tag and double bookings.** Staff check a paper diary or a shared calendar by hand, and two customers end up with the same slot.
2. **No-shows.** Nobody reminds the customer, and cancelling means calling during opening hours, so people just don't turn up.
3. **The same questions all day.** "How much is a haircut?", "Are you open Sunday?", "Where do I park?" interrupt the person doing the work.

## The solution

| Need | How the app handles it |
|---|---|
| Book without calling | Two-step flow: pick a person (or "Anyone"), a day and a time, then review and confirm. Only real free times are offered. |
| No double bookings | Slot engine checks each person's working hours, existing bookings and a 10-minute clean-up buffer. The API re-checks on submit and returns a clear "just taken" message if someone else got there first. |
| Fewer no-shows | Local reminder 24 hours before (or 2 hours before for short-notice bookings) with `expo-notifications`. No push server or keys needed. |
| Self-service changes | Cancel or reschedule from the app up to 12 hours before. Inside that window the app explains why and offers a call button. |
| Answers any time | "Ask" tab answers prices, hours, location, payment, policy and "when is my next appointment?" from the business data, with buttons that jump straight to booking. Works offline; a hosted model can be plugged in behind the same interface. |
| Works on bad signal | Services, team and the customer's bookings are cached on the device. If the network fails the app shows the saved data with a clear offline banner instead of an error. |
| Ready for a real backend | All data goes through one `BookingApi` interface. The demo uses an on-device mock; set one environment variable to switch to the included REST client. |
| Accessible | Screen-reader labels and roles on every control, 44 pt touch targets, WCAG AA text contrast in both themes (checked by a test), no colour-only states. |

## Screens

| Onboarding | Home | Service detail | Pick a time |
|---|---|---|---|
| ![Onboarding](docs/onboarding.png) | ![Home](docs/home.png) | ![Service detail](docs/service.png) | ![Pick a time](docs/book.png) |

| Booked | My bookings | Ask (FAQ assistant) | Dark mode |
|---|---|---|---|
| ![Booking confirmed](docs/confirmed.png) | ![My bookings](docs/bookings.png) | ![Assistant chat](docs/assistant.png) | ![Home in dark mode](docs/home-dark.png) |

Also included: sign-in with validation and a demo account, review step with notes for the team, booking detail with cancel and reschedule, profile with theme (system, light, dark) and reminder settings, and a notification permission screen that explains the benefit before the system prompt.

Screens that load data have loading, empty and error states: skeletons while loading, "Fully booked" with a jump to the next free day, and a retry card when the network is down.

## Architecture

```mermaid
flowchart TB
  subgraph UI["Screens (Expo Router, src/app)"]
    ON[Onboarding] --> LG[Login]
    LG --> TABS
    subgraph TABS[Tabs]
      HM[Home] --- BK[My bookings] --- AS[Ask] --- PR[Profile]
    end
    HM --> SD[Service detail] --> BF[Booking flow] --> BD[Booking detail]
  end
  subgraph STATE["State (src/state)"]
    AP[AppStateProvider<br/>session, catalogue, bookings, settings]
    RD[bookingsReducer<br/>pure, unit-tested]
  end
  subgraph DOMAIN["Domain (src/lib, src/assistant)"]
    SL[Slot engine<br/>hours, overlaps, buffer, lead time]
    FAQ[AssistantProvider<br/>offline rules / your endpoint]
  end
  subgraph DATA["Data (src/api, src/storage)"]
    API{{BookingApi interface}}
    MOCK[Mock API<br/>on-device demo data]
    REST[REST client<br/>EXPO_PUBLIC_API_URL]
    ST[(AsyncStorage<br/>cache, session, settings)]
  end
  NT[expo-notifications<br/>local reminders]
  UI --> AP
  AP --> RD
  BF --> SL
  AS --> FAQ
  AP --> API
  API --> MOCK
  API --> REST
  AP --> ST
  AP --> NT
```

- **Navigation**: Expo Router (file-based). `src/app/index.tsx` is a gate that sends the user to onboarding, sign-in or the tabs. Booking, service and booking-detail screens are a stack on top of the tabs; the permission screen is a modal.
- **State**: one `AppStateProvider` (React context) owns the session, catalogue, bookings and settings, with a pure reducer for booking updates. No extra state library is needed at this size; the provider's API maps one-to-one onto a Redux or Zustand store if the app grows.
- **API layer**: `BookingApi` defines everything the app needs (`signIn`, `listServices`, `listStaff`, `listMyBookings`, `listBusy`, `createBooking`, `cancelBooking`, `rescheduleBooking`). `createMockApi` implements it on the device with the same validation a server would do; `createRestApi` implements it over HTTP with timeouts, bearer tokens and HTTP-status-to-error mapping. The expected REST endpoints are listed at the top of [`src/api/restApi.ts`](src/api/restApi.ts).
- **Storage**: a small typed wrapper over AsyncStorage with one namespace (`@nuvela/v1/`), safe fallbacks for corrupt values, and "sign out and clear data" that removes only this app's keys.
- **Assistant**: `AssistantProvider` has one method, `reply(history, context)`. The default provider is deterministic and offline. `createHttpProvider(url)` sends the conversation to an endpoint you host (which holds any model key) and falls back to the offline answers if that call fails.
- **Design system**: tokens for colour (light and dark palettes), spacing (4-pt scale), radius and type in [`src/theme/tokens.ts`](src/theme/tokens.ts); shared primitives (`Button`, `Card`, `Chip`, `TextField`, `Badge`, `Avatar`, `FadeIn`) and state components (`Skeleton`, `EmptyState`, `ErrorState`, `Banner`).

### Project layout

```
src/app/              routes (Expo Router): onboarding, login, (tabs)/, service/[id], book/[serviceId], booking/[id], notifications
src/components/       design-system primitives, layout and state views, BookingFlow, Chat, cards
src/lib/              slot engine, date formatting, validation (pure functions)
src/state/            AppStateProvider, bookings reducer
src/api/              BookingApi contract, mock implementation, REST client
src/assistant/        provider interface, offline rule-based answers, HTTP provider
src/notifications/    permission and local reminder helpers
src/storage/          AsyncStorage wrapper
src/data/seed.ts      demo business, team, services and opening hours
__tests__/            Jest + React Native Testing Library
```

## Run it

Requires Node.js 22.13+ (React Native 0.88 and Expo SDK 58 need it) and the Expo Go app on a phone (or an Android emulator / iOS simulator).

```bash
npm install
npx expo start          # scan the QR code with Expo Go (Android) or the Camera app (iOS)
npx expo start --web    # quick look in a browser (reminders are phone-only)
```

On the sign-in screen tap **Use the demo account**, or enter any email and a 6+ character password. All data is local demo data; nothing leaves the device.

Configuration (copy `.env.example` to `.env`):

| Variable | Effect |
|---|---|
| `EXPO_PUBLIC_API_URL` | Use the REST client against your backend instead of the on-device mock. |
| `EXPO_PUBLIC_ASSISTANT_URL` | Send chat questions to your own endpoint; falls back to offline answers on any error. |

Notes: local reminders work in Expo Go. Remote push notifications (for example "your stylist is running late" sent from the salon) need a development build with the client's Apple and Firebase credentials, which is a standard EAS setup step.

## Build for the stores (EAS)

`eas.json` has three profiles: `development` (dev client), `preview` (internal APK / ad-hoc build for testers) and `production`.

```bash
npm install -g eas-cli
eas login
eas build:configure                      # links the project to the client's Expo account
eas build --profile preview --platform android    # installable APK for testers
eas build --profile production --platform all     # store builds (AAB + IPA)
eas submit --platform ios                 # App Store Connect / TestFlight
eas submit --platform android             # Google Play Console
```

Before the first store release:

- Set the client's real `ios.bundleIdentifier` and `android.package` in `app.json` (currently `com.example.nuvela`), app name, icon and splash.
- Apple: an Apple Developer account, App Store Connect listing, privacy "nutrition label" (the app stores name, email and bookings), and screenshots in the required sizes.
- Google Play: a Play Console account, data-safety form, content rating and an internal-testing track before production.
- Provide a privacy policy URL and support contact; both stores require them.
- `ITSAppUsesNonExemptEncryption` is already set to `false` so TestFlight uploads don't stop on the export-compliance question.

## Testing

```bash
npm run typecheck        # TypeScript strict, zero errors
npm run lint             # ESLint (expo config), zero warnings allowed
npm test                 # 104 Jest tests in 12 suites
npm run test:coverage    # same, with coverage thresholds enforced
```

| Area | What is tested |
|---|---|
| Slot engine | Working hours, overlap edges, clean-up buffer on both sides, lead time, cancelled and other-staff bookings ignored, "Anyone" merging, reschedule freeing its own slot, day-off and empty horizons, grouping. |
| Booking flow (RNTL) | Full booking with notes; Review disabled until a time is chosen; taken slots disabled and announced as unavailable; "Anyone" assigns whoever is free; fully booked day offers the next free day; server conflict shows the message and returns to time selection; reschedule; back from review keeps the choice. |
| Mock API | Sign-in validation, double-booking and buffer conflicts, working-hours and staff checks, 12-hour policy, cancel and reschedule rules, persistence, deterministic demo busy times. |
| REST client | Paths, bodies, bearer token, HTTP 401/404/409/422 mapping, non-JSON errors, network failure. |
| App state | Whole journey (onboarding, sign in, book, reschedule, cancel, sign out), restore after restart, offline fallback to cache, error when there is no cache, clear data. |
| Assistant | Intent detection, prices for the service asked about, the customer's own next booking, fallbacks, HTTP provider and its offline fallback. |
| Reminders, storage, theme | Reminder timing and scheduling, web no-op, storage namespacing and corrupt data, WCAG contrast of both palettes, accessible states on buttons and cards. |

Coverage (`npm run test:coverage`, route files excluded because their logic lives in tested components and state):

| Scope | Statements | Branches | Lines |
|---|---|---|---|
| All measured code | 94% | 86% | 96% |
| `src/lib` (slot engine, dates, validation) | 100% | 94% | 100% |
| `BookingFlow.tsx` | 96% | 88% | 97% |

CI runs type-check, lint and tests with coverage on every push ([`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)).

## What a client gets

- The full source code in their own repository, with this README, the architecture above and the test suite.
- The app re-branded to their business: name, colours, icon, services, team, opening hours and policies (all in `src/data/seed.ts` and `src/theme/tokens.ts`).
- Connection to their backend or booking system through the `BookingApi` interface, or a small backend built to the REST contract above.
- EAS build profiles set up on their Expo account, a tester build (APK / TestFlight) and help through App Store and Google Play submission.
- A handover document covering configuration, how to change content, how to release an update, and where each piece of code lives.

## Stack

React Native 0.88 · Expo SDK 58 · Expo Router · TypeScript (strict) · React 19 · AsyncStorage · expo-notifications · Jest + jest-expo · React Native Testing Library · ESLint · EAS Build

## Limitations

- The mock API runs on the device, so two phones don't see each other's bookings. Use `EXPO_PUBLIC_API_URL` with a real backend for production.
- Sign-in is a demo stub that accepts any valid email. Replace `signIn` with the client's provider (Supabase, Firebase Auth, Auth0, Clerk or their own API).
- Payments are "pay at the salon". Deposits would add Stripe (or a local gateway) to the review step.
- Times are shown in the device's time zone, which is right for a single-location business. Multi-location businesses in different zones need a zone per location.
