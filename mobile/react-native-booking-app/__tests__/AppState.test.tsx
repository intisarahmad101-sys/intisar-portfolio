import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Text } from 'react-native';
import { BookingApi } from '../src/api/client';
import { createMockApi } from '../src/api/mockApi';
import { AppStateProvider, AppStateValue, useAppState } from '../src/state/AppState';

const NOW = new Date(2027, 2, 2, 8, 0);
let state: AppStateValue;

function Probe() {
  const s = useAppState();
  useEffect(() => {
    state = s;
  });
  return <Text testID="probe">{`${s.hydrated}|${s.catalogState}|${s.offline}|${s.bookings.length}`}</Text>;
}

async function mount(api: BookingApi) {
  await render(
    <AppStateProvider api={api} now={() => NOW}>
      <Probe />
    </AppStateProvider>,
  );
  await waitFor(() => expect(state.hydrated).toBe(true));
  await waitFor(() => expect(state.catalogState).not.toBe('loading'));
}

const api = () => createMockApi({ latencyMs: 0, now: () => NOW, busyBlocks: false, persist: false });

beforeEach(() => AsyncStorage.clear());

describe('AppStateProvider', () => {
  it('hydrates, loads the catalogue and caches it for offline use', async () => {
    await mount(api());
    expect(state.onboarded).toBe(false);
    expect(state.session).toBeNull();
    expect(state.services.length).toBeGreaterThan(0);
    expect(await AsyncStorage.getItem('@nuvela/v1/cache/services')).toContain('sv-cut');
  });

  it('runs the whole customer journey: onboarding, sign in, book, reschedule, cancel, sign out', async () => {
    await mount(api());
    await act(() => state.completeOnboarding());
    await act(() => state.signIn('sara.malik@example.com', 'demo1234'));
    expect(state.session?.user.name).toBe('Sara Malik');

    let id = '';
    await act(async () => {
      id = (
        await state.book({ serviceId: 'sv-cut', staffId: 'st-amara', startsAt: new Date(2027, 2, 3, 10).toISOString() })
      ).id;
    });
    expect(screen.getByTestId('probe')).toHaveTextContent('true|ready|false|1');
    expect(Object.keys(state.settings.reminderIds)).toEqual([id]);

    await act(() => state.reschedule(id, { staffId: 'st-amara', startsAt: new Date(2027, 2, 3, 14).toISOString() }));
    expect(new Date(state.bookings[0].startsAt).getHours()).toBe(14);

    await act(() => state.cancel(id));
    expect(state.bookings[0].status).toBe('cancelled');
    expect(state.settings.reminderIds).toEqual({});

    await act(() => state.signOut());
    expect(state.session).toBeNull();
    expect(state.bookings).toEqual([]);
    expect(state.onboarded).toBe(true);
  });

  it('restores a saved session and settings after a restart', async () => {
    const first = api();
    await mount(first);
    await act(() => state.signIn('sara.malik@example.com', 'demo1234'));
    await act(() => state.updateSettings({ theme: 'dark' }));
    await act(() =>
      state.book({ serviceId: 'sv-cut', staffId: 'st-amara', startsAt: new Date(2027, 2, 3, 10).toISOString() }),
    );

    // Restart while the bookings endpoint is unreachable: bookings come from the device cache.
    await mount({ ...api(), listMyBookings: () => Promise.reject(new Error('network')) });
    expect(state.session?.user.email).toBe('sara.malik@example.com');
    expect(state.settings.theme).toBe('dark');
    expect(state.bookings).toHaveLength(1);
  });

  it('falls back to cached data when the network fails, and errors when there is no cache', async () => {
    const offline: BookingApi = {
      ...api(),
      listServices: () => Promise.reject(new Error('network')),
    };
    await mount(offline);
    expect(state.catalogState).toBe('error');

    await mount(api()); // fills the cache
    await mount(offline);
    expect(state.catalogState).toBe('ready');
    expect(state.offline).toBe(true);
  });

  it('clears everything on "sign out and clear data"', async () => {
    await mount(api());
    await act(() => state.completeOnboarding());
    await act(() => state.signIn('sara.malik@example.com', 'demo1234'));
    await act(() => state.signOut(true));
    expect(state.onboarded).toBe(false);
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });

  it('throws a clear error when used outside the provider', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(render(<Probe />)).rejects.toThrow('useAppState must be used inside AppStateProvider');
    spy.mockRestore();
  });
});
