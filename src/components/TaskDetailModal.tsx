import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

const SCREEN_HEIGHT = Dimensions.get('window').height;
import { useApp } from '../context/AppContext';
import { TASK_COLORS } from '../theme/theme';
import { EffortLevel, Priority, RecurrenceRule, Subtask, Task } from '../types/models';
import { hapticSelection, hapticSuccess } from '../utils/haptics';
import {
  AlarmConfigPanel,
  AlarmConfigValue,
  fromTriggerTimestamp,
  toTriggerTimestamp,
} from './AlarmConfigPanel';

interface TaskDetailModalProps {
  task: Task | null;
  onClose: () => void;
}

export function TaskDetailModal({ task, onClose }: TaskDetailModalProps) {
  const { colors, lists, updateTask, reminders, addReminder, deleteReminder } = useApp();
  const [title, setTitle] = useState('');
  const [color, setColor] = useState<string>(TASK_COLORS[0].hex);
  const [priority, setPriority] = useState<Priority>('medium');
  const [effort, setEffort] = useState<EffortLevel | undefined>(undefined);
  const [estimatedMinutes, setEstimatedMinutes] = useState('');
  const [category, setCategory] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [listId, setListId] = useState('inbox');
  const [recurrence, setRecurrence] = useState<RecurrenceRule>('none');
  const [dueDate, setDueDate] = useState<number | undefined>(undefined);
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [newSubtask, setNewSubtask] = useState('');
  const [alertMode, setAlertMode] = useState<'none' | 'notification' | 'alarm'>('none');
  const [alarmConfig, setAlarmConfig] = useState<AlarmConfigValue>({
    hour12: 9,
    minute: 0,
    ampm: 'AM',
    soundName: 'System Default',
    vibrate: true,
    gradualVolume: true,
  });
  const [isClockDragging, setIsClockDragging] = useState(false);

  const hydratedTaskIdRef = useRef<string | null>(null);
  const savingRef = useRef(false);
  const existingReminder = task
    ? reminders.find((r) => r.taskId === task.id && r.enabled)
    : undefined;

  useEffect(() => {
    if (!task) {
      hydratedTaskIdRef.current = null;
      return;
    }
    // Only hydrate when opening a different task so background reminder updates never wipe unsaved edits
    if (hydratedTaskIdRef.current === task.id) return;
    hydratedTaskIdRef.current = task.id;
    savingRef.current = false;

    setTitle(task.title);
    setColor(task.color ?? TASK_COLORS[0].hex);
    setPriority(task.priority);
    setEffort(task.effort);
    setEstimatedMinutes(task.estimatedMinutes ? String(task.estimatedMinutes) : '');
    setCategory(task.category ?? '');
    setTagsText(task.tags.join(', '));
    setListId(lists.some((l) => l.id === task.listId) ? task.listId : 'inbox');
    setRecurrence(task.recurrence);
    setDueDate(task.dueDate);
    setSubtasks(task.subtasks);
    const rem = reminders.find((r) => r.taskId === task.id && r.enabled);
    setAlertMode(rem ? 'alarm' : 'none');
    if (rem) {
      const parsedTime = fromTriggerTimestamp(rem.snoozedUntil ?? rem.triggerAt);
      setAlarmConfig({
        ...parsedTime,
        soundName: rem.soundName ?? 'System Default',
        soundUri: rem.soundUri,
        vibrate: rem.vibrate,
        gradualVolume: rem.gradualVolume,
      });
    } else {
      setAlarmConfig({
        hour12: 9,
        minute: 0,
        ampm: 'AM',
        soundName: 'System Default',
        vibrate: true,
        gradualVolume: true,
      });
    }
    setIsClockDragging(false);
  }, [task, lists, reminders]);

  const slideY = useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  useEffect(() => {
    if (task) {
      slideY.setValue(SCREEN_HEIGHT);
      Animated.spring(slideY, {
        toValue: 0,
        useNativeDriver: true,
        damping: 26,
        stiffness: 280,
        mass: 0.9,
      }).start();
    }
  }, [task, slideY]);

  const dismissWithAnim = () => {
    Animated.timing(slideY, {
      toValue: SCREEN_HEIGHT,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => onClose());
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_evt, gs) => gs.dy > 4,
      onPanResponderMove: (_evt, gs) => {
        if (gs.dy > 0) slideY.setValue(gs.dy);
      },
      onPanResponderRelease: (_evt, gs) => {
        if (gs.dy > 90 || gs.vy > 0.8) {
          dismissWithAnim();
        } else {
          Animated.spring(slideY, {
            toValue: 0,
            useNativeDriver: true,
            damping: 20,
            stiffness: 240,
          }).start();
        }
      },
    })
  ).current;

  if (!task) return null;

  const setPresetDue = (daysFromNow: number | undefined) => {
    if (daysFromNow === undefined) {
      setDueDate(undefined);
      return;
    }
    const d = new Date();
    d.setDate(d.getDate() + daysFromNow);
    d.setHours(9, 0, 0, 0);
    setDueDate(d.getTime());
  };

  const handleAddSubtask = () => {
    const trimmed = newSubtask.trim();
    if (!trimmed) return;
    setSubtasks((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, title: trimmed, completed: false },
    ]);
    setNewSubtask('');
  };

  const handleSave = async () => {
    if (savingRef.current) return;
    const trimmed = title.trim();
    if (!trimmed) return;
    savingRef.current = true;
    const mins = parseInt(estimatedMinutes, 10);
    const parsedTags = tagsText
      .split(',')
      .map((s) => s.trim().replace(/^#/, '').toLowerCase())
      .filter(Boolean);

    updateTask(task.id, {
      title: trimmed,
      color,
      priority,
      effort,
      estimatedMinutes: !isNaN(mins) && mins > 0 ? mins : undefined,
      category: category.trim().replace(/^@/, '').toLowerCase() || undefined,
      tags: parsedTags,
      listId,
      recurrence,
      dueDate,
      subtasks,
    });

    if (alertMode === 'none' && existingReminder) {
      await deleteReminder(existingReminder.id);
    } else if (alertMode !== 'none') {
      if (existingReminder) {
        await deleteReminder(existingReminder.id);
      }
      await addReminder({
        taskId: task.id,
        triggerAt: toTriggerTimestamp(alarmConfig, dueDate),
        type: alertMode,
        recurrence,
        soundName: alarmConfig.soundName,
        soundUri: alarmConfig.soundUri,
        vibrate: alarmConfig.vibrate ?? true,
        gradualVolume: alarmConfig.gradualVolume ?? (alertMode === 'alarm'),
        enabled: true,
      });
    }

    hapticSuccess();
    savingRef.current = false;
    onClose();
  };

  return (
    <Modal visible={!!task} transparent animationType="fade" onRequestClose={dismissWithAnim}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={dismissWithAnim} />
        <Animated.View
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, transform: [{ translateY: slideY }] },
          ]}
        >
          <View {...panResponder.panHandlers} style={styles.dragZone}>
            <View style={styles.handleBar} />
            <Text style={[styles.heading, { color: colors.text }]}>Edit Task</Text>
          </View>
          <ScrollView
            scrollEnabled={!isClockDragging}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >

            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Task title"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                { backgroundColor: colors.surfaceSecondary, color: colors.text },
              ]}
            />

            <Text style={[styles.label, { color: colors.textSecondary }]}>Color</Text>
            <View style={styles.colorRow}>
              {TASK_COLORS.map((c) => {
                const selected = color === c.hex;
                return (
                  <Pressable
                    key={c.key}
                    onPress={() => {
                      hapticSelection();
                      setColor(c.hex);
                    }}
                    style={[
                      styles.colorSwatch,
                      {
                        backgroundColor: c.hex,
                        borderColor: selected ? colors.text : 'transparent',
                        transform: [{ scale: selected ? 1.12 : 1 }],
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`${c.label} color`}
                  >
                    {selected && <View style={styles.colorSwatchInner} />}
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.label, { color: colors.textSecondary }]}>Priority</Text>
            <View style={styles.rowWrap}>
              {(['low', 'medium', 'high'] as Priority[]).map((p) => (
                <Pressable
                  key={p}
                  onPress={() => setPriority(p)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor:
                        priority === p ? colors.accent : colors.surfaceSecondary,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: priority === p ? colors.accentText : colors.text,
                      fontWeight: '600',
                      fontSize: 12,
                    }}
                  >
                    {p.toUpperCase()}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.label, { color: colors.textSecondary }]}>Due Date</Text>
            <View style={styles.rowWrap}>
              {[
                { label: 'None', days: undefined },
                { label: 'Today', days: 0 },
                { label: 'Tomorrow', days: 1 },
                { label: '+7d', days: 7 },
              ].map((opt) => (
                <Pressable
                  key={opt.label}
                  onPress={() => setPresetDue(opt.days)}
                  style={[styles.pill, { backgroundColor: colors.surfaceSecondary }]}
                >
                  <Text style={{ color: colors.text, fontSize: 12, fontWeight: '600' }}>
                    {opt.label}
                  </Text>
                </Pressable>
              ))}
              {dueDate && (
                <Text style={{ color: colors.textSecondary, fontSize: 12, alignSelf: 'center' }}>
                  {new Date(dueDate).toLocaleDateString()}
                </Text>
              )}
            </View>

            <Text style={[styles.label, { color: colors.textSecondary }]}>
              Alarm
            </Text>
            <View style={styles.rowWrap}>
              {(['none', 'alarm'] as const).map((am) => (
                <Pressable
                  key={am}
                  onPress={() => setAlertMode(am)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor:
                        alertMode === am ? colors.accent : colors.surfaceSecondary,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: alertMode === am ? colors.accentText : colors.text,
                      fontSize: 12,
                      fontWeight: '600',
                    }}
                  >
                    {am === 'none' ? 'No Alert' : 'Alarm'}
                  </Text>
                </Pressable>
              ))}
            </View>

            {alertMode !== 'none' && (
              <AlarmConfigPanel
                value={alarmConfig}
                onChange={setAlarmConfig}
                baseDateMs={dueDate}
                taskTitle={title}
                onDragStateChange={setIsClockDragging}
              />
            )}

            <Text style={[styles.label, { color: colors.textSecondary }]}>
              Effort
            </Text>
            <View style={styles.effortGrid}>
              {(
                [
                  { key: 'quick' as EffortLevel, title: 'Quick', hint: 'Light focus' },
                  { key: 'medium' as EffortLevel, title: 'Medium', hint: 'Steady work' },
                  { key: 'deep' as EffortLevel, title: 'Deep', hint: 'Full focus' },
                ] as const
              ).map((ef) => {
                const active = effort === ef.key;
                return (
                  <Pressable
                    key={ef.key}
                    onPress={() => {
                      hapticSelection();
                      setEffort(active ? undefined : ef.key);
                    }}
                    style={({ pressed }) => [
                      styles.effortCard,
                      {
                        backgroundColor: active
                          ? colors.accent
                          : colors.surfaceSecondary,
                        borderColor: active ? colors.accent : colors.border,
                        opacity: pressed ? 0.86 : 1,
                        transform: [{ scale: pressed ? 0.97 : 1 }],
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.effortTitle,
                        { color: active ? colors.accentText : colors.text },
                      ]}
                    >
                      {ef.title}
                    </Text>
                    <Text
                      style={[
                        styles.effortHint,
                        {
                          color: active ? colors.accentText : colors.textMuted,
                          opacity: active ? 0.8 : 1,
                        },
                      ]}
                    >
                      {ef.hint}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.label, { color: colors.textSecondary }]}>
              Duration
            </Text>
            <View style={styles.durationGrid}>
              {[5, 15, 30, 45, 60].map((m) => {
                const active = estimatedMinutes === String(m);
                return (
                  <Pressable
                    key={m}
                    onPress={() => {
                      hapticSelection();
                      setEstimatedMinutes(active ? '' : String(m));
                    }}
                    style={({ pressed }) => [
                      styles.durationCard,
                      {
                        backgroundColor: active
                          ? colors.accent
                          : colors.surfaceSecondary,
                        borderColor: active ? colors.accent : colors.border,
                        opacity: pressed ? 0.86 : 1,
                        transform: [{ scale: pressed ? 0.96 : 1 }],
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.durationValue,
                        { color: active ? colors.accentText : colors.text },
                      ]}
                    >
                      {m}
                    </Text>
                    <Text
                      style={[
                        styles.durationUnit,
                        {
                          color: active ? colors.accentText : colors.textMuted,
                          opacity: active ? 0.85 : 1,
                        },
                      ]}
                    >
                      min
                    </Text>
                  </Pressable>
                );
              })}
              <View
                style={[
                  styles.customDurationCard,
                  {
                    backgroundColor: colors.surfaceSecondary,
                    borderColor: colors.border,
                  },
                ]}
              >
                <TextInput
                  value={estimatedMinutes}
                  onChangeText={setEstimatedMinutes}
                  placeholder="Custom"
                  keyboardType="number-pad"
                  maxLength={3}
                  placeholderTextColor={colors.textMuted}
                  style={[styles.customDurationInput, { color: colors.text }]}
                />
                <Text style={[styles.durationUnit, { color: colors.textMuted }]}>
                  min
                </Text>
              </View>
            </View>

            <Text style={[styles.label, { color: colors.textSecondary }]}>List</Text>
            <View style={styles.rowWrap}>
              {lists.map((l) => (
                <Pressable
                  key={l.id}
                  onPress={() => setListId(l.id)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor:
                        listId === l.id ? colors.accent : colors.surfaceSecondary,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: listId === l.id ? colors.accentText : colors.text,
                      fontSize: 12,
                      fontWeight: '600',
                    }}
                  >
                    {l.name}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.label, { color: colors.textSecondary }]}>
              Category & Tags
            </Text>
            <View style={styles.rowWrap}>
              <TextInput
                value={category}
                onChangeText={setCategory}
                placeholder="@category"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.halfInput,
                  { backgroundColor: colors.surfaceSecondary, color: colors.text },
                ]}
              />
              <TextInput
                value={tagsText}
                onChangeText={setTagsText}
                placeholder="tag1, tag2"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.halfInput,
                  { backgroundColor: colors.surfaceSecondary, color: colors.text },
                ]}
              />
            </View>

            <Text style={[styles.label, { color: colors.textSecondary }]}>Subtasks</Text>
            {subtasks.map((st) => (
              <View key={st.id} style={styles.subtaskRow}>
                <Pressable
                  onPress={() =>
                    setSubtasks((prev) =>
                      prev.map((s) =>
                        s.id === st.id ? { ...s, completed: !s.completed } : s
                      )
                    )
                  }
                >
                  <Text style={{ color: colors.text }}>
                    {st.completed ? '☑' : '☐'} {st.title}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() =>
                    setSubtasks((prev) => prev.filter((s) => s.id !== st.id))
                  }
                >
                  <Text style={{ color: colors.danger, fontSize: 12 }}>Remove</Text>
                </Pressable>
              </View>
            ))}
            <View style={styles.rowWrap}>
              <TextInput
                value={newSubtask}
                onChangeText={setNewSubtask}
                onSubmitEditing={handleAddSubtask}
                placeholder="Add subtask..."
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  { flex: 1, backgroundColor: colors.surfaceSecondary, color: colors.text },
                ]}
              />
              <Pressable
                onPress={handleAddSubtask}
                style={[styles.pill, { backgroundColor: colors.accent }]}
              >
                <Text style={{ color: colors.accentText, fontWeight: '700' }}>+</Text>
              </Pressable>
            </View>

          </ScrollView>

          {/* Persistent Floating Save Footer */}
          <View
            style={[
              styles.floatingFooter,
              {
                backgroundColor: colors.surface,
                borderTopColor: colors.border,
              },
            ]}
          >
            <Pressable
              onPress={dismissWithAnim}
              style={[
                styles.cancelBtn,
                { backgroundColor: colors.surfaceSecondary },
              ]}
            >
              <Text style={{ color: colors.textSecondary, fontWeight: '600', fontSize: 15 }}>
                Cancel
              </Text>
            </Pressable>
            <Pressable
              onPress={handleSave}
              style={({ pressed }) => [
                styles.saveBtn,
                {
                  backgroundColor: colors.accent,
                  opacity: pressed ? 0.9 : 1,
                  transform: [{ scale: pressed ? 0.98 : 1 }],
                },
              ]}
            >
              <Text style={{ color: colors.accentText, fontWeight: '700', fontSize: 15 }}>
                Save Changes
              </Text>
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 10,
  },
  dragZone: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 12,
  },
  handleBar: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#9CA3AF',
    alignSelf: 'center',
    marginBottom: 12,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 24,
    gap: 4,
  },
  heading: {
    fontSize: 20,
    fontWeight: '700',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 16,
    marginBottom: 8,
  },
  input: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  smallInput: {
    width: 78,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
  },
  halfInput: {
    flex: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    alignItems: 'center',
  },
  colorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  colorSwatch: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorSwatchInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
  },
  subtaskRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  effortGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  effortCard: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  effortTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  effortHint: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
  },
  durationGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  durationCard: {
    width: '31%',
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 4,
  },
  durationValue: {
    fontSize: 15,
    fontWeight: '700',
  },
  durationUnit: {
    fontSize: 11,
    fontWeight: '600',
  },
  customDurationCard: {
    width: '31%',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  customDurationInput: {
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
    minWidth: 42,
    paddingVertical: 2,
  },
  floatingFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 18,
    borderTopWidth: 1,
  },
  cancelBtn: {
    height: 50,
    paddingHorizontal: 20,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtn: {
    flex: 1,
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
