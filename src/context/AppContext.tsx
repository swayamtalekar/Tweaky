import * as Notifications from 'expo-notifications';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Alert, AppState, Linking, useColorScheme, Vibration } from 'react-native';
import {
  DEFAULT_FOCUS_DAYS,
  DEFAULT_LISTS,
  DEFAULT_SETTINGS,
  DEFAULT_TIMER,
  flushAllPendingWrites,
  getLockedCorruptKeys,
  loadAllAppData,
  setStorageWriteErrorListener,
  STORAGE_KEYS,
  StorageRecoveryIssue,
  unlockAllCorruptKeys,
  writeJson,
} from '../storage/storage';
import { darkColors, lightColors, ThemeColors } from '../theme/theme';
import {
  ActiveTimerState,
  AppSettings,
  BrainDumpItem,
  ChecklistTemplate,
  CompletionHistoryEntry,
  ExerciseItem,
  FocusDayPlan,
  FocusSession,
  IntervalReminder,
  Note,
  Task,
  TaskList,
  TaskReminder,
  TickBackupData,
  WeekdayKey,
} from '../types/models';
import {
  playIntervalAlert,
  startRingingAlarm,
  stopPreview,
  stopRingingAlarm,
} from '../utils/alarmAudio';
import { saveAutoBackupSnapshot } from '../utils/backup';
import { deleteLocalMediaIfManaged, getExerciseVideos } from '../utils/focusMedia';
import { hapticLight, hapticSuccess } from '../utils/haptics';
import {
  cancelIntervalNotification,
  ensureIntervalNotificationChannel,
  fireImmediateIntervalNotification,
  scheduleIntervalNotification,
} from '../utils/intervalReminders';
import { createNextRecurrenceTask } from '../utils/recurrence';
import {
  cancelReminderNotification,
  ensureNotificationPermissions,
  fireImmediateAlarmNotification,
  getNotificationPermissionStatus,
  NotificationResult,
  scheduleReminderNotification,
} from '../utils/reminders';

export interface RingingAlarmState {
  reminderId?: string;
  taskId?: string;
  title: string;
  soundName?: string;
  soundUri?: string;
  vibrate: boolean;
  gradualVolume: boolean;
}

export interface IntervalAlertState {
  id: string;
  title: string;
  intervalMinutes: number;
}

export interface UndoEntry {
  label: string;
  restore: () => void;
}

interface AppContextValue {
  isReady: boolean;
  colors: ThemeColors;
  isDark: boolean;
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
  activeIntervalAlert: IntervalAlertState | null;
  activeTimer: ActiveTimerState;
  settings: AppSettings;
  undoEntry: UndoEntry | null;
  ringingAlarm: RingingAlarmState | null;
  setTasks: React.Dispatch<React.SetStateAction<Task[]>>;
  setLists: React.Dispatch<React.SetStateAction<TaskList[]>>;
  setNotes: React.Dispatch<React.SetStateAction<Note[]>>;
  setBrainDump: React.Dispatch<React.SetStateAction<BrainDumpItem[]>>;
  setTemplates: React.Dispatch<React.SetStateAction<ChecklistTemplate[]>>;
  setFocusSessions: React.Dispatch<React.SetStateAction<FocusSession[]>>;
  setActiveTimer: React.Dispatch<React.SetStateAction<ActiveTimerState>>;
  updateSettings: (patch: Partial<AppSettings>) => void;
  pushUndo: (entry: UndoEntry) => void;
  triggerUndo: () => void;
  clearUndo: () => void;
  addTask: (input: Partial<Task> & { title: string }) => Task;
  updateTask: (id: string, patch: Partial<Task>) => void;
  toggleTask: (id: string) => void;
  duplicateTask: (id: string) => void;
  deleteTask: (id: string) => void;
  emptyArchivedTasks: () => void;
  emptyArchivedNotes: () => void;
  togglePinTask: (id: string) => void;
  archiveTask: (id: string, archived?: boolean) => void;
  reorderTask: (id: string, direction: 'up' | 'down') => void;
  bulkAction: (
    ids: string[],
    action: 'complete' | 'archive' | 'delete' | 'move',
    targetListId?: string
  ) => void;
  rescheduleTasks: (ids: string[], newDueDate: number) => void;
  addList: (name: string, color: string) => TaskList;
  deleteList: (id: string) => void;
  addTemplate: (name: string, items: string[]) => ChecklistTemplate;
  applyTemplate: (templateId: string, listId?: string) => void;
  deleteTemplate: (templateId: string) => void;
  addNote: (title: string, body?: string, color?: string) => Note;
  updateNote: (id: string, patch: Partial<Note>) => void;
  deleteNote: (id: string) => void;
  addBrainDump: (text: string) => void;
  deleteBrainDump: (id: string) => void;
  convertBrainDumpToTask: (id: string) => void;
  convertBrainDumpToNote: (id: string) => void;
  addReminder: (
    reminder: Omit<TaskReminder, 'id' | 'notificationId'>
  ) => Promise<void>;
  snoozeReminder: (id: string, minutes?: number) => Promise<void>;
  dismissReminder: (id: string) => Promise<void>;
  deleteReminder: (id: string) => Promise<void>;
  triggerAlarmNow: (
    alarm: RingingAlarmState,
    options?: { sendPhoneNotification?: boolean }
  ) => void;
  dismissRingingAlarm: () => void;
  snoozeRingingAlarm: (minutes?: number) => Promise<void>;
  updateFocusDay: (day: WeekdayKey, patch: Partial<Omit<FocusDayPlan, 'day' | 'exercises'>>) => void;
  addExercise: (
    day: WeekdayKey,
    input: Omit<ExerciseItem, 'id' | 'createdAt'>
  ) => ExerciseItem;
  updateExercise: (
    day: WeekdayKey,
    exerciseId: string,
    patch: Partial<ExerciseItem>
  ) => void;
  deleteExercise: (day: WeekdayKey, exerciseId: string) => void;
  addIntervalReminder: (title: string, intervalMinutes: number) => Promise<void>;
  toggleIntervalReminder: (id: string) => Promise<void>;
  resetIntervalReminder: (id: string) => Promise<void>;
  deleteIntervalReminder: (id: string) => Promise<void>;
  triggerIntervalAlertNow: (id: string) => void;
  dismissIntervalAlert: (resetTimer?: boolean) => void;
  exportBackupData: () => TickBackupData;
  restoreBackupData: (data: TickBackupData) => void;
  resyncAllNotifications: () => Promise<{ alarms: number; intervals: number; granted: boolean }>;
  resetAllData: () => Promise<void>;
  storageIssues: StorageRecoveryIssue[];
  lastAutoBackupAt: number | null;
  dismissStorageIssues: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [isReady, setIsReady] = useState(false);

