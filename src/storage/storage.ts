import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ActiveTimerState,
  AppSettings,
  BrainDumpItem,
  ChecklistTemplate,
  CompletionHistoryEntry,
  FocusDayPlan,
  FocusSession,
  IntervalReminder,
  Note,
  Task,
  TaskList,
  TaskReminder,
  WeekdayKey,
} from '../types/models';
import { readStoreFile, writeStoreFileAtomic } from './fileStore';

export const STORAGE_KEYS = {
  V1_TASKS: '@tick_tasks_v1',
  MIGRATED_V2: '@tick_v2_migrated',
  TASKS: '@tick_v2_tasks',
  LISTS: '@tick_v2_lists',
  NOTES: '@tick_v2_notes',
  BRAIN_DUMP: '@tick_v2_brain_dump',
  TEMPLATES: '@tick_v2_templates',
  FOCUS_SESSIONS: '@tick_v2_focus_sessions',
  COMPLETION_HISTORY: '@tick_v2_completion_history',
  REMINDERS: '@tick_v2_reminders',
  FOCUS_DAYS: '@tick_v2_focus_days',
  INTERVAL_REMINDERS: '@tick_v2_interval_reminders',
  ACTIVE_TIMER: '@tick_v2_active_timer',
  SETTINGS: '@tick_v2_settings',
} as const;

export const WEEKDAY_ORDER: { key: WeekdayKey; full: string; short: string; jsDay: number }[] = [
  { key: 'monday', full: 'Monday', short: 'Mon', jsDay: 1 },
  { key: 'tuesday', full: 'Tuesday', short: 'Tue', jsDay: 2 },
  { key: 'wednesday', full: 'Wednesday', short: 'Wed', jsDay: 3 },
  { key: 'thursday', full: 'Thursday', short: 'Thu', jsDay: 4 },
  { key: 'friday', full: 'Friday', short: 'Fri', jsDay: 5 },
  { key: 'saturday', full: 'Saturday', short: 'Sat', jsDay: 6 },
  { key: 'sunday', full: 'Sunday', short: 'Sun', jsDay: 0 },
];

export const DEFAULT_FOCUS_DAYS: FocusDayPlan[] = WEEKDAY_ORDER.map((w) => ({
  day: w.key,
  label: '',
  exercises: [],
}));

export const DEFAULT_LISTS: TaskList[] = [
  { id: 'inbox', name: 'Inbox', color: '#111827', createdAt: 0 },
];

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  pomodoroMinutes: 25,
  shortBreakMinutes: 5,
  notificationsEnabled: true,
};

export const DEFAULT_TIMER: ActiveTimerState = {
  mode: 'pomodoro',
  durationSeconds: 25 * 60,
  endTimestamp: null,
  remainingSeconds: 25 * 60,
  isRunning: false,
};

interface LegacyV1Task {
  id: string;
  title: string;
  completed: boolean;
  createdAt: number;
}

export interface StorageRecoveryIssue {
  key: string;
  status: 'recovered_shadow' | 'corrupted_locked';
  message: string;
}

export interface ReadResult<T> {
  value: T;
  issue?: StorageRecoveryIssue;
}

// Keys that failed to parse from BOTH primary and shadow copies.
// Refusing to overwrite them prevents silently wiping raw recoverable data with `[]`.
const lockedCorruptKeys = new Set<string>();

// Per-key serialized write queue so rapid typing never writes stale data out-of-order.
const inFlightByKey = new Map<string, Promise<void>>();
const pendingPayloadByKey = new Map<string, string>();
let writeErrorListener: ((key: string, error: unknown) => void) | null = null;

export function setStorageWriteErrorListener(
  listener: ((key: string, error: unknown) => void) | null
): void {
  writeErrorListener = listener;
}

export function getLockedCorruptKeys(): string[] {
  return Array.from(lockedCorruptKeys);
}

export function unlockCorruptKey(key: string): void {
  lockedCorruptKeys.delete(key);
}

export function unlockAllCorruptKeys(): void {
  lockedCorruptKeys.clear();
}

function shadowKeyOf(key: string): string {
  return `${key}_bak`;
}

