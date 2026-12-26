import { RecurrenceRule, Task } from '../types/models';

/**
 * Returns the number of days in a given month (0-indexed month: 0 = Jan, 11 = Dec),
 * accounting for leap years.
 */
export function getDaysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

/**
 * Computes the next due date timestamp using local calendar components
 * so month boundaries, leap years, and DST/timezone shifts are handled cleanly.
 */
export function getNextDueDate(
  currentDueMs: number,
  rule: RecurrenceRule,
  customIntervalDays?: number
): number {
  const current = new Date(currentDueMs);
  const year = current.getFullYear();
  const month = current.getMonth();
  const day = current.getDate();
  const hours = current.getHours();
  const minutes = current.getMinutes();

  if (rule === 'daily') {
    return new Date(year, month, day + 1, hours, minutes, 0, 0).getTime();
  }

  if (rule === 'weekly') {
    return new Date(year, month, day + 7, hours, minutes, 0, 0).getTime();
  }

  if (rule === 'custom') {
    const interval = customIntervalDays && customIntervalDays > 0 ? customIntervalDays : 1;
    return new Date(year, month, day + interval, hours, minutes, 0, 0).getTime();
  }

  if (rule === 'monthly') {
    const targetMonth = month + 1;
    const targetYear = year + Math.floor(targetMonth / 12);
    const normalizedMonth = targetMonth % 12;
    const maxDay = getDaysInMonth(targetYear, normalizedMonth);
    const clampedDay = Math.min(day, maxDay);
    return new Date(targetYear, normalizedMonth, clampedDay, hours, minutes, 0, 0).getTime();
  }

  return currentDueMs;
}

/**
 * Creates the next occurrence of a recurring task when completed.
 * Returns null if recurrence is 'none' or if an occurrence for this dueDate was already generated.
 */
export function createNextRecurrenceTask(task: Task, now = Date.now()): Task | null {
  if (task.recurrence === 'none') return null;
  const baseDue = task.dueDate ?? now;

  if (task.recurrenceGeneratedFor !== undefined && task.recurrenceGeneratedFor === baseDue) {
    return null;
  }

  const nextDue = getNextDueDate(baseDue, task.recurrence, task.customIntervalDays);

  return {
    ...task,
    id: `${now}-${Math.random().toString(36).slice(2, 8)}`,
    completed: false,
    completedAt: undefined,
    createdAt: now,
    updatedAt: now,
    dueDate: nextDue,
    recurrenceGeneratedFor: undefined,
    reminderNotificationId: undefined,
    subtasks: task.subtasks.map((st) => ({ ...st, completed: false })),
  };
}
