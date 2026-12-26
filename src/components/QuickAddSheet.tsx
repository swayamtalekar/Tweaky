import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  KeyboardAvoidingView,
  LayoutAnimation,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useApp } from '../context/AppContext';
import { TASK_COLORS } from '../theme/theme';
import { EffortLevel, Priority, RecurrenceRule } from '../types/models';
import { hapticSelection, hapticSuccess } from '../utils/haptics';
import { parseSmartTaskInput } from '../utils/smartParser';
import {
  AlarmConfigPanel,
  AlarmConfigValue,
  toTriggerTimestamp,
} from './AlarmConfigPanel';

const SCREEN_HEIGHT = Dimensions.get('window').height;

interface QuickAddSheetProps {
  visible: boolean;
  defaultListId?: string;
  onClose: () => void;
}

const DEFAULT_ALARM: AlarmConfigValue = {
  hour12: 9,
  minute: 0,
  ampm: 'AM',
  soundName: 'System Default',
  vibrate: true,
  gradualVolume: true,
};

const DUE_PRESETS: { label: string; days: number | undefined }[] = [
  { label: 'No Date', days: undefined },
  { label: 'Today', days: 0 },
  { label: 'Tomorrow', days: 1 },
  { label: '+3 Days', days: 3 },
  { label: 'Next Week', days: 7 },
];

const DURATION_PRESETS = [5, 15, 30, 45, 60];

