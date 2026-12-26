export type Priority = 'low' | 'medium' | 'high';
export type EffortLevel = 'quick' | 'medium' | 'deep';
export type RecurrenceRule = 'none' | 'daily' | 'weekly' | 'monthly' | 'custom';
export type ThemeMode = 'light' | 'dark' | 'system';

export interface CompletionHistoryEntry {
  id: string;
  taskId: string;
  title: string;
  category?: string;
  completedAt: number;
  source: 'task' | 'template';
}

export interface Subtask {
  id: string;
  title: string;
  completed: boolean;
}

export interface Task {
  id: string;
  title: string;
  completed: boolean;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
  listId: string;
  color?: string;
  category?: string;
  tags: string[];
  priority: Priority;
  effort?: EffortLevel;
  estimatedMinutes?: number;
  dueDate?: number; // timestamp (ms)
  recurrence: RecurrenceRule;
  customIntervalDays?: number;
  recurrenceGeneratedFor?: number; // prevents duplicate recurrence generation
  reminderNotificationId?: string;
  pinned: boolean;
  archived: boolean;
  order: number;
  subtasks: Subtask[];
}

export interface TaskList {
  id: string;
  name: string;
  color: string;
  createdAt: number;
}

export interface NoteChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

export interface Note {
  id: string;
  title: string;
  body: string;
  checklist: NoteChecklistItem[];
  color?: string;
  category?: string;
  tags: string[];
  pinned: boolean;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export type ReminderType = 'notification' | 'alarm';

export interface TaskReminder {
  id: string;
  taskId: string;
  triggerAt: number;
  type: ReminderType;
  recurrence: RecurrenceRule;
  notificationId?: string;
  soundUri?: string;
  soundName?: string;
  vibrate: boolean;
  gradualVolume: boolean;
  enabled: boolean;
  snoozedUntil?: number;
}

export interface BrainDumpItem {
  id: string;
  text: string;
  createdAt: number;
}

export interface ChecklistTemplate {
  id: string;
  name: string;
  items: string[];
  createdAt: number;
}

export interface FocusSession {
  id: string;
  taskId?: string;
  durationMinutes: number;
  completedAt: number;
}

export interface ActiveTimerState {
  mode: 'pomodoro' | 'short_break' | 'custom';
  durationSeconds: number;
  endTimestamp: number | null;
  remainingSeconds: number;
  isRunning: boolean;
  linkedTaskId?: string;
}

export type WeekdayKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

export type ExerciseType = 'Strength' | 'Cardio' | 'Mobility' | 'Core' | 'Warm-up';

export interface MediaDimensions {
  width: number;
  height: number;
}

export interface ExerciseVideo {
  uri: string;
  name: string;
  width?: number;
  height?: number;
}

export interface ExerciseItem {
  id: string;
  name: string;
  type: ExerciseType;
  setsReps?: string;
  notes?: string;
  imageUris: string[];
  imageDimensions?: Record<string, MediaDimensions>;
  videos?: ExerciseVideo[];
  /** @deprecated kept for backward compatibility with single-video exercises */
  videoUri?: string;
  /** @deprecated kept for backward compatibility with single-video exercises */
  videoName?: string;
  createdAt: number;
}

export interface FocusDayPlan {
  day: WeekdayKey;
  label: string;
  dueDate?: number;
  color?: string;
  exercises: ExerciseItem[];
}

export interface IntervalReminder {
  id: string;
  title: string;
  intervalMinutes: number;
  enabled: boolean;
  nextTriggerAt: number;
  notificationId?: string;
  completedCount: number;
  createdAt: number;
}

export interface AppSettings {
  theme: ThemeMode;
  pomodoroMinutes: number;
  shortBreakMinutes: number;
  notificationsEnabled: boolean;
}

export interface TickBackupData {
  version: 2;
  exportedAt: number;
  tasks: Task[];
  lists: TaskList[];
  notes: Note[];
  brainDump: BrainDumpItem[];
  templates: ChecklistTemplate[];
  focusSessions: FocusSession[];
  completionHistory: CompletionHistoryEntry[];
  reminders?: TaskReminder[];
  focusDays?: FocusDayPlan[];
  intervalReminders?: IntervalReminder[];
  settings: AppSettings;
}
