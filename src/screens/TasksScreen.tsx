import React, { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Image,
  LayoutAnimation,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { QuickAddSheet } from '../components/QuickAddSheet';
import { TaskDetailModal } from '../components/TaskDetailModal';
import { TaskRow } from '../components/TaskRow';
import { useApp } from '../context/AppContext';
import { EffortLevel, Priority, Task } from '../types/models';
import { hapticMedium, hapticSelection } from '../utils/haptics';

const PLUS_ICON = require('../../assets/icons/plus.png');

type SmartView =
  | 'all'
  | 'today'
  | 'upcoming'
  | 'overdue'
  | 'important'
  | 'completed'
  | 'archived';

type SortMode = 'manual' | 'priority' | 'dueDate' | 'created';

const SMART_VIEWS: { key: SmartView; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'today', label: 'Today' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'important', label: 'Important' },
  { key: 'archived', label: 'Archived' },
];

const PRIORITY_WEIGHT: Record<Priority, number> = { high: 3, medium: 2, low: 1 };

export function TasksScreen() {
  const { colors, tasks, lists, addList } = useApp();

  const [smartView, setSmartView] = useState<SmartView>('all');
  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('manual');
  const [filterPriority, setFilterPriority] = useState<Priority | null>(null);
  const [filterEffort, setFilterEffort] = useState<EffortLevel | null>(null);
  const [maxMinutes, setMaxMinutes] = useState<number | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  const [quickAddVisible, setQuickAddVisible] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);

  const [newListModal, setNewListModal] = useState(false);
  const [newListName, setNewListName] = useState('');

  // Clear stale list filter if that list was deleted from More -> Task Lists
  useEffect(() => {
    if (selectedListId && !lists.some((l) => l.id === selectedListId)) {
      setSelectedListId(null);
    }
  }, [selectedListId, lists]);

  const counts = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    const endOfToday = startOfToday + 86400000 - 1;

    const result: Record<SmartView, number> = {
      all: 0,
      today: 0,
      upcoming: 0,
      overdue: 0,
      important: 0,
      completed: 0,
      archived: 0,
    };
    let activeOpen = 0;

    for (const t of tasks) {
      if (t.archived) {
        result.archived++;
        continue;
      }
      result.all++;
      if (t.completed) {
        result.completed++;
        continue;
      }
      activeOpen++;
      if (t.priority === 'high') result.important++;
      if (t.dueDate !== undefined) {
        if (t.dueDate < startOfToday) result.overdue++;
        else if (t.dueDate <= endOfToday) result.today++;
        else result.upcoming++;
      }
    }

    return { ...result, activeOpen };
  }, [tasks]);

  const activeFilterCount =
    (filterPriority ? 1 : 0) +
    (filterEffort ? 1 : 0) +
    (maxMinutes ? 1 : 0) +
    (sortMode !== 'manual' ? 1 : 0);

  const filteredTasks = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    const endOfToday = startOfToday + 86400000 - 1;
    const q = search.trim().toLowerCase();

    const list = tasks.filter((t) => {
      if (selectedListId && t.listId !== selectedListId) return false;

      if (smartView === 'archived') {
        if (!t.archived) return false;
      } else {
        if (t.archived) return false;
        if (smartView === 'completed' && !t.completed) return false;
        if (smartView !== 'completed' && smartView !== 'all' && t.completed) {
          return false;
        }
        if (smartView === 'today') {
          if (!t.dueDate || t.dueDate < startOfToday || t.dueDate > endOfToday) {
            return false;
          }
        } else if (smartView === 'upcoming') {
          if (!t.dueDate || t.dueDate <= endOfToday) return false;
        } else if (smartView === 'overdue') {
          if (!t.dueDate || t.dueDate >= startOfToday) return false;
        } else if (smartView === 'important') {
          if (t.priority !== 'high') return false;
        }
      }

      if (filterPriority && t.priority !== filterPriority) return false;
      if (filterEffort && t.effort !== filterEffort) return false;
      if (maxMinutes && (!t.estimatedMinutes || t.estimatedMinutes > maxMinutes)) {
        return false;
      }

      if (q) {
        const hay = `${t.title} ${t.category ?? ''} ${t.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    return [...list].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (sortMode === 'priority') {
        return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
      }
      if (sortMode === 'dueDate') {
        return (
          (a.dueDate ?? Number.MAX_SAFE_INTEGER) -
          (b.dueDate ?? Number.MAX_SAFE_INTEGER)
        );
      }
      if (sortMode === 'created') {
        return b.createdAt - a.createdAt;
      }
      return a.order - b.order;
    });
  }, [
    tasks,
    selectedListId,
    smartView,
    filterPriority,
    filterEffort,
    maxMinutes,
    search,
    sortMode,
  ]);

  const handleCreateList = () => {
    if (!newListName.trim()) return;
    addList(newListName, '#111827');
    setNewListName('');
    setNewListModal(false);
  };

  const clearFilters = () => {
    setSortMode('manual');
    setFilterPriority(null);
    setFilterEffort(null);
    setMaxMinutes(null);
  };

  const toggleFilterPanel = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setShowFilters((f) => !f);
  };

  const selectView = (view: SmartView) => {
    hapticSelection();
    setSelectedListId(null);
    setSmartView(view);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Top Header */}
      <View style={styles.topBar}>
        <View>
          <Text style={[styles.heading, { color: colors.text }]}>Tasks</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {counts.activeOpen} active · {counts.archived} archived
          </Text>
        </View>
      </View>

      {/* Quick Glance Stats Strip */}
      <View style={styles.statsRow}>
        {[
          { key: 'all' as SmartView, label: 'Open', value: counts.activeOpen },
          { key: 'today' as SmartView, label: 'Today', value: counts.today },
          {
            key: 'important' as SmartView,
            label: 'High',
            value: counts.important,
          },
          {
            key: 'overdue' as SmartView,
            label: 'Overdue',
            value: counts.overdue,
          },
        ].map((stat) => {
          const active = !selectedListId && smartView === stat.key;
          return (
            <Pressable
              key={stat.key}
              onPress={() => selectView(stat.key)}
              style={[
                styles.statCard,
                {
                  backgroundColor: active ? colors.accent : colors.surface,
                  borderColor: active ? colors.accent : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.statValue,
                  { color: active ? colors.accentText : colors.text },
                ]}
              >
                {stat.value}
              </Text>
              <Text
                style={[
                  styles.statLabel,
                  {
                    color: active ? colors.accentText : colors.textSecondary,
                    opacity: active ? 0.85 : 1,
                  },
                ]}
              >
                {stat.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Search & Filter Row */}
      <View style={styles.searchRow}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search tasks, #tags, @category..."
          placeholderTextColor={colors.textMuted}
          style={[
            styles.searchInput,
            {
              backgroundColor: colors.surface,
              color: colors.text,
              borderColor: colors.border,
            },
          ]}
        />
        <Pressable
          onPress={toggleFilterPanel}
          style={[
            styles.filterToggle,
            {
              backgroundColor:
                showFilters || activeFilterCount > 0
                  ? colors.accent
                  : colors.surface,
              borderColor:
                showFilters || activeFilterCount > 0
                  ? colors.accent
                  : colors.border,
            },
          ]}
        >
          <Text
            style={{
              color:
                showFilters || activeFilterCount > 0
                  ? colors.accentText
                  : colors.text,
              fontSize: 13,
              fontWeight: '600',
            }}
          >
            {activeFilterCount > 0 ? `Filter (${activeFilterCount})` : 'Filter'}
          </Text>
        </Pressable>
      </View>

      {/* Smart Views & Custom Lists */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipsScroll}
        contentContainerStyle={styles.chipsContent}
      >
        {SMART_VIEWS.map((v) => {
          const active = !selectedListId && smartView === v.key;
          return (
            <Pressable
              key={v.key}
              onPress={() => selectView(v.key)}
              style={[
                styles.chip,
                {
                  backgroundColor: active
                    ? colors.accent
                    : colors.surfaceSecondary,
                },
              ]}
            >
              <Text
                style={{
                  color: active ? colors.accentText : colors.text,
                  fontSize: 12,
                  fontWeight: '600',
                }}
              >
                {v.label} ({counts[v.key]})
              </Text>
            </Pressable>
          );
        })}
        {lists.map((l) => {
          const active = selectedListId === l.id;
          return (
            <Pressable
              key={l.id}
              onPress={() => setSelectedListId(active ? null : l.id)}
              style={[
                styles.chip,
                {
                  backgroundColor: active
                    ? colors.accent
                    : colors.surfaceSecondary,
                },
              ]}
            >
              <Text
                style={{
                  color: active ? colors.accentText : colors.text,
                  fontSize: 12,
                  fontWeight: '600',
                }}
              >
                {l.name}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          onPress={() => setNewListModal(true)}
          style={[
            styles.chip,
            {
              backgroundColor: colors.surface,
              borderWidth: 1,
              borderColor: colors.border,
            },
          ]}
        >
          <Text style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}>
            + List
          </Text>
        </Pressable>
      </ScrollView>

      {/* Expandable Filter Panel */}
      {showFilters && (
        <View
          style={[
            styles.filterPanel,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.filterHeader}>
            <Text style={[styles.filterHeading, { color: colors.text }]}>
              Sort & Filters
            </Text>
            {activeFilterCount > 0 && (
              <Pressable onPress={clearFilters} hitSlop={8}>
                <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '600' }}>
                  Clear All
                </Text>
              </Pressable>
            )}
          </View>
          <View style={styles.filterRow}>
            <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>
              Sort
            </Text>
            {(['manual', 'priority', 'dueDate', 'created'] as SortMode[]).map((s) => (
              <Pressable
                key={s}
                onPress={() => setSortMode(s)}
                style={[
                  styles.miniPill,
                  {
                    backgroundColor:
                      sortMode === s ? colors.accent : colors.surfaceSecondary,
                  },
                ]}
              >
                <Text
                  style={{
                    color: sortMode === s ? colors.accentText : colors.text,
                    fontSize: 11,
                    fontWeight: '600',
                    textTransform: 'capitalize',
                  }}
                >
                  {s === 'dueDate' ? 'Due Date' : s}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.filterRow}>
            <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>
              Priority
            </Text>
            {(['high', 'medium', 'low'] as Priority[]).map((p) => (
              <Pressable
                key={p}
                onPress={() => setFilterPriority(filterPriority === p ? null : p)}
                style={[
                  styles.miniPill,
                  {
                    backgroundColor:
                      filterPriority === p
                        ? colors.accent
                        : colors.surfaceSecondary,
                  },
                ]}
              >
                <Text
                  style={{
                    color: filterPriority === p ? colors.accentText : colors.text,
                    fontSize: 11,
                    fontWeight: '600',
                    textTransform: 'capitalize',
                  }}
                >
                  {p}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.filterRow}>
            <Text style={[styles.filterLabel, { color: colors.textSecondary }]}>
              Effort
            </Text>
            {(['quick', 'medium', 'deep'] as EffortLevel[]).map((ef) => (
              <Pressable
                key={ef}
                onPress={() => setFilterEffort(filterEffort === ef ? null : ef)}
                style={[
                  styles.miniPill,
                  {
                    backgroundColor:
                      filterEffort === ef ? colors.accent : colors.surfaceSecondary,
                  },
                ]}
              >
                <Text
                  style={{
                    color: filterEffort === ef ? colors.accentText : colors.text,
                    fontSize: 11,
                    fontWeight: '600',
                    textTransform: 'capitalize',
                  }}
                >
                  {ef}
                </Text>
              </Pressable>
            ))}
            {[15, 30, 60].map((m) => (
              <Pressable
                key={m}
                onPress={() => setMaxMinutes(maxMinutes === m ? null : m)}
                style={[
                  styles.miniPill,
                  {
                    backgroundColor:
                      maxMinutes === m ? colors.accent : colors.surfaceSecondary,
                  },
                ]}
              >
                <Text
                  style={{
                    color: maxMinutes === m ? colors.accentText : colors.text,
                    fontSize: 11,
                    fontWeight: '600',
                  }}
                >
                  {'<='}
                  {m}m
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      {/* Task List */}
      <FlatList
        data={filteredTasks}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => (
          <TaskRow
            task={item}
            onPressDetail={setEditingTask}
          />
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <View
              style={[
                styles.emptyIconCircle,
                {
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: colors.border,
                },
              ]}
            >
              <Image
                source={PLUS_ICON}
                style={[styles.emptyIcon, { tintColor: colors.textMuted }]}
              />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              No matching tasks
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              Tap Add Task below to create a task with color, priority, due date,
              alarm, and duration.
            </Text>
          </View>
        }
      />

      {/* Big Prominent Add Task Floating Button */}
      <Pressable
        onPress={() => {
          hapticMedium();
          setQuickAddVisible(true);
        }}
        style={({ pressed }) => [
          styles.fab,
          {
            backgroundColor: colors.accent,
            opacity: pressed ? 0.9 : 1,
            transform: [{ scale: pressed ? 0.97 : 1 }],
          },
        ]}
        accessibilityRole="button"
        accessibilityLabel="Add new task"
      >
        <Image
          source={PLUS_ICON}
          style={[styles.fabIcon, { tintColor: colors.accentText }]}
        />
        <Text style={[styles.fabLabel, { color: colors.accentText }]}>
          Add Task
        </Text>
      </Pressable>

      <QuickAddSheet
        visible={quickAddVisible}
        defaultListId={selectedListId ?? 'inbox'}
        onClose={() => setQuickAddVisible(false)}
      />
      <TaskDetailModal task={editingTask} onClose={() => setEditingTask(null)} />

      <Modal
        visible={newListModal}
        transparent
        animationType="fade"
        onRequestClose={() => setNewListModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setNewListModal(false)}
          />
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              New Checklist
            </Text>
            <TextInput
              value={newListName}
              onChangeText={setNewListName}
              placeholder="List name..."
              placeholderTextColor={colors.textMuted}
              autoFocus
              onSubmitEditing={handleCreateList}
              style={[
                styles.modalInput,
                { backgroundColor: colors.surfaceSecondary, color: colors.text },
              ]}
            />
            <Pressable
              onPress={handleCreateList}
              style={[styles.modalBtn, { backgroundColor: colors.accent }]}
            >
              <Text style={{ color: colors.accentText, fontWeight: '700' }}>
                Create
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 12,
  },
  heading: { fontSize: 30, fontWeight: '700', letterSpacing: -0.5 },
  subtitle: { fontSize: 13, marginTop: 2 },
  selectBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  statsRow: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    gap: 8,
    marginBottom: 12,
  },
  statCard: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  statValue: {
    fontSize: 18,
    fontWeight: '700',
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  searchRow: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    gap: 8,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  filterToggle: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
  },
  chipsScroll: { maxHeight: 40, marginBottom: 10 },
  chipsContent: { paddingHorizontal: 20, gap: 8, alignItems: 'center' },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  filterPanel: {
    marginHorizontal: 20,
    marginBottom: 10,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
  },
  filterHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  filterHeading: { fontSize: 13, fontWeight: '700' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  filterLabel: { fontSize: 11, fontWeight: '700', width: 48 },
  miniPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  bulkBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginHorizontal: 20,
    marginBottom: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  bulkActions: { flexDirection: 'row', gap: 14 },
  listContent: { paddingHorizontal: 20, paddingBottom: 110, paddingTop: 2 },
  empty: {
    alignItems: 'center',
    paddingTop: 56,
    paddingHorizontal: 28,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyIcon: {
    width: 24,
    height: 24,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 18,
    height: 58,
    paddingHorizontal: 22,
    borderRadius: 29,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 8,
  },
  fabIcon: {
    width: 24,
    height: 24,
  },
  fabLabel: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: { borderRadius: 18, padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: '700', marginBottom: 12 },
  modalInput: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
    fontSize: 15,
  },
  modalBtn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
});