export function QuickAddSheet({
  visible,
  defaultListId = 'inbox',
  onClose,
}: QuickAddSheetProps) {
  const { colors, lists, addTask, addReminder } = useApp();

  const [title, setTitle] = useState('');
  const [color, setColor] = useState<string>(TASK_COLORS[0].hex);
  const [priority, setPriority] = useState<Priority>('medium');
  const [dueDate, setDueDate] = useState<number | undefined>(undefined);
  const [activeDueLabel, setActiveDueLabel] = useState<string>('No Date');
  const [alertMode, setAlertMode] = useState<'none' | 'alarm'>('none');
  const [alarmConfig, setAlarmConfig] = useState<AlarmConfigValue>(DEFAULT_ALARM);
  const [recurrence, setRecurrence] = useState<RecurrenceRule>('none');
  const [customInterval, setCustomInterval] = useState('2');
  const [effort, setEffort] = useState<EffortLevel | undefined>(undefined);
  const [estimatedMinutes, setEstimatedMinutes] = useState('');
  const [listId, setListId] = useState(defaultListId);
  const [category, setCategory] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [pinned, setPinned] = useState(false);
  const [dismissedSmart, setDismissedSmart] = useState<Record<string, boolean>>({});
  const [isClockDragging, setIsClockDragging] = useState(false);

  const slideY = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const savingRef = useRef(false);

  useEffect(() => {
    if (visible) {
      savingRef.current = false;
      setListId(lists.some((l) => l.id === defaultListId) ? defaultListId : 'inbox');
      slideY.setValue(SCREEN_HEIGHT);
      Animated.spring(slideY, {
        toValue: 0,
        useNativeDriver: true,
        damping: 26,
        stiffness: 280,
        mass: 0.9,
      }).start();
    }
  }, [visible, defaultListId, lists, slideY]);

  const resetForm = () => {
    setTitle('');
    setColor(TASK_COLORS[0].hex);
    setPriority('medium');
    setDueDate(undefined);
    setActiveDueLabel('No Date');
    setAlertMode('none');
    setAlarmConfig(DEFAULT_ALARM);
    setRecurrence('none');
    setCustomInterval('2');
    setEffort(undefined);
    setEstimatedMinutes('');
    setListId(defaultListId);
    setCategory('');
    setTagsText('');
    setPinned(false);
    setDismissedSmart({});
    setIsClockDragging(false);
  };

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

  const parsed = useMemo(() => parseSmartTaskInput(title), [title]);

  const hasSmartSuggestions = Boolean(
    (parsed.dueDate && !dismissedSmart.dueDate) ||
      (parsed.priority && !dismissedSmart.priority) ||
      (parsed.category && !dismissedSmart.category) ||
      (parsed.tags.length > 0 && !dismissedSmart.tags) ||
      (parsed.estimatedMinutes && !dismissedSmart.duration)
  );

  const selectDuePreset = (label: string, days: number | undefined) => {
    setActiveDueLabel(label);
    if (days === undefined) {
      setDueDate(undefined);
      return;
    }
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(9, 0, 0, 0);
    setDueDate(d.getTime());
  };

  const handleToggleAlert = (mode: 'none' | 'alarm') => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setAlertMode(mode);
  };

  const handleSelectRecurrence = (rule: RecurrenceRule) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setRecurrence(rule);
  };

  const handleSave = async () => {
    if (savingRef.current) return;
    const cleanTitle = parsed.cleanTitle || title.trim();
    if (!cleanTitle) return;
    savingRef.current = true;

    const finalDue = dueDate ?? (dismissedSmart.dueDate ? undefined : parsed.dueDate);
    const finalPriority =
      !dismissedSmart.priority && parsed.priority ? parsed.priority : priority;
    const finalCategory =
      category.trim().replace(/^@/, '').toLowerCase() ||
      (dismissedSmart.category ? undefined : parsed.category);

    const manualTags = tagsText
      .split(',')
      .map((s) => s.trim().replace(/^#/, '').toLowerCase())
      .filter(Boolean);
    const smartTags = dismissedSmart.tags ? [] : parsed.tags;
    const finalTags = Array.from(new Set([...manualTags, ...smartTags]));

    const finalRecurrence =
      recurrence !== 'none'
        ? recurrence
        : dismissedSmart.recurrence
        ? 'none'
        : parsed.recurrence ?? 'none';

    const parsedInterval = parseInt(customInterval, 10);
    const finalCustomInterval =
      finalRecurrence === 'custom'
        ? !isNaN(parsedInterval) && parsedInterval > 0
          ? parsedInterval
          : parsed.customIntervalDays ?? 2
        : undefined;

    const manualMins = parseInt(estimatedMinutes, 10);
    const finalMinutes =
      !isNaN(manualMins) && manualMins > 0
        ? manualMins
        : dismissedSmart.duration
        ? undefined
        : parsed.estimatedMinutes;

    const finalEffort =
      effort ?? (dismissedSmart.duration ? undefined : parsed.effort);

    const created = addTask({
      title: cleanTitle,
      listId,
      color,
      dueDate: finalDue,
      priority: finalPriority,
      category: finalCategory,
      tags: finalTags,
      recurrence: 'none',
      estimatedMinutes: finalMinutes,
      effort: finalEffort,
      pinned,
    });

    if (alertMode === 'alarm') {
      await addReminder({
        taskId: created.id,
        triggerAt: toTriggerTimestamp(alarmConfig, finalDue),
        type: 'alarm',
        recurrence: 'none',
        soundName: alarmConfig.soundName,
        soundUri: alarmConfig.soundUri,
        vibrate: alarmConfig.vibrate ?? true,
        gradualVolume: alarmConfig.gradualVolume ?? true,
        enabled: true,
      });
    }

    hapticSuccess();
    resetForm();
    dismissWithAnim();
    savingRef.current = false;
  };

  const priorityColor = (p: Priority) =>
    p === 'high' ? colors.danger : p === 'medium' ? colors.warning : colors.textMuted;

  const canSave = title.trim().length > 0;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={dismissWithAnim}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={dismissWithAnim} />
        <Animated.View
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, transform: [{ translateY: slideY }] },
          ]}
        >
          <View {...panResponder.panHandlers} style={styles.dragZone}>
            <View style={styles.handleBar} />
            <View style={styles.headerRow}>
              <Text style={[styles.heading, { color: colors.text }]}>New Task</Text>
              <Text style={[styles.headerHint, { color: colors.textMuted }]}>
                Swipe down to close
              </Text>
            </View>
          </View>

          <ScrollView
            scrollEnabled={!isClockDragging}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollContent}
          >
            {/* Task Title */}
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="What needs to get done?"
              placeholderTextColor={colors.textMuted}
              returnKeyType="done"
              style={[
                styles.titleInput,
                {
                  backgroundColor: colors.surfaceSecondary,
                  color: colors.text,
                  borderColor: colors.border,
                },
              ]}
            />
            <Text style={[styles.smartTip, { color: colors.textMuted }]}>
              Smart input: try "Pay rent tomorrow 9am !high @home #bills 15m"
            </Text>

            {hasSmartSuggestions && (
              <View style={styles.smartChipsRow}>
                {parsed.dueDate && !dismissedSmart.dueDate && (
                  <Pressable
                    onPress={() =>
                      setDismissedSmart((prev) => ({ ...prev, dueDate: true }))
                    }
                    style={[
                      styles.smartChip,
                      { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.smartChipText, { color: colors.text }]}>
                      Due {new Date(parsed.dueDate).toLocaleDateString()} x
                    </Text>
                  </Pressable>
                )}
                {parsed.priority && !dismissedSmart.priority && (
                  <Pressable
                    onPress={() =>
                      setDismissedSmart((prev) => ({ ...prev, priority: true }))
                    }
                    style={[
                      styles.smartChip,
                      { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.smartChipText, { color: colors.text }]}>
                      Priority: {parsed.priority} x
                    </Text>
                  </Pressable>
                )}
                {parsed.category && !dismissedSmart.category && (
                  <Pressable
                    onPress={() =>
                      setDismissedSmart((prev) => ({ ...prev, category: true }))
                    }
                    style={[
                      styles.smartChip,
                      { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.smartChipText, { color: colors.text }]}>
                      @{parsed.category} x
                    </Text>
                  </Pressable>
                )}
                {parsed.tags.length > 0 && !dismissedSmart.tags && (
                  <Pressable
                    onPress={() =>
                      setDismissedSmart((prev) => ({ ...prev, tags: true }))
                    }
                    style={[
                      styles.smartChip,
                      { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.smartChipText, { color: colors.text }]}>
                      {parsed.tags.map((t) => `#${t}`).join(' ')} x
                    </Text>
                  </Pressable>
                )}
                {parsed.estimatedMinutes && !dismissedSmart.duration && (
                  <Pressable
                    onPress={() =>
                      setDismissedSmart((prev) => ({ ...prev, duration: true }))
                    }
                    style={[
                      styles.smartChip,
                      { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.smartChipText, { color: colors.text }]}>
                      {parsed.estimatedMinutes}m x
                    </Text>
                  </Pressable>
                )}
              </View>
            )}

            {/* Color Classification */}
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

            {/* Priority */}
            <Text style={[styles.label, { color: colors.textSecondary }]}>Priority</Text>
            <View style={styles.priorityRow}>
              {(['low', 'medium', 'high'] as Priority[]).map((p) => {
                const active = priority === p;
                return (
                  <Pressable
                    key={p}
                    onPress={() => setPriority(p)}
                    style={[
                      styles.priorityCard,
                      {
                        backgroundColor: active
                          ? colors.accent
                          : colors.surfaceSecondary,
                        borderColor: active ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.priorityDot,
                        {
                          backgroundColor: active
                            ? colors.accentText
                            : priorityColor(p),
                        },
                      ]}
                    />
                    <Text
                      style={{
                        color: active ? colors.accentText : colors.text,
                        fontSize: 13,
                        fontWeight: '700',
                        textTransform: 'capitalize',
                      }}
                    >
                      {p}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Due Date */}
            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: colors.textSecondary, marginTop: 0, marginBottom: 0 }]}>
                Due Date
              </Text>
              {dueDate && (
                <Text style={[styles.labelValue, { color: colors.text }]}>
                  {new Date(dueDate).toLocaleDateString(undefined, {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  })}
                </Text>
              )}
            </View>
            <View style={styles.rowWrap}>
              {DUE_PRESETS.map((opt) => {
                const active = activeDueLabel === opt.label;
                return (
                  <Pressable
                    key={opt.label}
                    onPress={() => selectDuePreset(opt.label, opt.days)}
                    style={[
                      styles.pill,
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
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Alarm (Clock-based) */}
            <Text style={[styles.label, { color: colors.textSecondary }]}>Alarm</Text>
            <View style={styles.rowWrap}>
              {(['none', 'alarm'] as const).map((am) => {
                const active = alertMode === am;
                return (
                  <Pressable
                    key={am}
                    onPress={() => handleToggleAlert(am)}
                    style={[
                      styles.pill,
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
                        fontSize: 13,
                        fontWeight: '600',
                      }}
                    >
                      {am === 'none' ? 'No Alert' : 'Alarm'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {alertMode === 'alarm' && (
              <AlarmConfigPanel
                value={alarmConfig}
                onChange={setAlarmConfig}
                baseDateMs={dueDate}
                taskTitle={title}
                onDragStateChange={setIsClockDragging}
              />
            )}

            {/* Effort & Duration */}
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
                          color: active
                            ? colors.accentText
                            : colors.textMuted,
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

            <View style={styles.labelRow}>
              <Text
                style={[
                  styles.label,
                  { color: colors.textSecondary, marginTop: 0, marginBottom: 0 },
                ]}
              >
                Duration
              </Text>
              {estimatedMinutes ? (
                <Text style={[styles.labelValue, { color: colors.text }]}>
                  {estimatedMinutes} min
                </Text>
              ) : null}
            </View>
            <View style={styles.durationGrid}>
              {DURATION_PRESETS.map((m) => {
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

            {/* List */}
            <Text style={[styles.label, { color: colors.textSecondary }]}>List</Text>
            <View style={styles.rowWrap}>
              {lists.map((l) => {
                const active = listId === l.id;
                return (
                  <Pressable
                    key={l.id}
                    onPress={() => setListId(l.id)}
                    style={[
                      styles.pill,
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
            </View>

            {/* Category & Tags */}
            <Text style={[styles.label, { color: colors.textSecondary }]}>
              Category & Tags
            </Text>
            <View style={styles.twoColRow}>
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

            {/* Pin toggle */}
            <View
              style={[
                styles.pinCard,
                { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
              ]}
            >
              <View>
                <Text style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}>
                  Pin to top
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  Keep this task anchored above others
                </Text>
              </View>
              <Switch
                value={pinned}
                onValueChange={setPinned}
                trackColor={{ false: colors.border, true: colors.accent }}
              />
            </View>
          </ScrollView>

          {/* Sticky Footer */}
          <View style={[styles.footer, { borderTopColor: colors.border }]}>
            <Pressable
              onPress={handleSave}
              disabled={!canSave}
              style={[
                styles.createBtn,
                {
                  backgroundColor: canSave ? colors.accent : colors.border,
                },
              ]}
            >
              <Text
                style={{
                  color: canSave ? colors.accentText : colors.textMuted,
                  fontSize: 16,
                  fontWeight: '700',
                }}
              >
                Create Task
              </Text>
            </Pressable>
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '92%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  heading: {
    fontSize: 22,
    fontWeight: '700',
  },
  headerHint: {
    fontSize: 11,
    fontWeight: '500',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  titleInput: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 16,
    fontWeight: '500',
  },
  smartTip: {
    fontSize: 11,
    marginTop: 6,
  },
  smartChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  smartChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  smartChipText: {
    fontSize: 11,
    fontWeight: '600',
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 18,
    marginBottom: 8,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 18,
    marginBottom: 8,
  },
  labelValue: {
    fontSize: 12,
    fontWeight: '600',
  },
  priorityRow: {
    flexDirection: 'row',
    gap: 10,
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
  priorityCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  priorityDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  rowWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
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
  customIntervalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
  },
  intervalInput: {
    width: 56,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  smallInput: {
    width: 68,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    textAlign: 'center',
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 10,
  },
  halfInput: {
    flex: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
  },
  pinCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 18,
    borderTopWidth: 1,
  },
  createBtn: {
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
