import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { Share } from 'react-native';
import {
  ExerciseItem,
  ExerciseType,
  ExerciseVideo,
  FocusDayPlan,
  IntervalReminder,
  Note,
  NoteChecklistItem,
  Priority,
  RecurrenceRule,
  Subtask,
  Task,
  TaskList,
  TaskReminder,
  TickBackupData,
  WeekdayKey,
} from '../types/models';

const BACKUP_FOLDER = 'tick_backups';
const MAX_AUTO_SNAPSHOTS = 7;
const MAX_BACKUP_FILE_BYTES = 10 * 1024 * 1024; // 10 MB safety cap

const VALID_PRIORITIES = new Set<Priority>(['low', 'medium', 'high']);
const VALID_RECURRENCE = new Set<RecurrenceRule>(['none', 'daily', 'weekly', 'monthly', 'custom']);
const VALID_WEEKDAYS = new Set<WeekdayKey>([
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
]);
const VALID_EXERCISE_TYPES = new Set<ExerciseType>([
  'Strength',
  'Cardio',
  'Mobility',
  'Core',
  'Warm-up',
]);

export interface LocalSnapshotInfo {
  name: string;
  uri: string;
  size: number;
  createdAt: number;
  isAuto: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isSafeLocalUri(uri: unknown): uri is string {
  if (typeof uri !== 'string' || uri.trim().length === 0) return false;
  return uri.startsWith('file://') || uri.startsWith('content://');
}

function asFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function sanitizeSubtask(raw: unknown): Subtask | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.title !== 'string') {
    return null;
  }
  return {
    id: raw.id,
    title: raw.title,
    completed: Boolean(raw.completed),
  };
}

function sanitizeNoteCheckItem(raw: unknown): NoteChecklistItem | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.text !== 'string') {
    return null;
  }
  return {
    id: raw.id,
    text: raw.text,
    checked: Boolean(raw.checked),
  };
}

function sanitizeList(raw: unknown): TaskList | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.name !== 'string') {
    return null;
  }
  return {
    id: raw.id,
    name: raw.name,
    color: typeof raw.color === 'string' ? raw.color : '#111827',
    createdAt: asFiniteNumber(raw.createdAt, Date.now()),
  };
}

function sanitizeTask(raw: unknown, validListIds: Set<string>, index: number): Task | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.title !== 'string') {
    return null;
  }
  const now = Date.now();
  const priority: Priority = VALID_PRIORITIES.has(raw.priority as Priority)
    ? (raw.priority as Priority)
    : 'medium';
  const recurrence: RecurrenceRule = VALID_RECURRENCE.has(raw.recurrence as RecurrenceRule)
    ? (raw.recurrence as RecurrenceRule)
    : 'none';
  const listId =
    typeof raw.listId === 'string' && validListIds.has(raw.listId) ? raw.listId : 'inbox';

  return {
    id: raw.id,
    title: raw.title,
    completed: Boolean(raw.completed),
    createdAt: asFiniteNumber(raw.createdAt, now),
    updatedAt: asFiniteNumber(raw.updatedAt, now),
    completedAt: typeof raw.completedAt === 'number' ? raw.completedAt : undefined,
    listId,
    color: typeof raw.color === 'string' ? raw.color : undefined,
    category: typeof raw.category === 'string' ? raw.category : undefined,
    tags: Array.isArray(raw.tags)
      ? raw.tags.filter((t): t is string => typeof t === 'string')
      : [],
    priority,
    effort:
      raw.effort === 'quick' || raw.effort === 'medium' || raw.effort === 'deep'
        ? raw.effort
        : undefined,
    estimatedMinutes:
      typeof raw.estimatedMinutes === 'number' && Number.isFinite(raw.estimatedMinutes)
        ? raw.estimatedMinutes
        : undefined,
    dueDate: typeof raw.dueDate === 'number' ? raw.dueDate : undefined,
    recurrence,
    customIntervalDays:
      typeof raw.customIntervalDays === 'number' ? raw.customIntervalDays : undefined,
    recurrenceGeneratedFor:
      typeof raw.recurrenceGeneratedFor === 'number' ? raw.recurrenceGeneratedFor : undefined,
    reminderNotificationId: undefined,
    pinned: Boolean(raw.pinned),
    archived: Boolean(raw.archived),
    order: asFiniteNumber(raw.order, index),
    subtasks: Array.isArray(raw.subtasks)
      ? raw.subtasks.map(sanitizeSubtask).filter((s): s is Subtask => s !== null)
      : [],
  };
}