function matchesFallbackShape<T>(parsed: unknown, fallback: T): parsed is T {
  if (Array.isArray(fallback)) {
    return Array.isArray(parsed);
  }
  if (fallback !== null && typeof fallback === 'object') {
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
  }
  return parsed !== undefined;
}

async function quarantineCorruptRaw(key: string, raw: string): Promise<void> {
  try {
    await writeStoreFileAtomic(`${key}_corrupt_last`, raw);
  } catch {
    // Non-fatal: keep primary intact via lockedCorruptKeys
  }
}

/**
 * Migrates legacy v1 tasks (@tick_tasks_v1) into Tweaky's unlimited file store if needed.
 * Leaves legacy AsyncStorage rows untouched as an extra safety copy.
 */
export async function migrateV1TasksIfNeeded(): Promise<Task[] | null> {
  try {
    const alreadyMigrated = await AsyncStorage.getItem(STORAGE_KEYS.MIGRATED_V2);
    if (alreadyMigrated === 'true') {
      return null;
    }

    const rawV1 = await AsyncStorage.getItem(STORAGE_KEYS.V1_TASKS);
    let migratedTasks: Task[] = [];

    if (rawV1) {
      const parsed = JSON.parse(rawV1);
      if (Array.isArray(parsed)) {
        migratedTasks = parsed.map((item: LegacyV1Task, index: number) => ({
          id: String(item.id ?? `${Date.now()}-${index}`),
          title: String(item.title ?? ''),
          completed: Boolean(item.completed),
          createdAt: Number(item.createdAt ?? Date.now()),
          updatedAt: Number(item.createdAt ?? Date.now()),
          completedAt: item.completed ? Number(item.createdAt ?? Date.now()) : undefined,
          listId: 'inbox',
          tags: [],
          priority: 'medium',
          recurrence: 'none',
          pinned: false,
          archived: false,
          order: index,
          subtasks: [],
        }));
      }
    }

    if (migratedTasks.length > 0) {
      const serialized = JSON.stringify(migratedTasks);
      await writeStoreFileAtomic(STORAGE_KEYS.TASKS, serialized);
      await writeStoreFileAtomic(shadowKeyOf(STORAGE_KEYS.TASKS), serialized);
      await AsyncStorage.setItem(STORAGE_KEYS.TASKS, serialized).catch(() => {});
    }
    await AsyncStorage.setItem(STORAGE_KEYS.MIGRATED_V2, 'true');
    return migratedTasks;
  } catch (error) {
    console.warn('v1->v2 migration failed:', error);
    return null;
  }
}

async function readRawWithLegacyMigration(key: string): Promise<string | null> {
  // 1. Primary unlimited document file store
  const fileRaw = await readStoreFile(key);
  if (fileRaw !== null) {
    return fileRaw;
  }

  // 2. Seamless one-time migration from legacy AsyncStorage into file store
  const legacyRaw = await AsyncStorage.getItem(key);
  if (legacyRaw !== null) {
    try {
      await writeStoreFileAtomic(key, legacyRaw);
      await writeStoreFileAtomic(shadowKeyOf(key), legacyRaw);
    } catch (error) {
      console.warn(`Legacy migration copy failed for ${key}:`, error);
    }
    return legacyRaw;
  }

  return null;
}

async function readShadowRaw(key: string): Promise<string | null> {
  const shadowFile = await readStoreFile(shadowKeyOf(key));
  if (shadowFile !== null) return shadowFile;
  return AsyncStorage.getItem(shadowKeyOf(key));
}

/**
 * Reads JSON from Tweaky's unlimited file store with automatic legacy AsyncStorage
 * migration, shadow-backup recovery, and corruption quarantine.
 * Never allows a broken read to be silently overwritten by empty defaults.
 */
