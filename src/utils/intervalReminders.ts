import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { IntervalReminder } from '../types/models';
import { NotificationResult, registerNotificationHandler } from './reminders';

// Versioned channel ID so Android picks up MAX importance + strong vibration immediately
const INTERVAL_CHANNEL_ID = 'tick_intervals_v2';
const INTERVAL_VIBRATION_PATTERN = [0, 450, 180, 450, 180, 650];

export async function ensureIntervalNotificationChannel(): Promise<boolean> {
  try {
    registerNotificationHandler();
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(INTERVAL_CHANNEL_ID, {
        name: 'Continuous Reminders',
        description: 'Loud heads-up notifications with vibration for interval reminders',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: INTERVAL_VIBRATION_PATTERN,
        enableVibrate: true,
        enableLights: true,
        sound: 'default',
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        bypassDnd: false,
      });
    }
    const { status: existing } = await Notifications.getPermissionsAsync();
    if (existing === 'granted') return true;
    const { status } = await Notifications.requestPermissionsAsync();
    return status === 'granted';
  } catch (error) {
    console.warn('Interval notification permission check failed:', error);
    return false;
  }
}

export async function getIntervalNotificationPermissionStatus(): Promise<{
  granted: boolean;
  canAskAgain: boolean;
}> {
  try {
    const res = await Notifications.getPermissionsAsync();
    return {
      granted: res.status === 'granted',
      canAskAgain: res.canAskAgain ?? true,
    };
  } catch {
    return { granted: false, canAskAgain: true };
  }
}

/**
 * Schedules a repeating high-priority local interval notification (e.g., every 40 min)
 * so reminders pop up with sound and strong vibration even when the app is closed.
 */
export async function scheduleIntervalNotification(
  reminder: IntervalReminder
): Promise<string | undefined> {
  if (!reminder.enabled || reminder.intervalMinutes < 1) return undefined;
  try {
    const granted = await ensureIntervalNotificationChannel();
    if (!granted) return undefined;

    const seconds = Math.max(60, Math.round(reminder.intervalMinutes * 60));
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: reminder.title,
        body: `Time for your ${reminder.intervalMinutes}-min reminder`,
        sound: 'default',
        vibrate: INTERVAL_VIBRATION_PATTERN,
        priority: Notifications.AndroidNotificationPriority.MAX,
        data: {
          intervalReminderId: reminder.id,
          type: 'interval',
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds,
        repeats: true,
        channelId: INTERVAL_CHANNEL_ID,
      },
    });
    return id;
  } catch (error) {
    console.warn('Failed to schedule interval notification:', error);
    return undefined;
  }
}

/**
 * Fires an actual high-priority heads-up notification immediately on the phone
 * (tagged `interval_display` so foreground listeners never re-trigger).
 */
export async function fireImmediateIntervalNotification(
  reminder: Pick<IntervalReminder, 'id' | 'title' | 'intervalMinutes'>
): Promise<NotificationResult> {
  try {
    const granted = await ensureIntervalNotificationChannel();
    if (!granted) {
      return {
        ok: false,
        permissionDenied: true,
        error: 'Notifications are disabled for this app on your phone.',
      };
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title: reminder.title,
        body: `Every ${reminder.intervalMinutes} min reminder — tap Done to reset`,
        sound: 'default',
        vibrate: INTERVAL_VIBRATION_PATTERN,
        priority: Notifications.AndroidNotificationPriority.MAX,
        data: {
          intervalReminderId: reminder.id,
          type: 'interval_display',
        },
      },
      trigger:
        Platform.OS === 'android'
          ? { channelId: INTERVAL_CHANNEL_ID }
          : null,
    });
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn('Failed to fire immediate interval notification:', message);
    return { ok: false, error: message };
  }
}

export async function cancelIntervalNotification(notificationId?: string): Promise<void> {
  if (!notificationId) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch (error) {
    console.warn('Failed to cancel interval notification:', error);
  }
}