function sanitizeNote(raw: unknown): Note | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.title !== 'string') {
    return null;
  }
  const now = Date.now();
  return {
    id: raw.id,
    title: raw.title,
    body: typeof raw.body === 'string' ? raw.body : '',
    checklist: Array.isArray(raw.checklist)
      ? raw.checklist
          .map(sanitizeNoteCheckItem)
          .filter((item): item is NoteChecklistItem => item !== null)
      : [],
    color: typeof raw.color === 'string' ? raw.color : undefined,
    category: typeof raw.category === 'string' ? raw.category : undefined,
    tags: Array.isArray(raw.tags)
      ? raw.tags.filter((t): t is string => typeof t === 'string')
      : [],
    pinned: Boolean(raw.pinned),
    archived: Boolean(raw.archived),
    createdAt: asFiniteNumber(raw.createdAt, now),
    updatedAt: asFiniteNumber(raw.updatedAt, now),
  };
}

function sanitizeReminder(raw: unknown): TaskReminder | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.taskId !== 'string') {
    return null;
  }
  if (typeof raw.triggerAt !== 'number' || !Number.isFinite(raw.triggerAt)) {
    return null;
  }
  return {
    id: raw.id,
    taskId: raw.taskId,
    triggerAt: raw.triggerAt,
    type: raw.type === 'alarm' ? 'alarm' : 'notification',
    recurrence: VALID_RECURRENCE.has(raw.recurrence as RecurrenceRule)
      ? (raw.recurrence as RecurrenceRule)
      : 'none',
    notificationId: undefined,
    soundUri: isSafeLocalUri(raw.soundUri) ? raw.soundUri : undefined,
    soundName: typeof raw.soundName === 'string' ? raw.soundName : undefined,
    vibrate: raw.vibrate !== false,
    gradualVolume: Boolean(raw.gradualVolume),
    enabled: Boolean(raw.enabled),
    snoozedUntil: typeof raw.snoozedUntil === 'number' ? raw.snoozedUntil : undefined,
  };
}

function sanitizeExercise(raw: unknown): ExerciseItem | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.name !== 'string') {
    return null;
  }
  const type: ExerciseType = VALID_EXERCISE_TYPES.has(raw.type as ExerciseType)
    ? (raw.type as ExerciseType)
    : 'Strength';
  const videos: ExerciseVideo[] = Array.isArray(raw.videos)
    ? raw.videos
        .filter((v): v is Record<string, unknown> => isRecord(v) && isSafeLocalUri(v.uri))
        .map((v) => ({
          uri: v.uri as string,
          name: typeof v.name === 'string' ? v.name : 'Demonstration Video',
          width: typeof v.width === 'number' ? v.width : undefined,
          height: typeof v.height === 'number' ? v.height : undefined,
        }))
    : [];
  const imageUris = Array.isArray(raw.imageUris)
    ? raw.imageUris.filter(isSafeLocalUri)
    : [];
  return {
    id: raw.id,
    name: raw.name,
    type,
    setsReps: typeof raw.setsReps === 'string' ? raw.setsReps : undefined,
    notes: typeof raw.notes === 'string' ? raw.notes : undefined,
    imageUris,
    imageDimensions: isRecord(raw.imageDimensions)
      ? (raw.imageDimensions as ExerciseItem['imageDimensions'])
      : undefined,
    videos: videos.length > 0 ? videos : undefined,
    videoUri: isSafeLocalUri(raw.videoUri) ? raw.videoUri : undefined,
    videoName: typeof raw.videoName === 'string' ? raw.videoName : undefined,
    createdAt: asFiniteNumber(raw.createdAt, Date.now()),
  };
}

function sanitizeFocusDay(raw: unknown): FocusDayPlan | null {
  if (!isRecord(raw) || !VALID_WEEKDAYS.has(raw.day as WeekdayKey)) {
    return null;
  }
  return {
    day: raw.day as WeekdayKey,
    label: typeof raw.label === 'string' ? raw.label : '',
    dueDate: typeof raw.dueDate === 'number' ? raw.dueDate : undefined,
    color: typeof raw.color === 'string' ? raw.color : undefined,
    exercises: Array.isArray(raw.exercises)
      ? raw.exercises.map(sanitizeExercise).filter((e): e is ExerciseItem => e !== null)
      : [],
  };
}