export async function readJsonDetailed<T>(key: string, fallback: T): Promise<ReadResult<T>> {
  let raw: string | null = null;
  let primaryFailed = false;

  try {
    raw = await readRawWithLegacyMigration(key);
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      if (matchesFallbackShape(parsed, fallback)) {
        lockedCorruptKeys.delete(key);
        return { value: parsed };
      }
      primaryFailed = true;
      await quarantineCorruptRaw(key, raw);
    }
  } catch (error) {
    console.warn(`Primary read failed for ${key}:`, error);
    primaryFailed = true;
    if (raw !== null) {
      await quarantineCorruptRaw(key, raw);
    }
  }

  if (primaryFailed) {
    // Attempt automatic recovery from shadow copy (file store first, then legacy AsyncStorage)
    try {
      const shadowRaw = await readShadowRaw(key);
      if (shadowRaw !== null) {
        const shadowParsed: unknown = JSON.parse(shadowRaw);
        if (matchesFallbackShape(shadowParsed, fallback)) {
          lockedCorruptKeys.delete(key);
          // Repair primary file right away
          await writeStoreFileAtomic(key, shadowRaw).catch(() => {});
          return {
            value: shadowParsed,
            issue: {
              key,
              status: 'recovered_shadow',
              message: `Recovered ${key.replace('@tick_v2_', '')} from backup copy.`,
            },
          };
        }
      }
    } catch (shadowError) {
      console.warn(`Shadow read failed for ${key}:`, shadowError);
    }

    // Both primary and shadow failed — lock key so startup effects won't erase raw data!
    lockedCorruptKeys.add(key);
    return {
      value: fallback,
      issue: {
        key,
        status: 'corrupted_locked',
        message: `Could not read ${key.replace('@tick_v2_', '')}. Saving is paused for that collection to protect existing raw data.`,
      },
    };
  }

  return { value: fallback };
}

export async function readJson<T>(key: string, fallback: T): Promise<T> {
  const result = await readJsonDetailed(key, fallback);
  return result.value;
}

async function drainWriteQueue(key: string): Promise<void> {
  while (pendingPayloadByKey.has(key)) {
    const payload = pendingPayloadByKey.get(key)!;
    pendingPayloadByKey.delete(key);
    try {
      // Atomic file write primary first, then mirror to shadow `.bak` file
      await writeStoreFileAtomic(key, payload);
      await writeStoreFileAtomic(shadowKeyOf(key), payload);
    } catch (error) {
      console.warn(`Failed to write ${key}:`, error);
      writeErrorListener?.(key, error);
    }
  }
}

/**
 * Serialized, atomic, shadow-backed document file store writer.
 * - Scales to available phone storage.
 * - Refuses to overwrite a locked corrupted key until explicitly unlocked or restored.
 * - Guarantees latest payload always wins under rapid keystrokes (no out-of-order races).
 * - Mirrors every successful write to `${key}_bak` for crash recovery.
 */
export function writeJson<T>(key: string, value: T, options?: { force?: boolean }): Promise<void> {
  if (lockedCorruptKeys.has(key) && !options?.force) {
    return Promise.resolve();
  }
  if (options?.force) {
    lockedCorruptKeys.delete(key);
  }

  let serialized: string;
  try {
    serialized = JSON.stringify(value);
    if (serialized === undefined) {
      return Promise.resolve();
    }
  } catch (error) {
    console.warn(`Failed to serialize ${key}:`, error);
    writeErrorListener?.(key, error);
    return Promise.resolve();
  }

  pendingPayloadByKey.set(key, serialized);
  const existing = inFlightByKey.get(key);
  if (existing) {
    return existing;
  }

  const run = drainWriteQueue(key).finally(() => {
    inFlightByKey.delete(key);
    // In case a new write slipped in right between loop exit and finally
    if (pendingPayloadByKey.has(key) && !inFlightByKey.has(key)) {
      const nextRun = drainWriteQueue(key).finally(() => {
        inFlightByKey.delete(key);
      });
      inFlightByKey.set(key, nextRun);
    }
  });
  inFlightByKey.set(key, run);
  return run;
}

/**
 * Waits for every queued file store write to finish committing to disk.
 */
export async function flushAllPendingWrites(): Promise<void> {
  const active = Array.from(inFlightByKey.values());
  if (active.length > 0) {
    await Promise.allSettled(active);
  }
}

