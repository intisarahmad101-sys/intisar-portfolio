import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import * as reminders from '../src/notifications/reminders';

const NOW = new Date(2027, 2, 2, 9, 0);

function load(os: 'ios' | 'web') {
  Platform.OS = os;
  return reminders;
}

afterEach(() => jest.clearAllMocks());

describe('reminderTime', () => {
  const { reminderTime } = load('ios');
  it('reminds a day before, or two hours before for short notice', () => {
    expect(reminderTime(new Date(2027, 2, 4, 10), NOW)).toEqual(new Date(2027, 2, 3, 10));
    expect(reminderTime(new Date(2027, 2, 2, 15), NOW)).toEqual(new Date(2027, 2, 2, 13));
    expect(reminderTime(new Date(2027, 2, 2, 10), NOW)).toBeNull();
  });
});

describe('on a phone', () => {
  it('schedules a local reminder with the booking id', async () => {
    const m = load('ios');
    const id = await m.scheduleReminder({ id: 'b1', startsAt: new Date(2027, 2, 4, 10).toISOString() }, 'Haircut', NOW);
    expect(id).toBe('notification-id');
    const arg = (Notifications.scheduleNotificationAsync as jest.Mock).mock.calls[0][0];
    expect(arg.content.data).toEqual({ bookingId: 'b1' });
    expect(arg.content.body).toContain('Haircut at 10:00 AM');
    expect(arg.trigger.date).toEqual(new Date(2027, 2, 3, 10));
  });

  it('skips reminders that would be in the past', async () => {
    const m = load('ios');
    expect(
      await m.scheduleReminder({ id: 'b1', startsAt: new Date(2027, 2, 2, 9, 30).toISOString() }, 'Cut', NOW),
    ).toBeNull();
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('reads and requests permission, and cancels reminders', async () => {
    const m = load('ios');
    expect(await m.getPermissionState()).toBe('undetermined');
    expect(await m.requestPermission()).toBe('granted');
    await m.cancelReminder('n1');
    await m.cancelReminder(undefined);
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(1);
    m.configureNotificationHandler();
    expect(Notifications.setNotificationHandler).toHaveBeenCalled();
  });
});

describe('on the web preview', () => {
  it('reports notifications as unsupported and does nothing', async () => {
    const m = load('web');
    expect(await m.getPermissionState()).toBe('unsupported');
    expect(await m.requestPermission()).toBe('unsupported');
    expect(await m.scheduleReminder({ id: 'b', startsAt: new Date(2027, 2, 4).toISOString() }, 'x', NOW)).toBeNull();
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });
});
