import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { TaskReminder } from '../types/models';

const REMINDERS_CHANNEL_ID = 'tick_reminders_v2';
const ALARMS_CHANNEL_ID = 'tick_alarms_v2';
const ALARM_VIBRATION_PATTERN = [0, 500, 250, 500, 250, 600];

export interface NotificationResult {
  ok: boolean;
  permissionDenied?: boolean;
  error?: string;
}

/**
 * Registers the foreground notification handler so Android shows heads-up banners
 * with sound even while the app is open on screen.
 */
export function registerNotificationHandler(): void {
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
        priority: Notifications.AndroidNotificationPriority.MAX,
      }),
    });
  } catch {
    // Ignore in environments where notification handler is unavailable
  }
}

registerNotificationHandler();

export async function getNotificationPermissionStatus(): Promise<{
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

export async function ensureNotificationPermissions(): Promise<boolean> {
  try {
    registerNotificationHandler();
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(REMINDERS_CHANNEL_ID, {
        name: 'Task Reminders',
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
        enableVibrate: true,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      });
      await Notifications.setNotificationChannelAsync(ALARMS_CHANNEL_ID, {
        name: 'Task Alarms',
        description: 'High-priority alarms with sound and vibration',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: ALARM_VIBRATION_PATTERN,
        enableVibrate: true,
        enableLights: true,
        sound: 'default',
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      });
    }

    const { status: existing } = await Notifications.getPermissionsAsync();
    if (existing === 'granted') return true;
    const { status } = await Notifications.requestPermissionsAsync();
    return status === 'granted';
  } catch (error) {
    console.warn('Notification permission check failed:', error);
    return false;
  }
}

export async function scheduleReminderNotification(
  reminder: TaskReminder,
  taskTitle: string
): Promise<string | undefined> {
  try {
    const granted = await ensureNotificationPermissions();
    if (!granted) return undefined;

    const targetTime = reminder.snoozedUntil ?? reminder.triggerAt;
    if (targetTime <= Date.now()) return undefined;

    const isAlarm = reminder.type === 'alarm';
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: isAlarm ? 'Tweaky Alarm' : 'Tweaky Reminder',
        body: taskTitle,
        sound: 'default',
        vibrate: isAlarm ? ALARM_VIBRATION_PATTERN : undefined,
        priority: isAlarm
          ? Notifications.AndroidNotificationPriority.MAX
          : Notifications.AndroidNotificationPriority.HIGH,
        data: {
          reminderId: reminder.id,
          taskId: reminder.taskId,
          type: reminder.type,
        },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(targetTime),
        channelId: isAlarm ? ALARMS_CHANNEL_ID : REMINDERS_CHANNEL_ID,
        ...(Platform.OS === 'android' && isAlarm ? { delivery: 'alarmClock' } : {}),
      },
    });
    return id;
  } catch (error) {
    console.warn('Failed to schedule notification:', error);
    return undefined;
  }
}

/**
 * Posts a real high-priority Android/iOS alarm notification immediately on the phone
 * (tagged `alarm_display` so foreground listeners never double-trigger the ringing screen).
 */
export async function fireImmediateAlarmNotification(
  taskTitle: string
): Promise<NotificationResult> {
  try {
    const granted = await ensureNotificationPermissions();
    if (!granted) {
      return {
        ok: false,
        permissionDenied: true,
        error: 'Notifications are disabled for this app on your phone.',
      };
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Tweaky Alarm',
        body: taskTitle || 'Alarm ringing',
        sound: 'default',
        vibrate: ALARM_VIBRATION_PATTERN,
        priority: Notifications.AndroidNotificationPriority.MAX,
        data: {
          type: 'alarm_display',
        },
      },
      trigger:
        Platform.OS === 'android'
          ? { channelId: ALARMS_CHANNEL_ID }
          : null,
    });
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.warn('Failed to fire immediate alarm notification:', message);
    return { ok: false, error: message };
  }
}

export async function cancelReminderNotification(notificationId?: string): Promise<void> {
  if (!notificationId) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch (error) {
    console.warn('Failed to cancel notification:', error);
  }
}

/**
 * Picks a local audio file and copies it into app document storage
 * so the URI remains valid across application restarts.
 */
export async function pickAndPersistAudioFile(): Promise<{
  uri: string;
  name: string;
} | null> {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: 'audio/*',
      copyToCacheDirectory: true,
    });
    if (result.canceled || !result.assets || result.assets.length === 0) {
      return null;
    }
    const asset = result.assets[0];
    const audioDir = new Directory(Paths.document, 'tick_audio');
    if (!audioDir.exists) {
      audioDir.create({ intermediates: true, idempotent: true });
    }
    const safeName = `${Date.now()}-${asset.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const srcFile = new File(asset.uri);
    const destFile = new File(audioDir, safeName);
    await srcFile.copy(destFile, { overwrite: true });
    return { uri: destFile.uri, name: asset.name };
  } catch (error) {
    console.warn('Audio pick failed:', error);
    return null;
  }
}
