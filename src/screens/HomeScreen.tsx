import React, { useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

const APP_LOGO = require('../../assets/icon.png');
import { TaskDetailModal } from '../components/TaskDetailModal';
import { TaskRow } from '../components/TaskRow';
import { useApp } from '../context/AppContext';
import { Task } from '../types/models';

export function HomeScreen() {
  const {
    colors,
    tasks,
    rescheduleTasks,
  } = useApp();

  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [reviewVisible, setReviewVisible] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState<number>(() => new Date().getDate());

  const activeTasks = useMemo(() => tasks.filter((t) => !t.archived), [tasks]);

  const { todayTasks, overdueTasks, upcomingCount, importantCount } =
    useMemo(() => {
      const now = new Date();
      const startOfToday = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate()
      ).getTime();
      const endOfToday = startOfToday + 86400000 - 1;

      const today: Task[] = [];
      const overdue: Task[] = [];
      let upcoming = 0;
      let important = 0;
      let completed = 0;

      for (const t of activeTasks) {
        if (t.completed) {
          completed++;
          continue;
        }
        if (t.priority === 'high') important++;
        if (t.dueDate !== undefined) {
          if (t.dueDate < startOfToday) overdue.push(t);
          else if (t.dueDate <= endOfToday) today.push(t);
          else upcoming++;
        }
      }

      return {
        todayTasks: today,
        overdueTasks: overdue,
        upcomingCount: upcoming,
        importantCount: important,
        completedCount: completed,
      };
    }, [activeTasks]);

  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: (number | null)[] = Array(firstWeekday).fill(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    return cells;
  }, [calendarMonth]);

  const selectedDayTasks = useMemo(() => {
    const y = calendarMonth.getFullYear();
    const m = calendarMonth.getMonth();
    const start = new Date(y, m, selectedDay).getTime();
    const end = start + 86400000 - 1;
    return activeTasks.filter(
      (t) => t.dueDate !== undefined && t.dueDate >= start && t.dueDate <= end
    );
  }, [activeTasks, calendarMonth, selectedDay]);

  const handleRescheduleAll = (daysOffset: number) => {
    const d = new Date();
    d.setDate(d.getDate() + daysOffset);
    d.setHours(9, 0, 0, 0);
    rescheduleTasks(
      overdueTasks.map((t) => t.id),
      d.getTime()
    );
    setReviewVisible(false);
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.headerRow}>
        <View style={styles.brandRow}>
          <Image source={APP_LOGO} style={styles.brandLogo} />
          <View>
            <Text style={[styles.title, { color: colors.text }]}>Tweaky</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              {todayTasks.length} due today · {activeTasks.length} active
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.summaryGrid}>
        {[
          { label: 'Today', count: todayTasks.length },
          { label: 'Overdue', count: overdueTasks.length },
          { label: 'Upcoming', count: upcomingCount },
          { label: 'Important', count: importantCount },
        ].map((card) => (
          <View
            key={card.label}
            style={[
              styles.summaryCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.summaryCount, { color: colors.text }]}>
              {card.count}
            </Text>
            <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
              {card.label}
            </Text>
          </View>
        ))}
      </View>

      {overdueTasks.length > 0 && (
        <Pressable
          onPress={() => setReviewVisible(true)}
          style={[
            styles.reviewBanner,
            { backgroundColor: colors.surface, borderColor: colors.warning },
          ]}
        >
          <Text style={[styles.reviewTitle, { color: colors.text }]}>
            Daily Review: {overdueTasks.length} unfinished task
            {overdueTasks.length > 1 ? 's' : ''}
          </Text>
          <Text style={{ color: colors.warning, fontWeight: '700', fontSize: 13 }}>
            Reschedule →
          </Text>
        </Pressable>
      )}

      <Text style={[styles.sectionTitle, { color: colors.text }]}>Today</Text>
      {todayTasks.length === 0 ? (
        <Text style={[styles.emptyText, { color: colors.textMuted }]}>
          Nothing due today. Add tasks from the Tasks tab.
        </Text>
      ) : (
        todayTasks.map((t) => (
          <TaskRow key={t.id} task={t} onPressDetail={setEditingTask} />
        ))
      )}

      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Calendar</Text>
        <View style={styles.calNav}>
          <Pressable
            onPress={() => {
              const next = new Date(
                calendarMonth.getFullYear(),
                calendarMonth.getMonth() - 1,
                1
              );
              const maxDay = new Date(
                next.getFullYear(),
                next.getMonth() + 1,
                0
              ).getDate();
              setCalendarMonth(next);
              setSelectedDay((d) => Math.min(d, maxDay));
            }}
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            hitSlop={8}
          >
            <Text style={{ color: colors.text, fontSize: 16 }}>‹</Text>
          </Pressable>
          <Text style={{ color: colors.textSecondary, fontSize: 13, fontWeight: '600' }}>
            {calendarMonth.toLocaleDateString(undefined, {
              month: 'short',
              year: 'numeric',
            })}
          </Text>
          <Pressable
            onPress={() => {
              const next = new Date(
                calendarMonth.getFullYear(),
                calendarMonth.getMonth() + 1,
                1
              );
              const maxDay = new Date(
                next.getFullYear(),
                next.getMonth() + 1,
                0
              ).getDate();
              setCalendarMonth(next);
              setSelectedDay((d) => Math.min(d, maxDay));
            }}
            accessibilityRole="button"
            accessibilityLabel="Next month"
            hitSlop={8}
          >
            <Text style={{ color: colors.text, fontSize: 16 }}>›</Text>
          </Pressable>
        </View>
      </View>

      <View
        style={[
          styles.calendarCard,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.calWeekRow}>
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((wd, i) => (
            <Text key={i} style={[styles.calWeekLabel, { color: colors.textMuted }]}>
              {wd}
            </Text>
          ))}
        </View>
        <View style={styles.calGrid}>
          {calendarDays.map((day, idx) => {
            const isSelected = day === selectedDay;
            const dayStart = day
              ? new Date(
                  calendarMonth.getFullYear(),
                  calendarMonth.getMonth(),
                  day
                ).getTime()
              : 0;
            const hasTasks =
              day !== null &&
              activeTasks.some(
                (t) =>
                  t.dueDate !== undefined &&
                  t.dueDate >= dayStart &&
                  t.dueDate < dayStart + 86400000
              );

            return (
              <Pressable
                key={idx}
                disabled={!day}
                onPress={() => day && setSelectedDay(day)}
                style={[
                  styles.calCell,
                  isSelected && {
                    backgroundColor: colors.accent,
                    borderRadius: 10,
                  },
                ]}
              >
                <Text
                  style={{
                    color: isSelected
                      ? colors.accentText
                      : day
                      ? colors.text
                      : 'transparent',
                    fontSize: 13,
                    fontWeight: isSelected ? '700' : '500',
                  }}
                >
                  {day ?? ''}
                </Text>
                {hasTasks && (
                  <View
                    style={[
                      styles.calDot,
                      {
                        backgroundColor: isSelected
                          ? colors.accentText
                          : colors.accent,
                      },
                    ]}
                  />
                )}
              </Pressable>
            );
          })}
        </View>
        <Text style={[styles.calSummary, { color: colors.textSecondary }]}>
          {selectedDayTasks.length} task{selectedDayTasks.length === 1 ? '' : 's'} on{' '}
          {calendarMonth.toLocaleDateString(undefined, { month: 'short' })} {selectedDay}
        </Text>
      </View>

      <TaskDetailModal task={editingTask} onClose={() => setEditingTask(null)} />

      <Modal
        visible={reviewVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setReviewVisible(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setReviewVisible(false)}
        >
          <Pressable
            style={[styles.modalCard, { backgroundColor: colors.surface }]}
            onPress={() => {}}
          >
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              Daily Review
            </Text>
            <Text style={{ color: colors.textSecondary, marginBottom: 14 }}>
              Reschedule {overdueTasks.length} unfinished task
              {overdueTasks.length > 1 ? 's' : ''}:
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => handleRescheduleAll(0)}
                style={[styles.modalBtn, { backgroundColor: colors.accent }]}
              >
                <Text style={{ color: colors.accentText, fontWeight: '700' }}>
                  Today
                </Text>
              </Pressable>
              <Pressable
                onPress={() => handleRescheduleAll(1)}
                style={[styles.modalBtn, { backgroundColor: colors.surfaceSecondary }]}
              >
                <Text style={{ color: colors.text, fontWeight: '600' }}>Tomorrow</Text>
              </Pressable>
              <Pressable
                onPress={() => handleRescheduleAll(7)}
                style={[styles.modalBtn, { backgroundColor: colors.surfaceSecondary }]}
              >
                <Text style={{ color: colors.text, fontWeight: '600' }}>Next Week</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20, paddingBottom: 32 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  brandLogo: {
    width: 42,
    height: 42,
    borderRadius: 11,
  },
  title: { fontSize: 28, fontWeight: '700' },
  subtitle: { fontSize: 13, marginTop: 2 },
  addBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 16,
  },
  summaryCard: {
    width: '48%',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  summaryCount: { fontSize: 22, fontWeight: '700' },
  summaryLabel: { fontSize: 12, marginTop: 2 },
  reviewBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 16,
  },
  reviewTitle: { fontSize: 14, fontWeight: '600' },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 8,
  },
  sectionTitle: { fontSize: 17, fontWeight: '700', marginBottom: 8 },
  emptyText: { fontSize: 13, marginBottom: 12 },
  calNav: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  calendarCard: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  calWeekRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  calWeekLabel: {
    width: '14.28%',
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '600',
  },
  calGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 4 },
  calCell: {
    width: '14.28%',
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 2,
  },
  calSummary: { fontSize: 12, marginTop: 8, textAlign: 'center' },
  tplRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
  },
  tplBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: { borderRadius: 16, padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  modalActions: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  modalBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
  tplInput: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
    fontSize: 14,
  },
});