export interface LoadedAppData {
  tasks: Task[];
  lists: TaskList[];
  notes: Note[];
  brainDump: BrainDumpItem[];
  templates: ChecklistTemplate[];
  focusSessions: FocusSession[];
  completionHistory: CompletionHistoryEntry[];
  reminders: TaskReminder[];
  focusDays: FocusDayPlan[];
  intervalReminders: IntervalReminder[];
  activeTimer: ActiveTimerState;
  settings: AppSettings;
  recoveryIssues: StorageRecoveryIssue[];
}

function normalizeFocusDays(raw: FocusDayPlan[]): FocusDayPlan[] {
  const byDay = new Map<WeekdayKey, FocusDayPlan>();
  for (const item of raw) {
    if (item && item.day) {
      byDay.set(item.day, {
        day: item.day,
        label: typeof item.label === 'string' ? item.label : '',
        dueDate: typeof item.dueDate === 'number' ? item.dueDate : undefined,
        color: typeof item.color === 'string' ? item.color : undefined,
        exercises: Array.isArray(item.exercises) ? item.exercises : [],
      });
    }
  }
  return DEFAULT_FOCUS_DAYS.map((fallback) => byDay.get(fallback.day) ?? fallback);
}

export async function loadAllAppData(): Promise<LoadedAppData> {
  await migrateV1TasksIfNeeded();

  const [
    tasksRes,
    listsRes,
    notesRes,
    brainDumpRes,
    templatesRes,
    focusSessionsRes,
    completionHistoryRes,
    remindersRes,
    focusDaysRes,
    intervalRemindersRes,
    activeTimerRes,
    settingsRes,
  ] = await Promise.all([
    readJsonDetailed<Task[]>(STORAGE_KEYS.TASKS, []),
    readJsonDetailed<TaskList[]>(STORAGE_KEYS.LISTS, DEFAULT_LISTS),
    readJsonDetailed<Note[]>(STORAGE_KEYS.NOTES, []),
    readJsonDetailed<BrainDumpItem[]>(STORAGE_KEYS.BRAIN_DUMP, []),
    readJsonDetailed<ChecklistTemplate[]>(STORAGE_KEYS.TEMPLATES, []),
    readJsonDetailed<FocusSession[]>(STORAGE_KEYS.FOCUS_SESSIONS, []),
    readJsonDetailed<CompletionHistoryEntry[]>(STORAGE_KEYS.COMPLETION_HISTORY, []),
    readJsonDetailed<TaskReminder[]>(STORAGE_KEYS.REMINDERS, []),
    readJsonDetailed<FocusDayPlan[]>(STORAGE_KEYS.FOCUS_DAYS, DEFAULT_FOCUS_DAYS),
    readJsonDetailed<IntervalReminder[]>(STORAGE_KEYS.INTERVAL_REMINDERS, []),
    readJsonDetailed<ActiveTimerState>(STORAGE_KEYS.ACTIVE_TIMER, DEFAULT_TIMER),
    readJsonDetailed<AppSettings>(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS),
  ]);

  const recoveryIssues: StorageRecoveryIssue[] = [];
  for (const res of [
    tasksRes,
    listsRes,
    notesRes,
    brainDumpRes,
    templatesRes,
    focusSessionsRes,
    completionHistoryRes,
    remindersRes,
    focusDaysRes,
    intervalRemindersRes,
    activeTimerRes,
    settingsRes,
  ]) {
    if (res.issue) recoveryIssues.push(res.issue);
  }

  return {
    tasks: tasksRes.value,
    lists: listsRes.value.length > 0 ? listsRes.value : DEFAULT_LISTS,
    notes: notesRes.value,
    brainDump: brainDumpRes.value,
    templates: templatesRes.value,
    focusSessions: focusSessionsRes.value,
    completionHistory: completionHistoryRes.value,
    reminders: remindersRes.value,
    focusDays: normalizeFocusDays(focusDaysRes.value),
    intervalReminders: intervalRemindersRes.value,
    activeTimer: activeTimerRes.value,
    settings: { ...DEFAULT_SETTINGS, ...settingsRes.value },
    recoveryIssues,
  };
}
