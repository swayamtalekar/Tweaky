import { EffortLevel, Priority, RecurrenceRule } from '../types/models';

export interface ParsedTaskInput {
  cleanTitle: string;
  dueDate?: number;
  hasTime: boolean;
  tags: string[];
  category?: string;
  priority?: Priority;
  recurrence?: RecurrenceRule;
  customIntervalDays?: number;
  estimatedMinutes?: number;
  effort?: EffortLevel;
}

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

/**
 * Pure-TypeScript smart text parser for natural-language task metadata.
 * Recognizes dates, times, #tags, @category, !priority / p1-p3, recurrence, and ~duration.
 */
export function parseSmartTaskInput(raw: string, now = new Date()): ParsedTaskInput {
  let text = raw.trim();
  const tags: string[] = [];
  let category: string | undefined;
  let priority: Priority | undefined;
  let recurrence: RecurrenceRule | undefined;
  let customIntervalDays: number | undefined;
  let estimatedMinutes: number | undefined;
  let effort: EffortLevel | undefined;
  let targetDate: Date | undefined;
  let hasTime = false;
  let hours = 9;
  let minutes = 0;

  // 1. Tags (#tag)
  text = text.replace(/(?:^|\s)#([a-zA-Z0-9_-]+)/g, (_m, tag: string) => {
    const normalized = tag.toLowerCase();
    if (!tags.includes(normalized)) tags.push(normalized);
    return '';
  });

  // 2. Category (@category)
  text = text.replace(/(?:^|\s)@([a-zA-Z0-9_-]+)/g, (_m, cat: string) => {
    category = cat.toLowerCase();
    return '';
  });

  // 3. Priority (!high, !medium, !low, p1, p2, p3)
  text = text.replace(/(?:^|\s)(!high|!med|!medium|!low|\bp1\b|\bp2\b|\bp3\b)/gi, (_m, token: string) => {
    const lower = token.toLowerCase();
    if (lower === '!high' || lower === 'p1') priority = 'high';
    else if (lower === '!med' || lower === '!medium' || lower === 'p2') priority = 'medium';
    else if (lower === '!low' || lower === 'p3') priority = 'low';
    return '';
  });

  // 4. Duration (~15m, ~1h, 30min)
  text = text.replace(/(?:^|\s)~?(\d+)\s*(m|min|mins|h|hr|hrs)\b/gi, (_m, numStr: string, unit: string) => {
    const val = parseInt(numStr, 10);
    if (!isNaN(val) && val > 0) {
      const mins = unit.toLowerCase().startsWith('h') ? val * 60 : val;
      estimatedMinutes = mins;
      effort = mins <= 15 ? 'quick' : mins <= 45 ? 'medium' : 'deep';
    }
    return '';
  });

  // 5. Recurrence (every N days, every day/daily, every week/weekly, every month/monthly)
  text = text.replace(/\bevery\s+(\d+)\s+days?\b/gi, (_m, n: string) => {
    const days = parseInt(n, 10);
    if (days > 0) {
      recurrence = 'custom';
      customIntervalDays = days;
    }
    return '';
  });
  text = text.replace(/\b(every\s+day|daily)\b/gi, () => {
    recurrence = 'daily';
    return '';
  });
  text = text.replace(/\b(every\s+week|weekly)\b/gi, () => {
    recurrence = 'weekly';
    return '';
  });
  text = text.replace(/\b(every\s+month|monthly)\b/gi, () => {
    recurrence = 'monthly';
    return '';
  });

  // 6. Dates: today, tomorrow, in N days, next <weekday>, YYYY-MM-DD
  text = text.replace(/\b(today|tomorrow|tmr)\b/gi, (_m, word: string) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (word.toLowerCase() !== 'today') {
      d.setDate(d.getDate() + 1);
    }
    targetDate = d;
    return '';
  });

  if (!targetDate) {
    text = text.replace(/\bin\s+(\d+)\s+days?\b/gi, (_m, n: string) => {
      const days = parseInt(n, 10);
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      d.setDate(d.getDate() + days);
      targetDate = d;
      return '';
    });
  }

  if (!targetDate) {
    text = text.replace(
      /\bnext\s+(sunday|sun|monday|mon|tuesday|tue|wednesday|wed|thursday|thu|friday|fri|saturday|sat)\b/gi,
      (_m, dayName: string) => {
        const targetDay = WEEKDAYS[dayName.toLowerCase()];
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const diff = (targetDay - d.getDay() + 7) % 7 || 7;
        d.setDate(d.getDate() + diff);
        targetDate = d;
        return '';
      }
    );
  }

  if (!targetDate) {
    text = text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/, (_m, y: string, m: string, dStr: string) => {
      const yr = parseInt(y, 10);
      const mo = parseInt(m, 10) - 1;
      const da = parseInt(dStr, 10);
      const candidate = new Date(yr, mo, da);
      if (
        !isNaN(candidate.getTime()) &&
        candidate.getFullYear() === yr &&
        candidate.getMonth() === mo &&
        candidate.getDate() === da
      ) {
        targetDate = candidate;
      }
      return '';
    });
  }

  // 7. Time: "at 5pm", "at 17:30", "9:30am", "5pm"
  text = text.replace(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/gi, (_m, hStr: string, mStr: string, mer: string) => {
    let h = parseInt(hStr, 10);
    const m = mStr ? parseInt(mStr, 10) : 0;
    if (mer.toLowerCase() === 'pm' && h < 12) h += 12;
    if (mer.toLowerCase() === 'am' && h === 12) h = 0;
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      hours = h;
      minutes = m;
      hasTime = true;
    }
    return '';
  });

  if (!hasTime) {
    text = text.replace(/\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/gi, (_m, hStr: string, mStr: string) => {
      hours = parseInt(hStr, 10);
      minutes = parseInt(mStr, 10);
      hasTime = true;
      return '';
    });
  }

  let dueDate: number | undefined;
  if (targetDate || hasTime) {
    const base = targetDate ?? new Date(now.getFullYear(), now.getMonth(), now.getDate());
    base.setHours(hours, minutes, 0, 0);
    dueDate = base.getTime();
  }

  const cleanTitle = text.replace(/\s+/g, ' ').trim();

  return {
    cleanTitle,
    dueDate,
    hasTime,
    tags,
    category,
    priority,
    recurrence,
    customIntervalDays,
    estimatedMinutes,
    effort,
  };
}
