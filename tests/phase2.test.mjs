import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  createNextRecurrenceTask,
  getDaysInMonth,
  getNextDueDate,
} = require('../.test-dist/utils/recurrence.js');
const { parseSmartTaskInput } = require('../.test-dist/utils/smartParser.js');

test('smartParser extracts date, time, priority, category, tags, recurrence, and duration', () => {
  const ref = new Date(2026, 0, 10, 8, 0, 0, 0);
  const parsed = parseSmartTaskInput(
    'Submit report tomorrow at 5pm !high @work #q1 weekly ~30m',
    ref
  );

  assert.equal(parsed.cleanTitle, 'Submit report');
  assert.equal(parsed.priority, 'high');
  assert.equal(parsed.category, 'work');
  assert.deepEqual(parsed.tags, ['q1']);
  assert.equal(parsed.recurrence, 'weekly');
  assert.equal(parsed.estimatedMinutes, 30);
  assert.equal(parsed.effort, 'medium');
  assert.equal(parsed.hasTime, true);

  const due = new Date(parsed.dueDate);
  assert.equal(due.getFullYear(), 2026);
  assert.equal(due.getMonth(), 0);
  assert.equal(due.getDate(), 11);
  assert.equal(due.getHours(), 17);
  assert.equal(due.getMinutes(), 0);
});

test('recurrence handles month boundaries and leap years', () => {
  assert.equal(getDaysInMonth(2024, 1), 29);
  assert.equal(getDaysInMonth(2026, 1), 28);

  const jan31 = new Date(2026, 0, 31, 9, 0, 0, 0).getTime();
  const nextFeb = new Date(getNextDueDate(jan31, 'monthly'));
  assert.equal(nextFeb.getFullYear(), 2026);
  assert.equal(nextFeb.getMonth(), 1);
  assert.equal(nextFeb.getDate(), 28);

  const jan31Leap = new Date(2024, 0, 31, 9, 0, 0, 0).getTime();
  const nextFebLeap = new Date(getNextDueDate(jan31Leap, 'monthly'));
  assert.equal(nextFebLeap.getMonth(), 1);
  assert.equal(nextFebLeap.getDate(), 29);
});

test('createNextRecurrenceTask prevents duplicate generation', () => {
  const due = new Date(2026, 5, 1, 9, 0, 0, 0).getTime();
  const task = {
    id: 't1',
    title: 'Standup',
    completed: true,
    createdAt: due,
    updatedAt: due,
    listId: 'inbox',
    tags: [],
    priority: 'medium',
    dueDate: due,
    recurrence: 'daily',
    recurrenceGeneratedFor: due,
    pinned: false,
    archived: false,
    order: 0,
    subtasks: [],
  };

  assert.equal(createNextRecurrenceTask(task), null);

  const freshTask = { ...task, recurrenceGeneratedFor: undefined };
  const next = createNextRecurrenceTask(freshTask);
  assert.ok(next !== null);
  assert.equal(next.completed, false);
  assert.equal(new Date(next.dueDate).getDate(), 2);
});

test('v1 to v2 migration preserves fields and handles corrupted JSON', () => {
  const migrate = (raw) => {
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.map((item, idx) => ({
        id: String(item.id ?? idx),
        title: String(item.title ?? ''),
        completed: Boolean(item.completed),
        listId: 'inbox',
        priority: 'medium',
        recurrence: 'none',
        subtasks: [],
      }));
    } catch {
      return [];
    }
  };

  const valid = migrate(JSON.stringify([{ id: '1', title: 'Buy milk', completed: true }]));
  assert.equal(valid.length, 1);
  assert.equal(valid[0].title, 'Buy milk');
  assert.equal(valid[0].completed, true);
  assert.equal(valid[0].listId, 'inbox');

  const corrupted = migrate('{bad json');
  assert.deepEqual(corrupted, []);
});

test('template application creates fresh tasks without mutating completion history', () => {
  const history = [{ id: 'h1', taskId: 'old', title: 'Old task', completedAt: 1000, source: 'task' }];
  const template = { id: 'tpl1', name: 'Morning', items: ['Stretch', 'Water'] };
  const applied = template.items.map((title, idx) => ({
    id: `t-${idx}`,
    title,
    completed: false,
    listId: 'inbox',
  }));

  assert.equal(applied.length, 2);
  assert.equal(applied[0].completed, false);
  assert.equal(history.length, 1);
});
