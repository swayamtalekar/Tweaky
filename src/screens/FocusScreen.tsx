import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  AppState,
  Dimensions,
  Easing,
  FlatList,
  Image,
  KeyboardAvoidingView,
  LayoutAnimation,
  Linking,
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

const SCREEN_HEIGHT = Dimensions.get('window').height;
import { ExerciseModal, ExerciseModalTab } from '../components/ExerciseModal';
import { ExerciseViewModal } from '../components/ExerciseViewModal';
import { useApp } from '../context/AppContext';
import { WEEKDAY_ORDER } from '../storage/storage';
import { TASK_COLORS } from '../theme/theme';
import { ExerciseItem, WeekdayKey } from '../types/models';
import { getExerciseVideos } from '../utils/focusMedia';
import {
  ensureIntervalNotificationChannel,
  getIntervalNotificationPermissionStatus,
} from '../utils/intervalReminders';
import {
  hapticLight,
  hapticMedium,
  hapticSelection,
  hapticSuccess,
  hapticWarning,
} from '../utils/haptics';

const PLUS_ICON = require('../../assets/icons/plus.png');

const DAY_LABEL_PRESETS = [
  'Chest Day',
  'Leg Day',
  'Back Day',
  'Arms Day',
  'Shoulders',
  'Cardio',
  'Rest Day',
];

const INTERVAL_PRESETS = [15, 30, 40, 45, 60, 90, 120];
const REMINDER_IDEAS = ['Drink Water', 'Stretch', 'Posture Check', 'Eye Rest'];

