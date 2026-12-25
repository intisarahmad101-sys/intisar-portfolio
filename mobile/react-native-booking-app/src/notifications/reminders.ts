import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { formatTime } from '../lib/dates';

export type PermissionState = 'granted' | 'denied' | 'undetermined' | 'unsupported';

/** Local notifications exist on iOS and Android only (not in the web preview). */
const supported = () => Platform.OS === 'ios' || Platform.OS === 'android';

/** Show reminders as banners even when the app is open. */
export function configureNotificationHandler(): void {
  if (!supported()) return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

export async function getPermissionState(): Promise<PermissionState> {
  if (!supported()) return 'unsupported';
  try {
    const { status } = await Notifications.getPermissionsAsync();
    return status as PermissionState;
  } catch {
    return 'unsupported';
  }
}

export async function requestPermission(): Promise<PermissionState> {
  if (!supported()) return 'unsupported';
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('reminders', {
        name: 'Appointment reminders',
        importance: AndroidImportance.DEFAULT,
      });
    }
    const { status } = await Notifications.requestPermissionsAsync();
    return status as PermissionState;
  } catch {
    return 'unsupported';
  }
}

/**
 * When to remind: 24 hours before, or 2 hours before for bookings made at short
 * notice. Returns null when even that moment has passed.
 */
export function reminderTime(startsAt: Date, now: Date): Date | null {
  const dayBefore = new Date(startsAt.getTime() - 24 * 3_600_000);
  if (dayBefore > now) return dayBefore;
  const twoHours = new Date(startsAt.getTime() - 2 * 3_600_000);
  return twoHours > now ? twoHours : null;
}

/** Schedule a local reminder. No push server or keys are involved. */
export async function scheduleReminder(
  booking: { id: string; startsAt: string },
  serviceName: string,
  now: Date = new Date(),
): Promise<string | null> {
  if (!supported()) return null;
  const start = new Date(booking.startsAt);
  const when = reminderTime(start, now);
  if (!when) return null;
  try {
    return await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Upcoming appointment',
        body: `${serviceName} at ${formatTime(start)}. Reply in the app if you need to change it.`,
        data: { bookingId: booking.id },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: when,
        channelId: 'reminders',
      },
    });
  } catch {
    return null;
  }
}

export async function cancelReminder(notificationId: string | undefined): Promise<void> {
  if (!supported() || !notificationId) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch {
    // already fired or removed
  }
}