  const [tasks, setTasks] = useState<Task[]>([]);
  const [lists, setLists] = useState<TaskList[]>(DEFAULT_LISTS);
  const [notes, setNotes] = useState<Note[]>([]);
  const [brainDump, setBrainDump] = useState<BrainDumpItem[]>([]);
  const [templates, setTemplates] = useState<ChecklistTemplate[]>([]);
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>([]);
  const [completionHistory, setCompletionHistory] = useState<CompletionHistoryEntry[]>([]);
  const [reminders, setReminders] = useState<TaskReminder[]>([]);
  const [focusDays, setFocusDays] = useState<FocusDayPlan[]>(DEFAULT_FOCUS_DAYS);
  const [intervalReminders, setIntervalReminders] = useState<IntervalReminder[]>([]);
  const [activeIntervalAlert, setActiveIntervalAlert] =
    useState<IntervalAlertState | null>(null);
  const [activeTimer, setActiveTimer] = useState<ActiveTimerState>(DEFAULT_TIMER);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [undoEntry, setUndoEntry] = useState<UndoEntry | null>(null);
  const [ringingAlarm, setRingingAlarm] = useState<RingingAlarmState | null>(null);
  const [storageIssues, setStorageIssues] = useState<StorageRecoveryIssue[]>([]);
  const [lastAutoBackupAt, setLastAutoBackupAt] = useState<number | null>(null);
  const [isAppActive, setIsAppActive] = useState(true);
  const firedAlarmIdsRef = useRef<Set<string>>(new Set());
  const hydratedKeysRef = useRef<Set<string>>(new Set());
  const lastWriteAlertAtRef = useRef<number>(0);
  const pendingResyncAfterRestoreRef = useRef(false);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      setIsAppActive(state === 'active');
    });
    return () => sub.remove();
  }, []);

  const dismissStorageIssues = useCallback(() => {
    setStorageIssues([]);
  }, []);

  // Report AsyncStorage write failures visibly instead of silently swallowing them
  useEffect(() => {
    setStorageWriteErrorListener((key) => {
      const now = Date.now();
      if (now - lastWriteAlertAtRef.current < 30000) return;
      lastWriteAlertAtRef.current = now;
      Alert.alert(
        'Save Failed',
        `Tweaky could not save ${key.replace('@tick_v2_', '')} to phone storage. Check available device space and save a backup snapshot in More.`
      );
    });
    return () => setStorageWriteErrorListener(null);
  }, []);

  useEffect(() => {
    let mounted = true;
    loadAllAppData().then((data) => {
      if (!mounted) return;
      setTasks(data.tasks);
      setLists(data.lists);
      setNotes(data.notes);
      setBrainDump(data.brainDump);
      setTemplates(data.templates);
      setFocusSessions(data.focusSessions);
      setCompletionHistory(data.completionHistory);
      setReminders(data.reminders);
      setFocusDays(data.focusDays);
      setIntervalReminders(data.intervalReminders);
      setActiveTimer(data.activeTimer);
      setSettings(data.settings);
      if (data.recoveryIssues.length > 0) {
        setStorageIssues(data.recoveryIssues);
        const locked = data.recoveryIssues.some((i) => i.status === 'corrupted_locked');
        Alert.alert(
          locked ? 'Storage Protection Active' : 'Data Auto-Recovered',
          data.recoveryIssues.map((i) => i.message).join('\n\n')
        );
      }
      setIsReady(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const persistIfChanged = useCallback(
    <T,>(key: string, value: T) => {
      if (!isReady) return;
      // Skip initial hydration write so opening the app never blindly overwrites stored data
      if (!hydratedKeysRef.current.has(key)) {
        hydratedKeysRef.current.add(key);
        return;
      }
      writeJson(key, value);
    },
    [isReady]
  );

  useEffect(() => {
    persistIfChanged(STORAGE_KEYS.TASKS, tasks);
  }, [tasks, persistIfChanged]);

  useEffect(() => {
    persistIfChanged(STORAGE_KEYS.LISTS, lists);
  }, [lists, persistIfChanged]);

  useEffect(() => {
    persistIfChanged(STORAGE_KEYS.NOTES, notes);
  }, [notes, persistIfChanged]);

  useEffect(() => {
    persistIfChanged(STORAGE_KEYS.BRAIN_DUMP, brainDump);
  }, [brainDump, persistIfChanged]);

  useEffect(() => {
    persistIfChanged(STORAGE_KEYS.TEMPLATES, templates);
  }, [templates, persistIfChanged]);

  useEffect(() => {
    persistIfChanged(STORAGE_KEYS.FOCUS_SESSIONS, focusSessions);
  }, [focusSessions, persistIfChanged]);

  useEffect(() => {
    persistIfChanged(STORAGE_KEYS.COMPLETION_HISTORY, completionHistory);
  }, [completionHistory, persistIfChanged]);

  useEffect(() => {
    persistIfChanged(STORAGE_KEYS.REMINDERS, reminders);
  }, [reminders, persistIfChanged]);

  useEffect(() => {
    persistIfChanged(STORAGE_KEYS.FOCUS_DAYS, focusDays);
  }, [focusDays, persistIfChanged]);

  useEffect(() => {
    persistIfChanged(STORAGE_KEYS.INTERVAL_REMINDERS, intervalReminders);
  }, [intervalReminders, persistIfChanged]);

  useEffect(() => {
    persistIfChanged(STORAGE_KEYS.ACTIVE_TIMER, activeTimer);
  }, [activeTimer, persistIfChanged]);

  useEffect(() => {
    persistIfChanged(STORAGE_KEYS.SETTINGS, settings);
  }, [settings, persistIfChanged]);

  const isDark = useMemo(() => {
    if (settings.theme === 'dark') return true;
    if (settings.theme === 'light') return false;
    return systemScheme === 'dark';
  }, [settings.theme, systemScheme]);

  const colors = isDark ? darkColors : lightColors;

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const pushUndo = useCallback((entry: UndoEntry) => {
    setUndoEntry(entry);
  }, []);

  const triggerUndo = useCallback(() => {
    hapticLight();
    setUndoEntry((current) => {
      if (current) current.restore();
      return null;
    });
  }, []);

  const clearUndo = useCallback(() => {
    setUndoEntry(null);
  }, []);

  useEffect(() => {
    if (!undoEntry) return;
    const timer = setTimeout(() => {
      setUndoEntry(null);
    }, 4000);
    return () => clearTimeout(timer);
  }, [undoEntry]);

  const addTask = useCallback((input: Partial<Task> & { title: string }): Task => {
    const now = Date.now();
    const newTask: Task = {
      id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
      title: input.title.trim(),
      completed: input.completed ?? false,
      createdAt: now,
      updatedAt: now,
      listId: input.listId ?? 'inbox',
      color: input.color,
      category: input.category,
      tags: input.tags ?? [],
      priority: input.priority ?? 'medium',
      effort: input.effort,
      estimatedMinutes: input.estimatedMinutes,
      dueDate: input.dueDate,
      recurrence: input.recurrence ?? 'none',
      customIntervalDays: input.customIntervalDays,
      pinned: input.pinned ?? false,
      archived: input.archived ?? false,
      order: input.order ?? 0,
      subtasks: input.subtasks ?? [],
    };
    setTasks((prev) => [newTask, ...prev.map((t, i) => ({ ...t, order: i + 1 }))]);
    return newTask;
  }, []);

  const updateTask = useCallback((id: string, patch: Partial<Task>) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, ...patch, updatedAt: Date.now() } : t))
    );
  }, []);

  const toggleTask = useCallback((id: string) => {
    const now = Date.now();
    setTasks((prev) => {
      const target = prev.find((t) => t.id === id);
      if (!target) return prev;

      const nextCompleted = !target.completed;
      const updatedTarget: Task = {
        ...target,
        completed: nextCompleted,
        completedAt: nextCompleted ? now : undefined,
        updatedAt: now,
      };

      let nextList = prev.map((t) => (t.id === id ? updatedTarget : t));

      if (nextCompleted) {
        setCompletionHistory((hist) => [
          {
            id: `${now}-${Math.random().toString(36).slice(2, 6)}`,
            taskId: target.id,
            title: target.title,
            category: target.category,
            completedAt: now,
            source: 'task',
          },
          ...hist,
        ]);

        const nextOccurrence = createNextRecurrenceTask(updatedTarget, now);
        if (nextOccurrence) {
          updatedTarget.recurrenceGeneratedFor = updatedTarget.dueDate ?? now;
          nextList = [
            nextOccurrence,
            ...nextList.map((t) => (t.id === id ? updatedTarget : t)),
          ];
        }
      }

      return nextList;
    });
  }, []);

  const duplicateTask = useCallback((id: string) => {
    const now = Date.now();
    setTasks((prev) => {
      const target = prev.find((t) => t.id === id);
      if (!target) return prev;
      const copy: Task = {
        ...target,
        id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
        title: `${target.title} (Copy)`,
        completed: false,
        completedAt: undefined,
        createdAt: now,
        updatedAt: now,
        recurrenceGeneratedFor: undefined,
        reminderNotificationId: undefined,
        subtasks: target.subtasks.map((st, idx) => ({
          ...st,
          id: `${now}-st-${idx}`,
          completed: false,
        })),
      };
      return [copy, ...prev];
    });
  }, []);

  const deleteTask = useCallback(
    (id: string) => {
      const target = tasks.find((t) => t.id === id);
      if (!target) return;

      const linkedReminders = reminders.filter((r) => r.taskId === id);
      linkedReminders.forEach((r) => {
        cancelReminderNotification(r.notificationId);
      });

      if (!target.archived) {
        setTasks((prev) =>
          prev.map((t) =>
            t.id === id ? { ...t, archived: true, updatedAt: Date.now() } : t
          )
        );
        if (linkedReminders.length > 0) {
          setReminders((prev) =>
            prev.map((r) =>
              r.taskId === id ? { ...r, enabled: false, notificationId: undefined } : r
            )
          );
        }
        pushUndo({
          label: `Moved "${target.title}" to Archive`,
          restore: () =>
            setTasks((curr) =>
              curr.map((t) => (t.id === id ? { ...t, archived: false } : t))
            ),
        });
        return;
      }

      setTasks((prev) => prev.filter((t) => t.id !== id));
      if (linkedReminders.length > 0) {
        setReminders((prev) => prev.filter((r) => r.taskId !== id));
      }
      pushUndo({
        label: `Deleted "${target.title}"`,
        restore: () => {
          setTasks((curr) => [target, ...curr]);
          if (linkedReminders.length > 0) {
            setReminders((curr) => [...linkedReminders, ...curr]);
          }
        },
      });
    },
    [tasks, reminders, pushUndo]
  );

  const emptyArchivedTasks = useCallback(() => {
    const archivedIds = new Set(tasks.filter((t) => t.archived).map((t) => t.id));
    if (archivedIds.size === 0) return;
    reminders
      .filter((r) => archivedIds.has(r.taskId))
      .forEach((r) => cancelReminderNotification(r.notificationId));
    setReminders((prev) => prev.filter((r) => !archivedIds.has(r.taskId)));
    setTasks((prev) => prev.filter((t) => !t.archived));
  }, [tasks, reminders]);

  const emptyArchivedNotes = useCallback(() => {
    setNotes((prev) => prev.filter((n) => !n.archived));
  }, []);

  const togglePinTask = useCallback((id: string) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, pinned: !t.pinned, updatedAt: Date.now() } : t))
    );
  }, []);

  const archiveTask = useCallback(
    (id: string, archived = true) => {
      const target = tasks.find((t) => t.id === id);
      if (!target) return;
      if (archived) {
        reminders
          .filter((r) => r.taskId === id)
          .forEach((r) => cancelReminderNotification(r.notificationId));
        setReminders((prev) =>
          prev.map((r) =>
            r.taskId === id ? { ...r, enabled: false, notificationId: undefined } : r
          )
        );
      }
      setTasks((prev) =>
        prev.map((t) =>
          t.id === id ? { ...t, archived, updatedAt: Date.now() } : t
        )
      );
      if (archived) {
        pushUndo({
          label: `Archived "${target.title}"`,
          restore: () =>
            setTasks((curr) =>
              curr.map((t) => (t.id === id ? { ...t, archived: false } : t))
            ),
        });
      }
    },
    [tasks, reminders, pushUndo]
  );

  const reorderTask = useCallback((id: string, direction: 'up' | 'down') => {
    setTasks((prev) => {
      const idx = prev.findIndex((t) => t.id === id);
      if (idx === -1) return prev;
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[idx];
      copy[idx] = copy[swapIdx];
      copy[swapIdx] = temp;
      return copy.map((t, i) => ({ ...t, order: i }));
    });
  }, []);

  const bulkAction = useCallback(
    (
      ids: string[],
      action: 'complete' | 'archive' | 'delete' | 'move',
      targetListId?: string
    ) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const now = Date.now();

      if (action === 'delete') {
        const removed = tasks.filter((t) => idSet.has(t.id));
        reminders
          .filter((r) => idSet.has(r.taskId))
          .forEach((r) => cancelReminderNotification(r.notificationId));
        setReminders((prev) => prev.filter((r) => !idSet.has(r.taskId)));
        setTasks((prev) => prev.filter((t) => !idSet.has(t.id)));
        if (removed.length > 0) {
          pushUndo({
            label: `Deleted ${removed.length} tasks`,
            restore: () => setTasks((curr) => [...removed, ...curr]),
          });
        }
        return;
      }

      if (action === 'archive') {
        reminders
          .filter((r) => idSet.has(r.taskId))
          .forEach((r) => cancelReminderNotification(r.notificationId));
        setReminders((prev) =>
          prev.map((r) =>
            idSet.has(r.taskId) ? { ...r, enabled: false, notificationId: undefined } : r
          )
        );
      }

      setTasks((prev) => {
        if (action === 'archive') {
          return prev.map((t) =>
            idSet.has(t.id) ? { ...t, archived: true, updatedAt: now } : t
          );
        }

        if (action === 'move' && targetListId) {
          return prev.map((t) =>
            idSet.has(t.id) ? { ...t, listId: targetListId, updatedAt: now } : t
          );
        }

        if (action === 'complete') {
          return prev.map((t) =>
            idSet.has(t.id)
              ? { ...t, completed: true, completedAt: now, updatedAt: now }
              : t
          );
        }

        return prev;
      });
    },
    [tasks, reminders, pushUndo]
  );

  const rescheduleTasks = useCallback((ids: string[], newDueDate: number) => {
    const idSet = new Set(ids);
    const now = Date.now();
    setTasks((prev) =>
      prev.map((t) =>
        idSet.has(t.id) ? { ...t, dueDate: newDueDate, updatedAt: now } : t
      )
    );
  }, []);

  const addList = useCallback((name: string, color: string): TaskList => {
    const newList: TaskList = {
      id: `list-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim(),
      color,
      createdAt: Date.now(),
    };
    setLists((prev) => [...prev, newList]);
    return newList;
  }, []);

  const deleteList = useCallback((id: string) => {
    if (id === 'inbox') return;
    setLists((prev) => prev.filter((l) => l.id !== id));
    setTasks((prev) =>
      prev.map((t) => (t.listId === id ? { ...t, listId: 'inbox' } : t))
    );
  }, []);

  const addTemplate = useCallback((name: string, items: string[]): ChecklistTemplate => {
    const tpl: ChecklistTemplate = {
      id: `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim(),
      items: items.map((s) => s.trim()).filter(Boolean),
      createdAt: Date.now(),
    };
    setTemplates((prev) => [tpl, ...prev]);
    return tpl;
  }, []);

  const applyTemplate = useCallback(
    (templateId: string, listId = 'inbox') => {
      const tpl = templates.find((t) => t.id === templateId);
      if (!tpl) return;
      const now = Date.now();
      const newTasks: Task[] = tpl.items.map((title, idx) => ({
        id: `${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        completed: false,
        createdAt: now,
        updatedAt: now,
        listId,
        tags: [tpl.name.toLowerCase().replace(/\s+/g, '-')],
        priority: 'medium',
        recurrence: 'none',
        pinned: false,
        archived: false,
        order: idx,
        subtasks: [],
      }));
      setTasks((prev) => [...newTasks, ...prev]);
    },
    [templates]
  );

  const deleteTemplate = useCallback((templateId: string) => {
    setTemplates((prev) => prev.filter((t) => t.id !== templateId));
  }, []);

  const addNote = useCallback((title: string, body = '', color?: string): Note => {
    const now = Date.now();
    const note: Note = {
      id: `note-${now}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim() || 'Untitled Note',
      body,
      checklist: [],
      color,
      tags: [],
      pinned: false,
      archived: false,
      createdAt: now,
      updatedAt: now,
    };
    setNotes((prev) => [note, ...prev]);
    return note;
  }, []);

  const updateNote = useCallback((id: string, patch: Partial<Note>) => {
    setNotes((prev) =>
      prev.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: Date.now() } : n))
    );
  }, []);

  const deleteNote = useCallback(
    (id: string) => {
      const target = notes.find((n) => n.id === id);
      if (!target) return;
      if (!target.archived) {
        setNotes((prev) =>
          prev.map((n) =>
            n.id === id ? { ...n, archived: true, updatedAt: Date.now() } : n
          )
        );
        pushUndo({
          label: `Moved "${target.title}" to Archive`,
          restore: () =>
            setNotes((curr) =>
              curr.map((n) => (n.id === id ? { ...n, archived: false } : n))
            ),
        });
        return;
      }
      setNotes((prev) => prev.filter((n) => n.id !== id));
      pushUndo({
        label: `Deleted note "${target.title}"`,
        restore: () => setNotes((curr) => [target, ...curr]),
      });
    },
    [notes, pushUndo]
  );

  const addBrainDump = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setBrainDump((prev) => [
      { id: `bd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text: trimmed, createdAt: Date.now() },
      ...prev,
    ]);
  }, []);

  const deleteBrainDump = useCallback((id: string) => {
    setBrainDump((prev) => prev.filter((b) => b.id !== id));
  }, []);

  const convertBrainDumpToTask = useCallback(
    (id: string) => {
      const item = brainDump.find((b) => b.id === id);
      if (!item) return;
      addTask({ title: item.text });
      deleteBrainDump(id);
    },
    [brainDump, addTask, deleteBrainDump]
  );

  const convertBrainDumpToNote = useCallback(
    (id: string) => {
      const item = brainDump.find((b) => b.id === id);
      if (!item) return;
      addNote(item.text.slice(0, 40), item.text);
      deleteBrainDump(id);
    },
    [brainDump, addNote, deleteBrainDump]
  );

  const notifyNotificationIssue = useCallback((result: NotificationResult) => {
    if (result.ok) return;
    Alert.alert(
      'Phone Notification Unavailable',
      result.permissionDenied
        ? 'Notifications are turned off for this app on your phone. Enable them in Settings so alarms and reminders pop up in your notification shade.'
        : result.error || 'Could not post a notification on your phone.',
      result.permissionDenied
        ? [
            { text: 'Not Now', style: 'cancel' },
            {
              text: 'Open Settings',
              onPress: () => {
                Linking.openSettings().catch(() => {});
              },
            },
          ]
        : [{ text: 'OK' }]
    );
  }, []);

  const addReminder = useCallback(
    async (input: Omit<TaskReminder, 'id' | 'notificationId'>) => {
      const task = tasks.find((t) => t.id === input.taskId);
      const id = `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const draft: TaskReminder = { ...input, id };
      const notificationId = await scheduleReminderNotification(
        draft,
        task?.title ?? 'Task Reminder'
      );
      if (!notificationId && (input.snoozedUntil ?? input.triggerAt) > Date.now()) {
        const perm = await getNotificationPermissionStatus();
        if (!perm.granted) {
          notifyNotificationIssue({ ok: false, permissionDenied: true });
        }
      }
      setReminders((prev) => [{ ...draft, notificationId }, ...prev]);
    },
    [tasks, notifyNotificationIssue]
  );

  const snoozeReminder = useCallback(
    async (id: string, minutes = 10) => {
      const target = reminders.find((r) => r.id === id);
      if (!target) return;
      await cancelReminderNotification(target.notificationId);
      const task = tasks.find((t) => t.id === target.taskId);
      const snoozedUntil = Date.now() + minutes * 60000;
      const updated: TaskReminder = { ...target, snoozedUntil };
      const notificationId = await scheduleReminderNotification(
        updated,
        task?.title ?? 'Snoozed Reminder'
      );
      setReminders((prev) =>
        prev.map((r) => (r.id === id ? { ...updated, notificationId } : r))
      );
    },
    [reminders, tasks]
  );

  const dismissReminder = useCallback(
    async (id: string) => {
      const target = reminders.find((r) => r.id === id);
      if (target) {
        await cancelReminderNotification(target.notificationId);
      }
      setReminders((prev) =>
        prev.map((r) => (r.id === id ? { ...r, enabled: false, snoozedUntil: undefined } : r))
      );
    },
    [reminders]
  );

  const deleteReminder = useCallback(
    async (id: string) => {
      const target = reminders.find((r) => r.id === id);
      if (target) {
        await cancelReminderNotification(target.notificationId);
      }
      setReminders((prev) => prev.filter((r) => r.id !== id));
    },
    [reminders]
  );

  const triggerAlarmNow = useCallback(
    (
      alarm: RingingAlarmState,
      options?: { sendPhoneNotification?: boolean }
    ) => {
      setRingingAlarm(alarm);
      startRingingAlarm({
        soundName: alarm.soundName,
        soundUri: alarm.soundUri,
        vibrate: alarm.vibrate,
        gradualVolume: alarm.gradualVolume,
      });
      if (options?.sendPhoneNotification !== false) {
        fireImmediateAlarmNotification(alarm.title).then(notifyNotificationIssue);
      }
    },
    [notifyNotificationIssue]
  );

  const dismissRingingAlarm = useCallback(() => {
    stopRingingAlarm();
    setRingingAlarm((current) => {
      if (current?.reminderId) {
        setReminders((prev) =>
          prev.map((r) =>
            r.id === current.reminderId
              ? { ...r, enabled: false, snoozedUntil: undefined }
              : r
          )
        );
      }
      return null;
    });
  }, []);

  const snoozeRingingAlarm = useCallback(
    async (minutes = 10) => {
      stopRingingAlarm();
      const current = ringingAlarm;
      setRingingAlarm(null);
      if (!current) return;
      if (current.reminderId) {
        firedAlarmIdsRef.current.delete(current.reminderId);
        await snoozeReminder(current.reminderId, minutes);
      }
    },
    [ringingAlarm, snoozeReminder]
  );

  // Foreground alarm watcher (runs only while active and at least one alarm is enabled)
  const hasEnabledAlarm = useMemo(
    () => reminders.some((r) => r.enabled && r.type === 'alarm'),
    [reminders]
  );

  useEffect(() => {
    if (!isReady || !isAppActive || !hasEnabledAlarm) return;
    const interval = setInterval(() => {
      if (ringingAlarm) return;
      const now = Date.now();
      const due = reminders.find((r) => {
        if (!r.enabled || r.type !== 'alarm') return false;
        const targetTime = r.snoozedUntil ?? r.triggerAt;
        // Fire if due now or within last 10 minutes and not already rung this session
        return (
          targetTime <= now &&
          now - targetTime < 10 * 60000 &&
          !firedAlarmIdsRef.current.has(r.id)
        );
      });
      if (due) {
        firedAlarmIdsRef.current.add(due.id);
        const task = tasks.find((t) => t.id === due.taskId);
        if (task && !task.archived) {
          cancelReminderNotification(due.notificationId);
          triggerAlarmNow({
            reminderId: due.id,
            taskId: due.taskId,
            title: task.title,
            soundName: due.soundName,
            soundUri: due.soundUri,
            vibrate: due.vibrate,
            gradualVolume: due.gradualVolume,
          });
        }
      }
    }, 2000);
    return () => clearInterval(interval);
  }, [isReady, isAppActive, hasEnabledAlarm, reminders, tasks, ringingAlarm, triggerAlarmNow]);

  // Listen to scheduled notification arrival/tap so ringing screen opens with audio
  useEffect(() => {
    const handleData = (data: Record<string, unknown> | undefined) => {
      if (!data || data.type !== 'alarm') return;
      const reminderId = typeof data.reminderId === 'string' ? data.reminderId : undefined;
      if (reminderId && firedAlarmIdsRef.current.has(reminderId)) return;
      const rem = reminderId ? reminders.find((r) => r.id === reminderId) : undefined;
      const task = rem
        ? tasks.find((t) => t.id === rem.taskId)
        : typeof data.taskId === 'string'
        ? tasks.find((t) => t.id === data.taskId)
        : undefined;
      if (reminderId) firedAlarmIdsRef.current.add(reminderId);
      triggerAlarmNow(
        {
          reminderId,
          taskId: task?.id,
          title: task?.title ?? 'Tweaky Alarm',
          soundName: rem?.soundName,
          soundUri: rem?.soundUri,
          vibrate: rem?.vibrate ?? true,
          gradualVolume: rem?.gradualVolume ?? true,
        },
        { sendPhoneNotification: false }
      );
    };

    let receivedSub: { remove: () => void } | undefined;
    let responseSub: { remove: () => void } | undefined;
    try {
      receivedSub = Notifications.addNotificationReceivedListener((notification) => {
        handleData(notification.request.content.data as Record<string, unknown> | undefined);
      });
      responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
        handleData(
          response.notification.request.content.data as Record<string, unknown> | undefined
        );
      });
    } catch {
      // Ignore in environments where listeners are unavailable
    }

    return () => {
      receivedSub?.remove();
      responseSub?.remove();
    };
  }, [reminders, tasks, triggerAlarmNow]);

  const updateFocusDay = useCallback(
    (day: WeekdayKey, patch: Partial<Omit<FocusDayPlan, 'day' | 'exercises'>>) => {
      setFocusDays((prev) =>
        prev.map((d) => (d.day === day ? { ...d, ...patch } : d))
      );
    },
    []
  );

  const addExercise = useCallback(
    (day: WeekdayKey, input: Omit<ExerciseItem, 'id' | 'createdAt'>): ExerciseItem => {
      const created: ExerciseItem = {
        ...input,
        id: `ex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: Date.now(),
      };
      setFocusDays((prev) =>
        prev.map((d) =>
          d.day === day ? { ...d, exercises: [...d.exercises, created] } : d
        )
      );
      return created;
    },
    []
  );

  const updateExercise = useCallback(
    (day: WeekdayKey, exerciseId: string, patch: Partial<ExerciseItem>) => {
      const existingDay = focusDays.find((d) => d.day === day);
      const oldEx = existingDay?.exercises.find((ex) => ex.id === exerciseId);

      if (oldEx) {
        const nextImageSet = new Set(patch.imageUris ?? oldEx.imageUris);
        const nextVideoUris = new Set(
          (patch.videos ?? getExerciseVideos(oldEx)).map((v) => v.uri)
        );
        for (const oldImg of oldEx.imageUris) {
          if (!nextImageSet.has(oldImg)) {
            deleteLocalMediaIfManaged(oldImg);
          }
        }
        for (const oldVid of getExerciseVideos(oldEx)) {
          if (!nextVideoUris.has(oldVid.uri)) {
            deleteLocalMediaIfManaged(oldVid.uri);
          }
        }
      }

      setFocusDays((prev) =>
        prev.map((d) =>
          d.day === day
            ? {
                ...d,
                exercises: d.exercises.map((ex) =>
                  ex.id === exerciseId ? { ...ex, ...patch } : ex
                ),
              }
            : d
        )
      );
    },
    [focusDays]
  );

  const deleteExercise = useCallback((day: WeekdayKey, exerciseId: string) => {
    setFocusDays((prev) =>
      prev.map((d) => {
        if (d.day !== day) return d;
        const target = d.exercises.find((ex) => ex.id === exerciseId);
        if (target) {
          target.imageUris.forEach((uri) => deleteLocalMediaIfManaged(uri));
          getExerciseVideos(target).forEach((v) => deleteLocalMediaIfManaged(v.uri));
        }
        return {
          ...d,
          exercises: d.exercises.filter((ex) => ex.id !== exerciseId),
        };
      })
    );
  }, []);

  const addIntervalReminder = useCallback(
    async (title: string, intervalMinutes: number) => {
      const cleanTitle = title.trim();
      const mins = Math.max(1, Math.round(intervalMinutes));
      if (!cleanTitle) return;
      const now = Date.now();
      const draft: IntervalReminder = {
        id: `int-${now}-${Math.random().toString(36).slice(2, 6)}`,
        title: cleanTitle,
        intervalMinutes: mins,
        enabled: true,
        nextTriggerAt: now + mins * 60000,
        completedCount: 0,
        createdAt: now,
      };
      const notificationId = await scheduleIntervalNotification(draft);
      if (!notificationId) {
        const perm = await getNotificationPermissionStatus();
        if (!perm.granted) {
          notifyNotificationIssue({ ok: false, permissionDenied: true });
        }
      }
      setIntervalReminders((prev) => [{ ...draft, notificationId }, ...prev]);
    },
    [notifyNotificationIssue]
  );

  const toggleIntervalReminder = useCallback(
    async (id: string) => {
      const target = intervalReminders.find((r) => r.id === id);
      if (!target) return;
      const nextEnabled = !target.enabled;
      if (!nextEnabled) {
        setActiveIntervalAlert((curr) => (curr?.id === id ? null : curr));
      }
      if (target.notificationId) {
        await cancelIntervalNotification(target.notificationId);
      }
      let nextNotificationId: string | undefined;
      const nextTriggerAt = Date.now() + target.intervalMinutes * 60000;
      if (nextEnabled) {
        nextNotificationId = await scheduleIntervalNotification({
          ...target,
          enabled: true,
          nextTriggerAt,
        });
      }
      setIntervalReminders((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                enabled: nextEnabled,
                nextTriggerAt,
                notificationId: nextNotificationId,
              }
            : r
        )
      );
    },
    [intervalReminders]
  );

  const resetIntervalReminder = useCallback(
    async (id: string) => {
      const target = intervalReminders.find((r) => r.id === id);
      if (!target || !target.enabled) return;
      if (target.notificationId) {
        await cancelIntervalNotification(target.notificationId);
      }
      const nextTriggerAt = Date.now() + target.intervalMinutes * 60000;
      const nextNotificationId = target.enabled
        ? await scheduleIntervalNotification({ ...target, nextTriggerAt })
        : undefined;
      setIntervalReminders((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                completedCount: r.completedCount + 1,
                nextTriggerAt,
                notificationId: nextNotificationId,
              }
            : r
        )
      );
    },
    [intervalReminders]
  );

  const deleteIntervalReminder = useCallback(
    async (id: string) => {
      const target = intervalReminders.find((r) => r.id === id);
      if (target?.notificationId) {
        await cancelIntervalNotification(target.notificationId);
      }
      setIntervalReminders((prev) => prev.filter((r) => r.id !== id));
      setActiveIntervalAlert((curr) => (curr?.id === id ? null : curr));
    },
    [intervalReminders]
  );

  const triggerIntervalAlertNow = useCallback(
    (id: string) => {
      const target = intervalReminders.find((r) => r.id === id);
      if (!target) return;
      playIntervalAlert();
      fireImmediateIntervalNotification(target).then(notifyNotificationIssue);
      setActiveIntervalAlert({
        id: target.id,
        title: target.title,
        intervalMinutes: target.intervalMinutes,
      });
    },
    [intervalReminders, notifyNotificationIssue]
  );

  const dismissIntervalAlert = useCallback(
    (resetTimer = true) => {
      stopPreview();
      try {
        Vibration.cancel();
      } catch {
        // Ignore
      }
      setActiveIntervalAlert((current) => {
        if (current && resetTimer) {
          resetIntervalReminder(current.id);
        }
        return null;
      });
    },
    [resetIntervalReminder]
  );

  // Ensure loud notification channels exist on app launch
  useEffect(() => {
    if (!isReady) return;
    if (intervalReminders.some((r) => r.enabled)) {
      ensureIntervalNotificationChannel();
    }
    if (reminders.some((r) => r.enabled)) {
      ensureNotificationPermissions();
    }
  }, [isReady, intervalReminders.length, reminders.length]);

  // Foreground watcher for continuous interval reminders (runs only when active & enabled)
  const hasEnabledInterval = useMemo(
    () => intervalReminders.some((r) => r.enabled),
    [intervalReminders]
  );

  useEffect(() => {
    if (!isReady || !isAppActive || !hasEnabledInterval) return;
    const interval = setInterval(() => {
      const now = Date.now();
      const due = intervalReminders.find(
        (r) => r.enabled && r.nextTriggerAt <= now
      );
      if (!due) return;

      // Advance cleanly past now so we never spam missed cycles after a long restart
      const stepMs = Math.max(60000, due.intervalMinutes * 60000);
      const elapsedCycles = Math.floor((now - due.nextTriggerAt) / stepMs) + 1;
      const nextTriggerAt = due.nextTriggerAt + elapsedCycles * stepMs;

      setIntervalReminders((prev) =>
        prev.map((r) => (r.id === due.id ? { ...r, nextTriggerAt } : r))
      );

      if (!ringingAlarm) {
        playIntervalAlert();
        fireImmediateIntervalNotification(due);
        setActiveIntervalAlert({
          id: due.id,
          title: due.title,
          intervalMinutes: due.intervalMinutes,
        });
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [isReady, isAppActive, hasEnabledInterval, intervalReminders, ringingAlarm]);

  const exportBackupData = useCallback((): TickBackupData => {
    return {
      version: 2,
      exportedAt: Date.now(),
      tasks,
      lists,
      notes,
      brainDump,
      templates,
      focusSessions,
      completionHistory,
      reminders,
      focusDays,
      intervalReminders,
      settings,
    };
  }, [
    tasks,
    lists,
    notes,
    brainDump,
    templates,
    focusSessions,
    completionHistory,
    reminders,
    focusDays,
    intervalReminders,
    settings,
  ]);

  const restoreBackupData = useCallback(
    (data: TickBackupData) => {
      // Cancel all currently scheduled OS notifications before swapping data
      reminders.forEach((r) => cancelReminderNotification(r.notificationId));
      intervalReminders.forEach((ir) => cancelIntervalNotification(ir.notificationId));
      firedAlarmIdsRef.current.clear();
      unlockAllCorruptKeys();
      setStorageIssues([]);
      pendingResyncAfterRestoreRef.current = true;
      if (Array.isArray(data.tasks)) setTasks(data.tasks);
      if (Array.isArray(data.lists) && data.lists.length > 0) setLists(data.lists);
      if (Array.isArray(data.notes)) setNotes(data.notes);
      if (Array.isArray(data.brainDump)) setBrainDump(data.brainDump);
      if (Array.isArray(data.templates)) setTemplates(data.templates);
      if (Array.isArray(data.focusSessions)) setFocusSessions(data.focusSessions);
      if (Array.isArray(data.completionHistory)) {
        setCompletionHistory(data.completionHistory);
      }
      if (Array.isArray(data.reminders)) setReminders(data.reminders);
      if (Array.isArray(data.focusDays)) setFocusDays(data.focusDays);
      if (Array.isArray(data.intervalReminders)) {
        setIntervalReminders(data.intervalReminders);
      }
      if (data.settings) setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
    },
    [reminders, intervalReminders]
  );

  // Debounced daily auto-backup file mirror (skipped if any key is corrupt-locked)
  const latestBackupDataRef = useRef<TickBackupData | null>(null);
  useEffect(() => {
    if (!isReady) return;
    latestBackupDataRef.current = exportBackupData();
    if (getLockedCorruptKeys().length > 0) return;

    const timer = setTimeout(() => {
      const snapshot = latestBackupDataRef.current;
      if (!snapshot) return;
      saveAutoBackupSnapshot(snapshot).then((savedAt) => {
        if (savedAt) setLastAutoBackupAt(savedAt);
      });
    }, 2500);

    return () => clearTimeout(timer);
  }, [isReady, exportBackupData]);

  // Flush pending AsyncStorage writes & update auto-backup whenever user backgrounds the app
  useEffect(() => {
    if (!isReady) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') {
        flushAllPendingWrites();
        if (latestBackupDataRef.current && getLockedCorruptKeys().length === 0) {
          saveAutoBackupSnapshot(latestBackupDataRef.current).then((savedAt) => {
            if (savedAt) setLastAutoBackupAt(savedAt);
          });
        }
      }
    });
    return () => sub.remove();
  }, [isReady]);

  const resyncAllNotifications = useCallback(async () => {
    const grantedAlarms = await ensureNotificationPermissions();
    const grantedIntervals = await ensureIntervalNotificationChannel();
    const granted = grantedAlarms && grantedIntervals;
    if (!granted) {
      return { alarms: 0, intervals: 0, granted: false };
    }

    const now = Date.now();
    let alarmCount = 0;
    const updatedReminders: TaskReminder[] = [];
    for (const r of reminders) {
      if (r.notificationId) {
        await cancelReminderNotification(r.notificationId);
      }
      const targetTime = r.snoozedUntil ?? r.triggerAt;
      const task = tasks.find((t) => t.id === r.taskId);
      if (r.enabled && task && !task.archived && targetTime > now) {
        const nextId = await scheduleReminderNotification(r, task.title);
        updatedReminders.push({ ...r, notificationId: nextId });
        if (nextId) alarmCount += 1;
      } else {
        updatedReminders.push({ ...r, notificationId: undefined });
      }
    }
    setReminders(updatedReminders);

    let intervalCount = 0;
    const updatedIntervals: IntervalReminder[] = [];
    for (const item of intervalReminders) {
      if (item.notificationId) {
        await cancelIntervalNotification(item.notificationId);
      }
      if (item.enabled) {
        const nextId = await scheduleIntervalNotification(item);
        updatedIntervals.push({ ...item, notificationId: nextId });
        if (nextId) intervalCount += 1;
      } else {
        updatedIntervals.push({ ...item, notificationId: undefined });
      }
    }
    setIntervalReminders(updatedIntervals);

    return { alarms: alarmCount, intervals: intervalCount, granted: true };
  }, [reminders, tasks, intervalReminders]);

  // After a backup restore commits into state, reschedule notifications to match restored items
  useEffect(() => {
    if (!isReady || !pendingResyncAfterRestoreRef.current) return;
    pendingResyncAfterRestoreRef.current = false;
    resyncAllNotifications();
  }, [isReady, tasks, reminders, intervalReminders, resyncAllNotifications]);

  const resetAllData = useCallback(async () => {
    stopRingingAlarm();
    stopPreview();
    for (const r of reminders) {
      await cancelReminderNotification(r.notificationId);
    }
    for (const ir of intervalReminders) {
      await cancelIntervalNotification(ir.notificationId);
    }
    for (const day of focusDays) {
      for (const ex of day.exercises) {
        ex.imageUris.forEach((uri) => deleteLocalMediaIfManaged(uri));
        getExerciseVideos(ex).forEach((v) => deleteLocalMediaIfManaged(v.uri));
      }
    }
    firedAlarmIdsRef.current.clear();
    unlockAllCorruptKeys();
    setStorageIssues([]);
    setRingingAlarm(null);
    setActiveIntervalAlert(null);
    setUndoEntry(null);
    setTasks([]);
    setLists(DEFAULT_LISTS);
    setNotes([]);
    setBrainDump([]);
    setTemplates([]);
    setFocusSessions([]);
    setCompletionHistory([]);
    setReminders([]);
    setFocusDays(DEFAULT_FOCUS_DAYS);
    setIntervalReminders([]);
    setActiveTimer(DEFAULT_TIMER);
  }, [reminders, intervalReminders, focusDays]);

  const value = useMemo<AppContextValue>(
    () => ({
      isReady,
      colors,
      isDark,
      tasks,
      lists,
      notes,
      brainDump,
      templates,
      focusSessions,
      completionHistory,
      reminders,
      focusDays,
      intervalReminders,
      activeIntervalAlert,
      activeTimer,
      settings,
      undoEntry,
      ringingAlarm,
      setTasks,
      setLists,
      setNotes,
      setBrainDump,
      setTemplates,
      setFocusSessions,
      setActiveTimer,
      updateSettings,
      pushUndo,
      triggerUndo,
      clearUndo,
      addTask,
      updateTask,
      toggleTask,
      duplicateTask,
      deleteTask,
      emptyArchivedTasks,
      emptyArchivedNotes,
      togglePinTask,
      archiveTask,
      reorderTask,
      bulkAction,
      rescheduleTasks,
      addList,
      deleteList,
      addTemplate,
      applyTemplate,
      deleteTemplate,
      addNote,
      updateNote,
      deleteNote,
      addBrainDump,
      deleteBrainDump,
      convertBrainDumpToTask,
      convertBrainDumpToNote,
      addReminder,
      snoozeReminder,
      dismissReminder,
      deleteReminder,
      triggerAlarmNow,
      dismissRingingAlarm,
      snoozeRingingAlarm,
      updateFocusDay,
      addExercise,
      updateExercise,
      deleteExercise,
      addIntervalReminder,
      toggleIntervalReminder,
      resetIntervalReminder,
      deleteIntervalReminder,
      triggerIntervalAlertNow,
      dismissIntervalAlert,
      exportBackupData,
      restoreBackupData,
      resyncAllNotifications,
      resetAllData,
      storageIssues,
      lastAutoBackupAt,
      dismissStorageIssues,
    }),
    [
      isReady,
      colors,
      isDark,
      tasks,
      lists,
      notes,
      brainDump,
      templates,
      focusSessions,
      completionHistory,
      reminders,
      focusDays,
      intervalReminders,
      activeIntervalAlert,
      activeTimer,
      settings,
      undoEntry,
      ringingAlarm,
      updateSettings,
      pushUndo,
      triggerUndo,
      clearUndo,
      addTask,
      updateTask,
      toggleTask,
      duplicateTask,
      deleteTask,
      emptyArchivedTasks,
      emptyArchivedNotes,
      togglePinTask,
      archiveTask,
      reorderTask,
      bulkAction,
      rescheduleTasks,
      addList,
      deleteList,
      addTemplate,
      applyTemplate,
      deleteTemplate,
      addNote,
      updateNote,
      deleteNote,
      addBrainDump,
      deleteBrainDump,
      convertBrainDumpToTask,
      convertBrainDumpToNote,
      addReminder,
      snoozeReminder,
      dismissReminder,
      deleteReminder,
      triggerAlarmNow,
      dismissRingingAlarm,
      snoozeRingingAlarm,
      updateFocusDay,
      addExercise,
      updateExercise,
      deleteExercise,
      addIntervalReminder,
      toggleIntervalReminder,
      resetIntervalReminder,
      deleteIntervalReminder,
      triggerIntervalAlertNow,
      dismissIntervalAlert,
      exportBackupData,
      restoreBackupData,
      resyncAllNotifications,
      resetAllData,
      storageIssues,
      lastAutoBackupAt,
      dismissStorageIssues,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