function blendHex(baseHex: string, tintHex: string, ratio: number): string {
  const b = baseHex.replace('#', '');
  const t = tintHex.replace('#', '');
  if (b.length !== 6 || t.length !== 6) return baseHex;
  const br = parseInt(b.slice(0, 2), 16);
  const bg = parseInt(b.slice(2, 4), 16);
  const bb = parseInt(b.slice(4, 6), 16);
  const tr = parseInt(t.slice(0, 2), 16);
  const tg = parseInt(t.slice(2, 4), 16);
  const tb = parseInt(t.slice(4, 6), 16);
  const r = Math.round(br * (1 - ratio) + tr * ratio);
  const g = Math.round(bg * (1 - ratio) + tg * ratio);
  const bl = Math.round(bb * (1 - ratio) + tb * ratio);
  return `#${[r, g, bl].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function getTodayWeekdayKey(): WeekdayKey {
  const jsDay = new Date().getDay();
  return WEEKDAY_ORDER.find((w) => w.jsDay === jsDay)?.key ?? 'monday';
}

function getNextOccurrenceDate(jsDay: number): number {
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0, 0);
  const diff = (jsDay - base.getDay() + 7) % 7;
  base.setDate(base.getDate() + diff);
  return base.getTime();
}

function formatDateInput(ts?: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatCountdown(msRemaining: number): string {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function FocusScreen() {
  const {
    colors,
    isDark,
    focusDays,
    intervalReminders,
    updateFocusDay,
    addExercise,
    updateExercise,
    deleteExercise,
    addIntervalReminder,
    toggleIntervalReminder,
    resetIntervalReminder,
    deleteIntervalReminder,
    triggerIntervalAlertNow,
  } = useApp();

  const [section, setSection] = useState<'plan' | 'intervals'>('plan');
  const [selectedDay, setSelectedDay] = useState<WeekdayKey>(getTodayWeekdayKey);

  // Day edit sheet state
  const [dayModalVisible, setDayModalVisible] = useState(false);
  const [dayLabelDraft, setDayLabelDraft] = useState('');
  const [dayDateDraft, setDayDateDraft] = useState('');
  const [dayColorDraft, setDayColorDraft] = useState<string>(TASK_COLORS[0].hex);

  // Exercise view modal (shown on tap — read-only glance mode)
  const [viewingExercise, setViewingExercise] = useState<ExerciseItem | null>(null);

  // Exercise editor modal (shown on + Add Exercise or long-press -> Edit)
  const [exerciseModalVisible, setExerciseModalVisible] = useState(false);
  const [editingExercise, setEditingExercise] = useState<ExerciseItem | null>(null);
  const [exerciseInitialTab, setExerciseInitialTab] =
    useState<ExerciseModalTab>('overview');

  // Exercise long-press sheet
  const [actionExercise, setActionExercise] = useState<ExerciseItem | null>(null);
  const actionSheetY = useRef(new Animated.Value(360)).current;

  // Interval reminder creation sheet
  const [intervalModalVisible, setIntervalModalVisible] = useState(false);
  const [remTitle, setRemTitle] = useState('');
  const [remMinutes, setRemMinutes] = useState('40');
  const intervalSheetY = useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  useEffect(() => {
    if (intervalModalVisible) {
      intervalSheetY.setValue(SCREEN_HEIGHT);
      Animated.spring(intervalSheetY, {
        toValue: 0,
        useNativeDriver: true,
        damping: 26,
        stiffness: 280,
        mass: 0.9,
      }).start();
    }
  }, [intervalModalVisible, intervalSheetY]);

  const closeIntervalSheet = () => {
    Animated.timing(intervalSheetY, {
      toValue: SCREEN_HEIGHT,
      duration: 210,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => setIntervalModalVisible(false));
  };

  const intervalPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_evt, gs) => gs.dy > 4,
      onPanResponderMove: (_evt, gs) => {
        if (gs.dy > 0) intervalSheetY.setValue(gs.dy);
      },
      onPanResponderRelease: (_evt, gs) => {
        if (gs.dy > 85 || gs.vy > 0.75) {
          closeIntervalSheet();
        } else {
          Animated.spring(intervalSheetY, {
            toValue: 0,
            useNativeDriver: true,
            damping: 22,
            stiffness: 260,
          }).start();
        }
      },
    })
  ).current;

  // Live countdown ticker for continuous reminders
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [notifPerm, setNotifPerm] = useState<{
    checked: boolean;
    granted: boolean;
    canAskAgain: boolean;
  }>({ checked: false, granted: true, canAskAgain: true });

  const refreshNotifPerm = async () => {
    const status = await getIntervalNotificationPermissionStatus();
    setNotifPerm({ checked: true, ...status });
  };

  useEffect(() => {
    refreshNotifPerm();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshNotifPerm();
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (section !== 'intervals') return;
    refreshNotifPerm();
    setNowTick(Date.now());
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [section]);

  const handleEnableNotifications = async () => {
    hapticLight();
    if (!notifPerm.canAskAgain) {
      await Linking.openSettings().catch(() => {});
      return;
    }
    const granted = await ensureIntervalNotificationChannel();
    if (granted) {
      hapticSuccess();
      setNotifPerm({ checked: true, granted: true, canAskAgain: true });
      return;
    }
    const next = await getIntervalNotificationPermissionStatus();
    setNotifPerm({ checked: true, ...next });
    if (!next.canAskAgain) {
      await Linking.openSettings().catch(() => {});
    }
  };

  const activeDayMeta = useMemo(
    () => WEEKDAY_ORDER.find((w) => w.key === selectedDay) ?? WEEKDAY_ORDER[0],
    [selectedDay]
  );

  const activeDayPlan = useMemo(
    () =>
      focusDays.find((d) => d.day === selectedDay) ?? {
        day: selectedDay,
        label: '',
        exercises: [],
      },
    [focusDays, selectedDay]
  );

  const isNeutralDayColor =
    !activeDayPlan.color || activeDayPlan.color.toLowerCase() === '#111827';
  const dayAccent = activeDayPlan.color ?? (isDark ? '#60A5FA' : '#111827');
  const heroBg = isNeutralDayColor
    ? colors.surface
    : blendHex(colors.surface, dayAccent, isDark ? 0.2 : 0.1);
  const heroBorder = isNeutralDayColor
    ? colors.border
    : blendHex(colors.surface, dayAccent, isDark ? 0.5 : 0.36);

  const openEditDayModal = () => {
    hapticLight();
    setDayLabelDraft(activeDayPlan.label);
    setDayDateDraft(formatDateInput(activeDayPlan.dueDate));
    setDayColorDraft(activeDayPlan.color ?? TASK_COLORS[0].hex);
    setDayModalVisible(true);
  };

  const handleSaveDay = () => {
    let parsedDue: number | undefined;
    const trimmedDate = dayDateDraft.trim();
    if (trimmedDate.length > 0) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
        Alert.alert('Invalid Date', 'Please use YYYY-MM-DD format (e.g. 2026-12-28).');
        return;
      }
      const [y, m, d] = trimmedDate.split('-').map((n) => parseInt(n, 10));
      const candidate = new Date(y, m - 1, d, 9, 0, 0, 0);
      if (
        isNaN(candidate.getTime()) ||
        candidate.getFullYear() !== y ||
        candidate.getMonth() !== m - 1 ||
        candidate.getDate() !== d
      ) {
        Alert.alert('Invalid Date', 'Please enter a real calendar date.');
        return;
      }
      parsedDue = candidate.getTime();
    }
    hapticSuccess();
    updateFocusDay(selectedDay, {
      label: dayLabelDraft.trim(),
      dueDate: parsedDue,
      color: dayColorDraft,
    });
    setDayModalVisible(false);
  };

  const openExerciseEditor = (
    ex: ExerciseItem | null,
    tab: ExerciseModalTab = 'overview'
  ) => {
    setEditingExercise(ex);
    setExerciseInitialTab(tab);
    setExerciseModalVisible(true);
  };

  const handleSaveExercise = (data: Omit<ExerciseItem, 'id' | 'createdAt'>) => {
    if (editingExercise) {
      updateExercise(selectedDay, editingExercise.id, data);
    } else {
      addExercise(selectedDay, data);
    }
  };

  const openActionSheet = (ex: ExerciseItem) => {
    hapticMedium();
    setActionExercise(ex);
    actionSheetY.setValue(360);
    Animated.spring(actionSheetY, {
      toValue: 0,
      useNativeDriver: true,
      damping: 26,
      stiffness: 280,
      mass: 0.9,
    }).start();
  };

  const closeActionSheet = (after?: () => void) => {
    Animated.timing(actionSheetY, {
      toValue: 400,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      setActionExercise(null);
      after?.();
    });
  };

  const actionPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_evt, gs) => gs.dy > 4,
      onPanResponderMove: (_evt, gs) => {
        if (gs.dy > 0) actionSheetY.setValue(gs.dy);
      },
      onPanResponderRelease: (_evt, gs) => {
        if (gs.dy > 70 || gs.vy > 0.7) {
          closeActionSheet();
        } else {
          Animated.spring(actionSheetY, {
            toValue: 0,
            useNativeDriver: true,
            damping: 22,
            stiffness: 260,
          }).start();
        }
      },
    })
  ).current;

  const handleAddInterval = async () => {
    const mins = parseInt(remMinutes, 10);
    if (!remTitle.trim() || isNaN(mins) || mins < 1) return;
    const safeMins = Math.min(1440, mins);
    hapticSuccess();
    await addIntervalReminder(remTitle, safeMins);
    setRemTitle('');
    setRemMinutes('40');
    closeIntervalSheet();
  };

  const formatIntervalLabel = (minsRaw: string): string => {
    const m = parseInt(minsRaw, 10);
    if (isNaN(m) || m < 1) return '0 min';
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return rem === 0 ? `${h} hr` : `${h} hr ${rem} min`;
  };

  const getNextAlertClock = (minsRaw: string): string => {
    const m = parseInt(minsRaw, 10);
    if (isNaN(m) || m < 1) return 'Enter interval';
    const next = new Date(Date.now() + m * 60000);
    return `First alert at ${next.toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    })}`;
  };

  const switchSection = (next: 'plan' | 'intervals') => {
    if (next === section) return;
    hapticSelection();
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setSection(next);
  };

  const activeIntervalCount = intervalReminders.filter((r) => r.enabled).length;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={styles.topBar}>
        <View>
          <Text style={[styles.heading, { color: colors.text }]}>Focus</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {section === 'plan'
              ? `${activeDayMeta.full}${activeDayPlan.label ? ` · ${activeDayPlan.label}` : ''}`
              : `${activeIntervalCount} active continuous reminder${
                  activeIntervalCount === 1 ? '' : 's'
                }`}
          </Text>
        </View>
      </View>

      {/* Section Switcher: Weekly Plan | Intervals */}
      <View style={styles.segmentWrap}>
        <View
          style={[
            styles.segmentBar,
            { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
          ]}
        >
          {(
            [
              { key: 'plan' as const, label: 'Weekly Plan' },
              { key: 'intervals' as const, label: 'Intervals' },
            ] as const
          ).map((item) => {
            const active = section === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => switchSection(item.key)}
                style={[
                  styles.segmentBtn,
                  active && { backgroundColor: colors.accent },
                ]}
              >
                <Text
                  style={{
                    color: active ? colors.accentText : colors.textSecondary,
                    fontSize: 13,
                    fontWeight: '700',
                  }}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {section === 'plan' ? (
        <View style={styles.flex}>
          {/* 7-Day Horizontal Strip (Mon -> Sun) */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.daysScroll}
            contentContainerStyle={styles.daysContent}
          >
            {WEEKDAY_ORDER.map((w) => {
              const plan = focusDays.find((d) => d.day === w.key);
              const active = selectedDay === w.key;
              const isToday = w.jsDay === new Date().getDay();
              const count = plan?.exercises.length ?? 0;
              const hasCustomColor = Boolean(
                plan?.color && plan.color.toLowerCase() !== '#111827'
              );
              const chipAccent =
                hasCustomColor && plan?.color ? plan.color : colors.accent;

              const chipBg = active
                ? chipAccent
                : hasCustomColor
                ? blendHex(colors.surface, chipAccent, isDark ? 0.2 : 0.1)
                : colors.surface;
              const chipBorder = active
                ? chipAccent
                : hasCustomColor
                ? blendHex(colors.surface, chipAccent, isDark ? 0.5 : 0.35)
                : isToday
                ? colors.accent
                : colors.border;

              const countBg = active
                ? isDark && !hasCustomColor
                  ? 'rgba(17, 24, 39, 0.14)'
                  : 'rgba(255, 255, 255, 0.22)'
                : count > 0
                ? blendHex(colors.surface, chipAccent, isDark ? 0.35 : 0.15)
                : colors.surfaceSecondary;

              const textColor = active
                ? hasCustomColor
                  ? '#FFFFFF'
                  : colors.accentText
                : colors.text;

              const countTextColor = active
                ? hasCustomColor
                  ? '#FFFFFF'
                  : colors.accentText
                : count > 0
                ? chipAccent
                : colors.textMuted;

              return (
                <Pressable
                  key={w.key}
                  onPress={() => {
                    hapticSelection();
                    setSelectedDay(w.key);
                  }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`${w.full}, ${count} exercise${count === 1 ? '' : 's'}`}
                  style={({ pressed }) => [
                    styles.dayChip,
                    {
                      backgroundColor: chipBg,
                      borderColor: chipBorder,
                      borderWidth: active || isToday || hasCustomColor ? 1.5 : 1,
                      transform: [{ scale: pressed ? 0.95 : 1 }],
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.dayTopBar,
                      {
                        backgroundColor: active
                          ? hasCustomColor
                            ? '#FFFFFF'
                            : colors.accentText
                          : hasCustomColor || plan?.label
                          ? chipAccent
                          : 'transparent',
                        opacity: active ? 0.75 : 1,
                      },
                    ]}
                  />
                  <Text style={[styles.dayShort, { color: textColor }]}>
                    {w.short.toUpperCase()}
                  </Text>
                  <View style={[styles.dayCountBadge, { backgroundColor: countBg }]}>
                    <Text style={[styles.dayCount, { color: countTextColor }]}>
                      {count}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Active Day Hero Card */}
          <View
            style={[
              styles.heroCard,
              {
                backgroundColor: heroBg,
                borderColor: heroBorder,
                borderWidth: isNeutralDayColor ? 1 : 1.5,
              },
            ]}
          >
            <View style={[styles.colorRail, { backgroundColor: dayAccent }]} />
            <View style={styles.heroBody}>
              <View style={styles.heroTopRow}>
                <View style={styles.heroTitleCol}>
                  <Text style={[styles.heroWeekday, { color: colors.textMuted }]}>
                    {activeDayMeta.full.toUpperCase()}
                  </Text>
                  <Text style={[styles.heroLabel, { color: colors.text }]}>
                    {activeDayPlan.label || 'Set a day focus'}
                  </Text>
                </View>
                <Pressable
                  onPress={openEditDayModal}
                  style={[
                    styles.editDayBtn,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}>
                    Edit Day
                  </Text>
                </Pressable>
              </View>

              <View style={styles.heroMetaRow}>
                <View
                  style={[
                    styles.heroPill,
                    { backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  <Text
                    style={{
                      color: colors.textSecondary,
                      fontSize: 11,
                      fontWeight: '600',
                    }}
                  >
                    {activeDayPlan.dueDate
                      ? `Due ${new Date(activeDayPlan.dueDate).toLocaleDateString(
                          undefined,
                          { month: 'short', day: 'numeric', year: 'numeric' }
                        )}`
                      : 'No due date set'}
                  </Text>
                </View>
                <View
                  style={[
                    styles.heroPill,
                    { backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  <Text
                    style={{
                      color: colors.textSecondary,
                      fontSize: 11,
                      fontWeight: '600',
                    }}
                  >
                    {activeDayPlan.exercises.length} exercise
                    {activeDayPlan.exercises.length === 1 ? '' : 's'}
                  </Text>
                </View>
              </View>
            </View>
          </View>

          {/* Exercises List */}
          <FlatList
            data={activeDayPlan.exercises}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  hapticLight();
                  setViewingExercise(item);
                }}
                onLongPress={() => openActionSheet(item)}
                delayLongPress={280}
                style={({ pressed }) => [
                  styles.exerciseCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    opacity: pressed ? 0.94 : 1,
                    transform: [{ scale: pressed ? 0.985 : 1 }],
                  },
                ]}
              >
                <View style={styles.exerciseBody}>
                  <View style={styles.exerciseHeader}>
                    <Text
                      style={[styles.exerciseName, { color: colors.text }]}
                      numberOfLines={1}
                    >
                      {item.name}
                    </Text>
                    <View
                      style={[
                        styles.typeBadge,
                        { backgroundColor: colors.surfaceSecondary },
                      ]}
                    >
                      <Text
                        style={{
                          color: colors.textSecondary,
                          fontSize: 10,
                          fontWeight: '700',
                        }}
                      >
                        {item.type.toUpperCase()}
                      </Text>
                    </View>
                  </View>

                  {item.setsReps ? (
                    <Text
                      style={{
                        color: colors.textSecondary,
                        fontSize: 13,
                        marginTop: 4,
                      }}
                      numberOfLines={1}
                    >
                      {item.setsReps}
                    </Text>
                  ) : null}

                  <View style={styles.exerciseMetaRow}>
                    <Pressable
                      onPress={() => {
                        hapticSelection();
                        if (item.imageUris.length > 0) {
                          setViewingExercise(item);
                        } else {
                          openExerciseEditor(item, 'photos');
                        }
                      }}
                      style={[
                        styles.mediaChip,
                        {
                          backgroundColor:
                            item.imageUris.length > 0
                              ? colors.accent
                              : colors.surfaceSecondary,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color:
                            item.imageUris.length > 0
                              ? colors.accentText
                              : colors.textSecondary,
                          fontSize: 11,
                          fontWeight: '600',
                        }}
                      >
                        Photos ({item.imageUris.length})
                      </Text>
                    </Pressable>
                    {(() => {
                      const vidCount = getExerciseVideos(item).length;
                      return (
                        <Pressable
                          onPress={() => {
                            hapticSelection();
                            if (vidCount > 0) {
                              setViewingExercise(item);
                            } else {
                              openExerciseEditor(item, 'video');
                            }
                          }}
                          style={[
                            styles.mediaChip,
                            {
                              backgroundColor:
                                vidCount > 0
                                  ? colors.accent
                                  : colors.surfaceSecondary,
                            },
                          ]}
                        >
                          <Text
                            style={{
                              color:
                                vidCount > 0
                                  ? colors.accentText
                                  : colors.textSecondary,
                              fontSize: 11,
                              fontWeight: '600',
                            }}
                          >
                            {vidCount > 0 ? `Videos (${vidCount})` : 'Add Video'}
                          </Text>
                        </Pressable>
                      );
                    })()}
                  </View>
                </View>

                {item.imageUris.length > 0 && (
                  <Pressable
                    onPress={() => {
                      hapticLight();
                      setViewingExercise(item);
                    }}
                    style={styles.thumbWrap}
                  >
                    <Image
                      source={{ uri: item.imageUris[0] }}
                      style={styles.thumbImage}
                      resizeMode="cover"
                    />
                  </Pressable>
                )}
              </Pressable>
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
                  No exercises for {activeDayMeta.full}
                </Text>
                <Text
                  style={[styles.emptySubtitle, { color: colors.textSecondary }]}
                >
                  Tap Add Exercise below to build your list with reference photos
                  and local demonstration videos.
                </Text>
              </View>
            }
          />

          {/* Floating Add Exercise Button */}
          <Pressable
            onPress={() => {
              hapticMedium();
              openExerciseEditor(null, 'overview');
            }}
            accessibilityRole="button"
            accessibilityLabel="Add exercise"
            style={({ pressed }) => [
              styles.fab,
              {
                backgroundColor: colors.accent,
                opacity: pressed ? 0.9 : 1,
                transform: [{ scale: pressed ? 0.97 : 1 }],
              },
            ]}
          >
            <Image
              source={PLUS_ICON}
              style={[styles.fabIcon, { tintColor: colors.accentText }]}
            />
            <Text style={[styles.fabLabel, { color: colors.accentText }]}>
              Add Exercise
            </Text>
          </Pressable>
        </View>
      ) : (
        /* Continuous Interval Reminders */
        <View style={styles.flex}>
          <FlatList
            data={intervalReminders}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            ListHeaderComponent={
              notifPerm.checked && !notifPerm.granted ? (
                <View
                  style={[
                    styles.permBanner,
                    {
                      backgroundColor: blendHex(
                        colors.surface,
                        '#D97706',
                        isDark ? 0.24 : 0.12
                      ),
                      borderColor: blendHex(
                        colors.surface,
                        '#D97706',
                        isDark ? 0.55 : 0.4
                      ),
                    },
                  ]}
                >
                  <View style={styles.permCopy}>
                    <Text style={[styles.permTitle, { color: colors.text }]}>
                      Phone notifications are off
                    </Text>
                    <Text
                      style={[
                        styles.permSubtitle,
                        { color: colors.textSecondary },
                      ]}
                    >
                      Enable notifications so reminders pop up on your phone.
                    </Text>
                  </View>
                  <Pressable
                    onPress={handleEnableNotifications}
                    style={({ pressed }) => [
                      styles.permBtn,
                      {
                        backgroundColor: colors.accent,
                        opacity: pressed ? 0.85 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: colors.accentText,
                        fontSize: 12,
                        fontWeight: '700',
                      }}
                    >
                      {notifPerm.canAskAgain
                        ? 'Enable Notifications'
                        : 'Open Settings'}
                    </Text>
                  </Pressable>
                </View>
              ) : undefined
            }
            renderItem={({ item }) => {
              const totalMs = Math.max(60000, item.intervalMinutes * 60000);
              const remainingMs = Math.max(0, item.nextTriggerAt - nowTick);
              const progressPct = Math.min(
                100,
                Math.max(0, ((totalMs - remainingMs) / totalMs) * 100)
              );

              return (
                <View
                  style={[
                    styles.intervalCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.intervalTop}>
                    <View style={styles.flex}>
                      <Text
                        style={[styles.intervalTitle, { color: colors.text }]}
                        numberOfLines={1}
                      >
                        {item.title}
                      </Text>
                      <Text
                        style={[
                          styles.intervalSub,
                          { color: colors.textSecondary },
                        ]}
                      >
                        Every {item.intervalMinutes} min
                        {item.completedCount > 0
                          ? ` · Done ${item.completedCount}x`
                          : ''}
                      </Text>
                    </View>
                    <Switch
                      value={item.enabled}
                      onValueChange={() => {
                        hapticSelection();
                        toggleIntervalReminder(item.id);
                      }}
                      trackColor={{ false: colors.border, true: colors.accent }}
                    />
                  </View>

                  {item.enabled && (
                    <View style={styles.countdownBlock}>
                      <View style={styles.countdownHeaderRow}>
                        <Text
                          style={[styles.countdownText, { color: colors.text }]}
                        >
                          {formatCountdown(remainingMs)}
                        </Text>
                        <Text
                          style={[
                            styles.nextAtText,
                            { color: colors.textMuted },
                          ]}
                        >
                          Next at{' '}
                          {new Date(item.nextTriggerAt).toLocaleTimeString(
                            undefined,
                            { hour: 'numeric', minute: '2-digit' }
                          )}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.progressTrack,
                          { backgroundColor: colors.surfaceSecondary },
                        ]}
                      >
                        <View
                          style={[
                            styles.progressFill,
                            {
                              width: `${Math.round(progressPct)}%`,
                              backgroundColor: colors.accent,
                            },
                          ]}
                        />
                      </View>
                    </View>
                  )}

                  <View style={styles.intervalActions}>
                    <Pressable
                      onPress={() => {
                        hapticSuccess();
                        resetIntervalReminder(item.id);
                      }}
                      disabled={!item.enabled}
                      style={[
                        styles.intervalBtn,
                        {
                          backgroundColor: item.enabled
                            ? colors.accent
                            : colors.surfaceSecondary,
                          opacity: item.enabled ? 1 : 0.55,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: item.enabled
                            ? colors.accentText
                            : colors.textMuted,
                          fontSize: 12,
                          fontWeight: '700',
                        }}
                      >
                        {item.enabled ? 'Done · Reset' : 'Paused'}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => triggerIntervalAlertNow(item.id)}
                      style={[
                        styles.intervalBtn,
                        { backgroundColor: colors.surfaceSecondary },
                      ]}
                    >
                      <Text
                        style={{
                          color: colors.text,
                          fontSize: 12,
                          fontWeight: '600',
                        }}
                      >
                        Test
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        hapticWarning();
                        deleteIntervalReminder(item.id);
                      }}
                      style={[
                        styles.intervalBtn,
                        { backgroundColor: colors.surfaceSecondary },
                      ]}
                    >
                      <Text
                        style={{
                          color: colors.danger,
                          fontSize: 12,
                          fontWeight: '600',
                        }}
                      >
                        Delete
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            }}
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
                  No continuous reminders
                </Text>
                <Text
                  style={[styles.emptySubtitle, { color: colors.textSecondary }]}
                >
                  Create repeating reminders like drinking water every 40 minutes
                  or stretching every hour.
                </Text>
              </View>
            }
          />

          <Pressable
            onPress={() => {
              hapticMedium();
              setIntervalModalVisible(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Add continuous reminder"
            style={({ pressed }) => [
              styles.fab,
              {
                backgroundColor: colors.accent,
                opacity: pressed ? 0.9 : 1,
                transform: [{ scale: pressed ? 0.97 : 1 }],
              },
            ]}
          >
            <Image
              source={PLUS_ICON}
              style={[styles.fabIcon, { tintColor: colors.accentText }]}
            />
            <Text style={[styles.fabLabel, { color: colors.accentText }]}>
              Add Reminder
            </Text>
          </Pressable>
        </View>
      )}

      {/* Edit Day Modal */}
      <Modal
        visible={dayModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setDayModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setDayModalVisible(false)}
          />
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              Customize {activeDayMeta.full}
            </Text>

            <Text style={[styles.modalLabel, { color: colors.textSecondary }]}>
              Day Label
            </Text>
            <TextInput
              value={dayLabelDraft}
              onChangeText={setDayLabelDraft}
              placeholder="e.g. Chest Day, Leg Day..."
              placeholderTextColor={colors.textMuted}
              style={[
                styles.modalInput,
                {
                  backgroundColor: colors.surfaceSecondary,
                  color: colors.text,
                },
              ]}
            />
            <View style={styles.presetsWrap}>
              {DAY_LABEL_PRESETS.map((preset) => (
                <Pressable
                  key={preset}
                  onPress={() => {
                    hapticSelection();
                    setDayLabelDraft(preset);
                  }}
                  style={[
                    styles.miniPreset,
                    {
                      backgroundColor:
                        dayLabelDraft === preset
                          ? colors.accent
                          : colors.surfaceSecondary,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color:
                        dayLabelDraft === preset
                          ? colors.accentText
                          : colors.text,
                      fontSize: 11,
                      fontWeight: '600',
                    }}
                  >
                    {preset}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.modalLabel, { color: colors.textSecondary }]}>
              Due Date (YYYY-MM-DD)
            </Text>
            <TextInput
              value={dayDateDraft}
              onChangeText={setDayDateDraft}
              placeholder="2026-12-28"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.modalInput,
                {
                  backgroundColor: colors.surfaceSecondary,
                  color: colors.text,
                },
              ]}
            />
            <View style={styles.presetsWrap}>
              <Pressable
                onPress={() => {
                  hapticSelection();
                  setDayDateDraft('');
                }}
                style={[
                  styles.miniPreset,
                  { backgroundColor: colors.surfaceSecondary },
                ]}
              >
                <Text style={{ color: colors.text, fontSize: 11, fontWeight: '600' }}>
                  Clear
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticSelection();
                  setDayDateDraft(formatDateInput(Date.now()));
                }}
                style={[
                  styles.miniPreset,
                  { backgroundColor: colors.surfaceSecondary },
                ]}
              >
                <Text style={{ color: colors.text, fontSize: 11, fontWeight: '600' }}>
                  Today
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticSelection();
                  setDayDateDraft(
                    formatDateInput(getNextOccurrenceDate(activeDayMeta.jsDay))
                  );
                }}
                style={[
                  styles.miniPreset,
                  { backgroundColor: colors.surfaceSecondary },
                ]}
              >
                <Text style={{ color: colors.text, fontSize: 11, fontWeight: '600' }}>
                  Next {activeDayMeta.short}
                </Text>
              </Pressable>
            </View>

            <Text style={[styles.modalLabel, { color: colors.textSecondary }]}>
              Day Color
            </Text>
            <View style={styles.colorRow}>
              {TASK_COLORS.map((c) => {
                const selected = dayColorDraft === c.hex;
                return (
                  <Pressable
                    key={c.key}
                    onPress={() => {
                      hapticSelection();
                      setDayColorDraft(c.hex);
                    }}
                    style={[
                      styles.colorSwatch,
                      {
                        backgroundColor: c.hex,
                        borderColor: selected ? colors.text : 'transparent',
                        transform: [{ scale: selected ? 1.12 : 1 }],
                      },
                    ]}
                  >
                    {selected && <View style={styles.colorSwatchInner} />}
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.modalFooter}>
              <Pressable
                onPress={() => setDayModalVisible(false)}
                style={[
                  styles.modalCancelBtn,
                  { backgroundColor: colors.surfaceSecondary },
                ]}
              >
                <Text
                  style={{
                    color: colors.textSecondary,
                    fontWeight: '600',
                    fontSize: 14,
                  }}
                >
                  Cancel
                </Text>
              </Pressable>
              <Pressable
                onPress={handleSaveDay}
                style={[styles.modalSaveBtn, { backgroundColor: colors.accent }]}
              >
                <Text
                  style={{
                    color: colors.accentText,
                    fontWeight: '700',
                    fontSize: 14,
                  }}
                >
                  Save Day
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* New Continuous Interval Reminder Bottom Sheet */}
      <Modal
        visible={intervalModalVisible}
        transparent
        animationType="fade"
        onRequestClose={closeIntervalSheet}
      >
        <KeyboardAvoidingView
          style={styles.sheetBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={closeIntervalSheet} />
          <Animated.View
            style={[
              styles.intervalSheet,
              {
                backgroundColor: colors.surface,
                transform: [{ translateY: intervalSheetY }],
              },
            ]}
          >
            <View {...intervalPanResponder.panHandlers} style={styles.dragZone}>
              <View style={styles.handleBar} />
              <Text style={[styles.sheetHeading, { color: colors.text }]}>
                New Reminder
              </Text>
              <Text style={[styles.sheetSubtitle, { color: colors.textMuted }]}>
                Repeats automatically on a continuous offline loop
              </Text>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.intervalSheetScroll}
            >
              {/* Title */}
              <Text style={[styles.modalLabel, { color: colors.textSecondary, marginTop: 4 }]}>
                What should we remind you?
              </Text>
              <TextInput
                value={remTitle}
                onChangeText={setRemTitle}
                placeholder="e.g. Drink Water"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.sheetTitleInput,
                  {
                    backgroundColor: colors.surfaceSecondary,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
              />

              {/* 2x2 Quick Ideas Grid */}
              <View style={styles.ideasGrid}>
                {REMINDER_IDEAS.map((idea) => {
                  const active = remTitle === idea;
                  return (
                    <Pressable
                      key={idea}
                      onPress={() => {
                        hapticSelection();
                        setRemTitle(idea);
                      }}
                      style={({ pressed }) => [
                        styles.ideaCard,
                        {
                          backgroundColor: active
                            ? colors.accent
                            : colors.surfaceSecondary,
                          borderColor: active ? colors.accent : colors.border,
                          opacity: pressed ? 0.85 : 1,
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
                        {idea}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Hero Interval Preview Card */}
              <View
                style={[
                  styles.intervalHero,
                  {
                    backgroundColor: colors.surfaceSecondary,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text
                  style={[styles.intervalHeroEyebrow, { color: colors.textMuted }]}
                >
                  REPEAT EVERY
                </Text>
                <Text style={[styles.intervalHeroValue, { color: colors.text }]}>
                  {formatIntervalLabel(remMinutes)}
                </Text>
                <Text
                  style={[
                    styles.intervalHeroPreview,
                    { color: colors.textSecondary },
                  ]}
                >
                  {getNextAlertClock(remMinutes)}
                </Text>
              </View>

              {/* Clean 4x2 Interval Preset Grid */}
              <Text style={[styles.modalLabel, { color: colors.textSecondary }]}>
                Choose Interval
              </Text>
              <View style={styles.intervalPresetGrid}>
                {INTERVAL_PRESETS.map((m) => {
                  const active = remMinutes === String(m);
                  return (
                    <Pressable
                      key={m}
                      onPress={() => {
                        hapticSelection();
                        setRemMinutes(String(m));
                      }}
                      style={({ pressed }) => [
                        styles.intervalGridCard,
                        {
                          backgroundColor: active
                            ? colors.accent
                            : colors.surfaceSecondary,
                          borderColor: active ? colors.accent : colors.border,
                          opacity: pressed ? 0.85 : 1,
                          transform: [{ scale: pressed ? 0.96 : 1 }],
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? colors.accentText : colors.text,
                          fontSize: 15,
                          fontWeight: '700',
                        }}
                      >
                        {m}
                      </Text>
                      <Text
                        style={{
                          color: active
                            ? colors.accentText
                            : colors.textMuted,
                          fontSize: 10,
                          fontWeight: '600',
                          opacity: active ? 0.85 : 1,
                        }}
                      >
                        min
                      </Text>
                    </Pressable>
                  );
                })}

                <View
                  style={[
                    styles.intervalCustomCard,
                    {
                      backgroundColor: colors.surfaceSecondary,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <TextInput
                    value={remMinutes}
                    onChangeText={setRemMinutes}
                    placeholder="min"
                    keyboardType="number-pad"
                    maxLength={4}
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.intervalCustomInput,
                      { color: colors.text },
                    ]}
                  />
                </View>
              </View>
            </ScrollView>

            {/* Sticky Footer */}
            <View
              style={[
                styles.intervalSheetFooter,
                { borderTopColor: colors.border },
              ]}
            >
              <Pressable
                onPress={closeIntervalSheet}
                style={[
                  styles.modalCancelBtn,
                  { backgroundColor: colors.surfaceSecondary },
                ]}
              >
                <Text
                  style={{
                    color: colors.textSecondary,
                    fontWeight: '600',
                    fontSize: 15,
                  }}
                >
                  Cancel
                </Text>
              </Pressable>
              <Pressable
                onPress={handleAddInterval}
                disabled={
                  !remTitle.trim() ||
                  isNaN(parseInt(remMinutes, 10)) ||
                  parseInt(remMinutes, 10) < 1
                }
                style={[
                  styles.modalSaveBtn,
                  {
                    height: 50,
                    backgroundColor:
                      remTitle.trim() && parseInt(remMinutes, 10) >= 1
                        ? colors.accent
                        : colors.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color:
                      remTitle.trim() && parseInt(remMinutes, 10) >= 1
                        ? colors.accentText
                        : colors.textMuted,
                    fontWeight: '700',
                    fontSize: 15,
                  }}
                >
                  Start Reminder
                </Text>
              </Pressable>
            </View>
          </Animated.View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Exercise Read-Only Workout Glance Modal (tap card) */}
      <ExerciseViewModal
        visible={!!viewingExercise}
        exercise={viewingExercise}
        dayLabel={`${activeDayMeta.full}${
          activeDayPlan.label ? ` · ${activeDayPlan.label}` : ''
        }`}
        accentColor={dayAccent}
        onClose={() => setViewingExercise(null)}
      />

      {/* Exercise Detail / Editor Modal (add or long-press -> Edit) */}
      <ExerciseModal
        visible={exerciseModalVisible}
        exercise={editingExercise}
        dayLabel={`${activeDayMeta.full}${
          activeDayPlan.label ? ` · ${activeDayPlan.label}` : ''
        }`}
        accentColor={dayAccent}
        initialTab={exerciseInitialTab}
        onSave={handleSaveExercise}
        onDelete={
          editingExercise
            ? () => deleteExercise(selectedDay, editingExercise.id)
            : undefined
        }
        onClose={() => setExerciseModalVisible(false)}
      />

      {/* Hold-for-Actions Sheet for Exercise */}
      <Modal
        visible={!!actionExercise}
        transparent
        animationType="fade"
        onRequestClose={() => closeActionSheet()}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => closeActionSheet()}
          />
          {actionExercise && (
            <Animated.View
              style={[
                styles.actionSheet,
                {
                  backgroundColor: colors.surface,
                  transform: [{ translateY: actionSheetY }],
                },
              ]}
            >
              <View {...actionPanResponder.panHandlers} style={styles.dragZone}>
                <View style={styles.handleBar} />
                <Text
                  style={[styles.sheetTitle, { color: colors.text }]}
                  numberOfLines={2}
                >
                  {actionExercise.name}
                </Text>
              </View>

              <View style={styles.actionGrid}>
                <Pressable
                  onPress={() => {
                    hapticLight();
                    const target = actionExercise;
                    closeActionSheet(() => openExerciseEditor(target, 'overview'));
                  }}
                  style={[
                    styles.actionBtn,
                    { backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  <Text style={[styles.actionText, { color: colors.text }]}>
                    Edit
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    hapticLight();
                    const target = actionExercise;
                    closeActionSheet(() => openExerciseEditor(target, 'photos'));
                  }}
                  style={[
                    styles.actionBtn,
                    { backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  <Text style={[styles.actionText, { color: colors.text }]}>
                    Photos ({actionExercise.imageUris.length})
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    hapticLight();
                    const target = actionExercise;
                    closeActionSheet(() => openExerciseEditor(target, 'video'));
                  }}
                  style={[
                    styles.actionBtnFull,
                    { backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  <Text style={[styles.actionText, { color: colors.text }]}>
                    {(() => {
                      const count = getExerciseVideos(actionExercise).length;
                      return count > 0
                        ? `Demonstration Videos (${count})`
                        : 'Add Demonstration Videos';
                    })()}
                  </Text>
                </Pressable>
              </View>

              <Pressable
                onPress={() => {
                  hapticWarning();
                  const target = actionExercise;
                  closeActionSheet(() => deleteExercise(selectedDay, target.id));
                }}
                style={[
                  styles.deleteBtn,
                  {
                    backgroundColor: blendHex(
                      colors.surface,
                      colors.danger,
                      isDark ? 0.22 : 0.12
                    ),
                  },
                ]}
              >
                <Text style={[styles.deleteBtnText, { color: colors.danger }]}>
                  Delete Exercise
                </Text>
              </Pressable>
            </Animated.View>
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 10,
  },
  heading: { fontSize: 30, fontWeight: '700', letterSpacing: -0.5 },
  subtitle: { fontSize: 13, marginTop: 2 },
  segmentWrap: {
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  segmentBar: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daysScroll: {
    maxHeight: 88,
    marginBottom: 14,
  },
  daysContent: {
    paddingHorizontal: 20,
    gap: 10,
    alignItems: 'center',
    paddingVertical: 4,
  },
  dayChip: {
    width: 66,
    height: 78,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 5,
    elevation: 2,
  },
  dayTopBar: {
    width: 22,
    height: 3.5,
    borderRadius: 2,
  },
  dayShort: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  dayCountBadge: {
    minWidth: 26,
    height: 22,
    paddingHorizontal: 7,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCount: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  heroCard: {
    flexDirection: 'row',
    marginHorizontal: 20,
    marginBottom: 14,
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  colorRail: { width: 10 },
  heroBody: {
    flex: 1,
    padding: 14,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  heroTitleCol: { flex: 1 },
  heroWeekday: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  heroLabel: {
    fontSize: 20,
    fontWeight: '700',
    marginTop: 2,
  },
  editDayBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  heroMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  heroPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingBottom: 110,
  },
  exerciseCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    marginBottom: 12,
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  exerciseBody: { flex: 1 },
  exerciseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  exerciseName: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
  },
  typeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  exerciseMetaRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  mediaChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  thumbWrap: {
    width: 66,
    height: 66,
    borderRadius: 12,
    overflow: 'hidden',
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  intervalCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  permBanner: {
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 14,
    marginBottom: 12,
    gap: 10,
  },
  permCopy: {
    gap: 2,
  },
  permTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  permSubtitle: {
    fontSize: 12,
    lineHeight: 17,
  },
  permBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
  },
  intervalTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  intervalTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  intervalSub: {
    fontSize: 12,
    marginTop: 2,
  },
  countdownBlock: {
    marginTop: 14,
  },
  countdownHeaderRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  countdownText: {
    fontSize: 30,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  nextAtText: {
    fontSize: 12,
    fontWeight: '600',
  },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  intervalSheet: {
    maxHeight: '88%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  sheetHeading: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  sheetSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  intervalSheetScroll: {
    paddingBottom: 16,
  },
  sheetTitleInput: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 16,
    fontWeight: '500',
  },
  ideasGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  ideaCard: {
    width: '48.5%',
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  intervalHero: {
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 18,
    paddingHorizontal: 16,
    alignItems: 'center',
    marginTop: 18,
  },
  intervalHeroEyebrow: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  intervalHeroValue: {
    fontSize: 34,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.5,
  },
  intervalHeroPreview: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  intervalPresetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  intervalGridCard: {
    width: '23%',
    height: 54,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  intervalCustomCard: {
    width: '23%',
    height: 54,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  intervalCustomInput: {
    width: '100%',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
    paddingVertical: 2,
  },
  intervalSheetFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 12,
    paddingBottom: 20,
    borderTopWidth: 1,
  },
  intervalActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  intervalBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  empty: {
    alignItems: 'center',
    paddingTop: 48,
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
  emptyIcon: { width: 24, height: 24 },
  emptyTitle: { fontSize: 17, fontWeight: '700', marginBottom: 6 },
  emptySubtitle: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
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
  fabIcon: { width: 24, height: 24 },
  fabLabel: { fontSize: 16, fontWeight: '700', letterSpacing: 0.2 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 20,
    padding: 20,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '700',
    marginBottom: 8,
  },
  modalLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 12,
    marginBottom: 6,
  },
  modalInput: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
  },
  presetsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  miniPreset: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  intervalPreset: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  colorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 4,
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
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
  },
  modalCancelBtn: {
    height: 48,
    paddingHorizontal: 18,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  actionSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 24,
  },
  dragZone: { paddingTop: 4, paddingBottom: 14 },
  handleBar: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#9CA3AF',
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetTitle: { fontSize: 18, fontWeight: '700' },
  actionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 12,
  },
  actionBtn: {
    width: '48%',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnFull: {
    width: '100%',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: { fontSize: 14, fontWeight: '600' },
  deleteBtn: {
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtnText: { fontSize: 15, fontWeight: '700' },
});
