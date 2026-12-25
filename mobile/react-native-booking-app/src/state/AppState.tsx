import React, { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { BookingApi, Session } from '../api/client';
import { ApiError, Booking, NewBooking, Service, StaffMember } from '../api/types';
import { addDays, startOfDay } from '../lib/dates';
import { SlotBooking } from '../lib/slots';
import { cancelReminder, scheduleReminder } from '../notifications/reminders';
import { clearAll, readJSON, StorageKeys, writeJSON } from '../storage/storage';
import { ThemePreference } from '../theme/ThemeProvider';
import { bookingsReducer } from './bookingsReducer';

export interface Settings {
  theme: ThemePreference;
  reminders: boolean;
  /** True once the notification permission screen has been shown. */
  notificationsPrompted: boolean;
  reminderIds: Record<string, string>;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  reminders: true,
  notificationsPrompted: false,
  reminderIds: {},
};

export type LoadState = 'loading' | 'ready' | 'error';

export interface AppStateValue {
  hydrated: boolean;
  onboarded: boolean;
  session: Session | null;
  settings: Settings;
  services: Service[];
  staff: StaffMember[];
  catalogState: LoadState;
  /** True when the catalogue came from the device cache because the network failed. */
  offline: boolean;
  bookings: Booking[];
  busy: SlotBooking[];
  now: () => Date;
  completeOnboarding(): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signOut(clearData?: boolean): Promise<void>;
  updateSettings(patch: Partial<Settings>): Promise<void>;
  refresh(): Promise<void>;
  book(input: NewBooking): Promise<Booking>;
  cancel(id: string): Promise<Booking>;
  reschedule(id: string, change: { staffId: string; startsAt: string }): Promise<Booking>;
}

const AppStateContext = createContext<AppStateValue | null>(null);

export function AppStateProvider({
  api,
  now = () => new Date(),
  children,
}: {
  api: BookingApi;
  now?: () => Date;
  children: React.ReactNode;
}) {
  const [hydrated, setHydrated] = useState(false);
  const [onboarded, setOnboarded] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [services, setServices] = useState<Service[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [catalogState, setCatalogState] = useState<LoadState>('loading');
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState<SlotBooking[]>([]);
  const [bookings, dispatch] = useReducer(bookingsReducer, []);
  const settingsRef = useRef(settings);
  const nowRef = useRef(now);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    nowRef.current = now;
  }, [now]);

  const loadCatalog = useCallback(async () => {
    setCatalogState((s) => (s === 'ready' ? s : 'loading'));
    const from = startOfDay(nowRef.current());
    try {
      const [svc, team, busyTimes] = await Promise.all([
        api.listServices(),
        api.listStaff(),
        api.listBusy(from.toISOString(), addDays(from, 30).toISOString()),
      ]);
      setServices(svc);
      setStaff(team);
      setBusy(busyTimes);
      setOffline(false);
      setCatalogState('ready');
      await Promise.all([writeJSON(StorageKeys.servicesCache, svc), writeJSON(StorageKeys.staffCache, team)]);
    } catch {
      const [svc, team] = await Promise.all([
        readJSON<Service[]>(StorageKeys.servicesCache, []),
        readJSON<StaffMember[]>(StorageKeys.staffCache, []),
      ]);
      if (svc.length && team.length) {
        setServices(svc);
        setStaff(team);
        setOffline(true);
        setCatalogState('ready');
      } else {
        setCatalogState('error');
      }
    }
  }, [api]);

  const loadBookings = useCallback(async () => {
    try {
      const list = await api.listMyBookings();
      dispatch({ type: 'loaded', bookings: list });
      await writeJSON(StorageKeys.bookingsCache, list);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'unauthorized') return;
      dispatch({ type: 'loaded', bookings: await readJSON<Booking[]>(StorageKeys.bookingsCache, []) });
    }
  }, [api]);

  // Hydrate from the device once on launch.
  useEffect(() => {
    let alive = true;
    (async () => {
      const [ob, saved, savedSettings, cachedBookings] = await Promise.all([
        readJSON<boolean>(StorageKeys.onboarded, false),
        readJSON<Session | null>(StorageKeys.session, null),
        readJSON<Partial<Settings>>(StorageKeys.settings, {}),
        readJSON<Booking[]>(StorageKeys.bookingsCache, []),
      ]);
      if (!alive) return;
      setOnboarded(ob);
      setSettings({ ...DEFAULT_SETTINGS, ...savedSettings });
      if (saved) {
        api.restoreSession(saved);
        setSession(saved);
        dispatch({ type: 'loaded', bookings: cachedBookings });
      }
      setHydrated(true);
      void loadCatalog();
      if (saved) void loadBookings();
    })();
    return () => {
      alive = false;
    };
  }, [api, loadCatalog, loadBookings]);

  const updateSettings = useCallback(async (patch: Partial<Settings>) => {
    const next = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    setSettings(next);
    await writeJSON(StorageKeys.settings, next);
  }, []);

  const serviceName = useCallback(
    (id: string) => services.find((s) => s.id === id)?.name ?? 'Your appointment',
    [services],
  );

  const remind = useCallback(
    async (booking: Booking) => {
      const ids = { ...settingsRef.current.reminderIds };
      await cancelReminder(ids[booking.id]);
      delete ids[booking.id];
      if (settingsRef.current.reminders && booking.status === 'confirmed') {
        const id = await scheduleReminder(booking, serviceName(booking.serviceId), nowRef.current());
        if (id) ids[booking.id] = id;
      }
      await updateSettings({ reminderIds: ids });
    },
    [serviceName, updateSettings],
  );

  const persistBookings = useCallback(async (list: Booking[]) => {
    await writeJSON(StorageKeys.bookingsCache, list);
  }, []);

  const value = useMemo<AppStateValue>(
    () => ({
      hydrated,
      onboarded,
      session,
      settings,
      services,
      staff,
      catalogState,
      offline,
      bookings,
      busy,
      now: () => nowRef.current(),
      async completeOnboarding() {
        setOnboarded(true);
        await writeJSON(StorageKeys.onboarded, true);
      },
      async signIn(email, password) {
        const s = await api.signIn(email, password);
        setSession(s);
        await writeJSON(StorageKeys.session, s);
        await loadBookings();
      },
      async signOut(clearData = false) {
        api.signOut();
        setSession(null);
        dispatch({ type: 'cleared' });
        for (const id of Object.values(settingsRef.current.reminderIds)) await cancelReminder(id);
        if (clearData) {
          await clearAll();
          setOnboarded(false);
          setSettings(DEFAULT_SETTINGS);
          settingsRef.current = DEFAULT_SETTINGS;
        } else {
          await writeJSON(StorageKeys.session, null);
          await writeJSON(StorageKeys.bookingsCache, []);
          await updateSettings({ reminderIds: {} });
        }
      },
      updateSettings,
      async refresh() {
        await Promise.all([loadCatalog(), session ? loadBookings() : Promise.resolve()]);
      },
      async book(input) {
        const booking = await api.createBooking(input);
        dispatch({ type: 'upserted', booking });
        await persistBookings([...bookings.filter((b) => b.id !== booking.id), booking]);
        await remind(booking);
        return booking;
      },
      async cancel(id) {
        const booking = await api.cancelBooking(id);
        dispatch({ type: 'upserted', booking });
        await persistBookings(bookings.map((b) => (b.id === id ? booking : b)));
        await remind(booking);
        return booking;
      },
      async reschedule(id, change) {
        const booking = await api.rescheduleBooking(id, change);
        dispatch({ type: 'upserted', booking });
        await persistBookings(bookings.map((b) => (b.id === id ? booking : b)));
        await remind(booking);
        return booking;
      },
    }),
    [
      hydrated,
      onboarded,
      session,
      settings,
      services,
      staff,
      catalogState,
      offline,
      bookings,
      busy,
      api,
      loadBookings,
      loadCatalog,
      updateSettings,
      persistBookings,
      remind,
    ],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) throw new Error('useAppState must be used inside AppStateProvider');
  return ctx;
}

/** Lookups used by several screens. */
export function useCatalog() {
  const { services, staff } = useAppState();
  return useMemo(
    () => ({
      service: (id: string | undefined) => services.find((s) => s.id === id),
      member: (id: string | undefined) => staff.find((m) => m.id === id),
    }),
    [services, staff],
  );
}