function sanitizeIntervalReminder(raw: unknown): IntervalReminder | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.title !== 'string') {
    return null;
  }
  const intervalMinutes = asFiniteNumber(raw.intervalMinutes, 0);
  if (intervalMinutes < 1) return null;
  const now = Date.now();
  return {
    id: raw.id,
    title: raw.title,
    intervalMinutes: Math.round(intervalMinutes),
    enabled: Boolean(raw.enabled),
    nextTriggerAt: asFiniteNumber(raw.nextTriggerAt, now + intervalMinutes * 60000),
    notificationId: undefined,
    completedCount: asFiniteNumber(raw.completedCount, 0),
    createdAt: asFiniteNumber(raw.createdAt, now),
  };
}

function ensureBackupDir(): Directory {
  const dir = new Directory(Paths.document, BACKUP_FOLDER);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function buildBackupFilename(ts: number): string {
  const d = new Date(ts);
  return `tweaky-backup-${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(
    d.getDate()
  )}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}.json`;
}

function buildDailyAutoFilename(ts: number): string {
  const d = new Date(ts);
  return `tweaky-auto-${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}.json`;
}

function hasAnyUserData(data: TickBackupData): boolean {
  const exercises = Array.isArray(data.focusDays)
    ? data.focusDays.reduce((sum, d) => sum + (d.exercises?.length ?? 0), 0)
    : 0;
  return (
    data.tasks.length > 0 ||
    data.notes.length > 0 ||
    exercises > 0 ||
    (data.intervalReminders?.length ?? 0) > 0 ||
    (data.reminders?.length ?? 0) > 0 ||
    data.lists.length > 1
  );
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validateBackupData(raw: unknown): TickBackupData | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (!Array.isArray(raw.tasks) || !Array.isArray(raw.lists) || !Array.isArray(raw.notes)) {
    return null;
  }

  const lists = raw.lists.map(sanitizeList).filter((l): l is TaskList => l !== null);
  if (lists.length === 0) {
    lists.push({ id: 'inbox', name: 'Inbox', color: '#111827', createdAt: 0 });
  }
  if (!lists.some((l) => l.id === 'inbox')) {
    lists.unshift({ id: 'inbox', name: 'Inbox', color: '#111827', createdAt: 0 });
  }
  const validListIds = new Set(lists.map((l) => l.id));

  const tasks = raw.tasks
    .map((t, idx) => sanitizeTask(t, validListIds, idx))
    .filter((t): t is Task => t !== null);
  const notes = raw.notes.map(sanitizeNote).filter((n): n is Note => n !== null);
  const reminders = Array.isArray(raw.reminders)
    ? raw.reminders.map(sanitizeReminder).filter((r): r is TaskReminder => r !== null)
    : [];
  const focusDays = Array.isArray(raw.focusDays)
    ? raw.focusDays.map(sanitizeFocusDay).filter((d): d is FocusDayPlan => d !== null)
    : undefined;
  const intervalReminders = Array.isArray(raw.intervalReminders)
    ? raw.intervalReminders
        .map(sanitizeIntervalReminder)
        .filter((r): r is IntervalReminder => r !== null)
    : undefined;

  const rawSettings = isRecord(raw.settings) ? raw.settings : {};
  const theme =
    rawSettings.theme === 'light' ||
    rawSettings.theme === 'dark' ||
    rawSettings.theme === 'system'
      ? rawSettings.theme
      : 'system';

  return {
    version: 2,
    exportedAt: asFiniteNumber(raw.exportedAt, Date.now()),
    tasks,
    lists,
    notes,
    brainDump: Array.isArray(raw.brainDump) ? (raw.brainDump as TickBackupData['brainDump']) : [],
    templates: Array.isArray(raw.templates) ? (raw.templates as TickBackupData['templates']) : [],
    focusSessions: Array.isArray(raw.focusSessions)
      ? (raw.focusSessions as TickBackupData['focusSessions'])
      : [],
    completionHistory: Array.isArray(raw.completionHistory)
      ? (raw.completionHistory as TickBackupData['completionHistory'])
      : [],
    reminders,
    focusDays,
    intervalReminders,
    settings: {
      theme,
      pomodoroMinutes: asFiniteNumber(rawSettings.pomodoroMinutes, 25),
      shortBreakMinutes: asFiniteNumber(rawSettings.shortBreakMinutes, 5),
      notificationsEnabled: rawSettings.notificationsEnabled !== false,
    },
  };
}

export function getBackupSummary(data: TickBackupData): string {
  const exerciseCount = Array.isArray(data.focusDays)
    ? data.focusDays.reduce((sum, day) => sum + (day.exercises?.length ?? 0), 0)
    : 0;
  const intervalCount = Array.isArray(data.intervalReminders)
    ? data.intervalReminders.length
    : 0;
  const parts = [
    `${data.tasks.length} task${data.tasks.length === 1 ? '' : 's'}`,
    `${data.notes.length} note${data.notes.length === 1 ? '' : 's'}`,
  ];
  if (exerciseCount > 0) {
    parts.push(`${exerciseCount} exercise${exerciseCount === 1 ? '' : 's'}`);
  }
  if (intervalCount > 0) {
    parts.push(`${intervalCount} interval${intervalCount === 1 ? '' : 's'}`);
  }
  return parts.join(', ');
}

export async function saveLocalBackupSnapshot(
  data: TickBackupData
): Promise<LocalSnapshotInfo> {
  const dir = ensureBackupDir();
  const now = Date.now();
  const name = buildBackupFilename(now);
  const file = new File(dir, name);
  const payload = JSON.stringify(data, null, 2);
  file.create({ overwrite: true });
  await file.write(payload);
  return {
    name,
    uri: file.uri,
    size: file.size || payload.length,
    createdAt: file.lastModified ?? now,
    isAuto: false,
  };
}

/**
 * Maintains a daily rotating automatic JSON backup on disk (up to 7 days)
 * so data survives even if AsyncStorage SQLite is ever corrupted.
 * Refuses to overwrite an existing non-empty backup with an empty dataset.
 */
export async function saveAutoBackupSnapshot(data: TickBackupData): Promise<number | null> {
  try {
    if (!hasAnyUserData(data)) {
      return null;
    }
    const dir = ensureBackupDir();
    const now = Date.now();
    const name = buildDailyAutoFilename(now);
    const file = new File(dir, name);
    const payload = JSON.stringify(data);
    file.create({ overwrite: true });
    await file.write(payload);

    const autoFiles = dir
      .list()
      .filter(
        (entry): entry is File =>
          entry instanceof File &&
          (entry.name.startsWith('tweaky-auto-') || entry.name.startsWith('tick-auto-')) &&
          entry.name.endsWith('.json')
      )
      .sort((a, b) => b.name.localeCompare(a.name));
    for (const stale of autoFiles.slice(MAX_AUTO_SNAPSHOTS)) {
      try {
        stale.delete();
      } catch {
        // Ignore pruning failures
      }
    }
    return now;
  } catch (error) {
    console.warn('Auto-backup snapshot failed:', error);
    return null;
  }
}

export function listLocalBackupSnapshots(): LocalSnapshotInfo[] {
  try {
    const dir = ensureBackupDir();
    const entries = dir.list();
    const snapshots: LocalSnapshotInfo[] = [];
    for (const entry of entries) {
      if (entry instanceof File && entry.name.endsWith('.json')) {
        snapshots.push({
          name: entry.name,
          uri: entry.uri,
          size: entry.size || 0,
          createdAt: entry.lastModified ?? entry.creationTime ?? 0,
          isAuto:
            entry.name.startsWith('tweaky-auto-') ||
            entry.name.startsWith('tick-auto-'),
        });
      }
    }
    return snapshots.sort((a, b) => b.createdAt - a.createdAt || b.name.localeCompare(a.name));
  } catch (error) {
    console.warn('Failed to list local snapshots:', error);
    return [];
  }
}

export async function readLocalBackupSnapshot(uri: string): Promise<TickBackupData> {
  const file = new File(uri);
  if (file.size && file.size > MAX_BACKUP_FILE_BYTES) {
    throw new Error('Backup file is too large (max 10 MB).');
  }
  const text = (await file.text()).replace(/^\uFEFF/, '');
  if (text.length > MAX_BACKUP_FILE_BYTES) {
    throw new Error('Backup file is too large (max 10 MB).');
  }
  const parsed: unknown = JSON.parse(text);
  const validated = validateBackupData(parsed);
  if (!validated) {
    throw new Error('This file is not a valid Tweaky backup.');
  }
  return validated;
}

export function deleteLocalBackupSnapshot(uri: string): void {
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch (error) {
    console.warn('Failed to delete snapshot:', error);
  }
}

export async function pickAndParseBackupFile(): Promise<TickBackupData | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
  });
  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }
  const asset = result.assets[0];
  if (asset.size && asset.size > MAX_BACKUP_FILE_BYTES) {
    throw new Error('Backup file is too large (max 10 MB).');
  }
  return readLocalBackupSnapshot(asset.uri);
}

export async function shareBackupJson(data: TickBackupData): Promise<void> {
  const json = JSON.stringify(data, null, 2);
  await Share.share({
    title: 'Tweaky Backup',
    message: json,
  });
}
