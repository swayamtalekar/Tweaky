import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  AppState,
  Easing,
  FlatList,
  Image,
  LayoutAnimation,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useApp } from '../context/AppContext';
import {
  clearCopiedFocusMedia,
  formatCapacitySummary,
  formatMegabytes,
  getStorageUsageSnapshot,
  StorageUsageSnapshot,
} from '../storage/fileStore';
import { TASK_COLORS } from '../theme/theme';
import { ThemeMode, TickBackupData } from '../types/models';
import {
  deleteLocalBackupSnapshot,
  formatBytes,
  getBackupSummary,
  listLocalBackupSnapshots,
  LocalSnapshotInfo,
  pickAndParseBackupFile,
  readLocalBackupSnapshot,
  saveLocalBackupSnapshot,
  shareBackupJson,
} from '../utils/backup';
import { getExerciseVideos } from '../utils/focusMedia';
import {
  hapticLight,
  hapticMedium,
  hapticSelection,
  hapticSuccess,
  hapticWarning,
} from '../utils/haptics';
import {
  ensureNotificationPermissions,
  getNotificationPermissionStatus,
} from '../utils/reminders';

const APP_VERSION = '1.0.0';
const APP_LOGO = require('../../assets/icon.png');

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

function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

interface DayBucket {
  key: string;
  label: string;
  count: number;
  isToday: boolean;
}

const THEME_OPTIONS: {
  mode: ThemeMode;
  title: string;
  subtitle: string;
}[] = [
  { mode: 'light', title: 'Light', subtitle: 'Crisp & bright' },
  { mode: 'dark', title: 'Dark', subtitle: 'Easy at night' },
  { mode: 'system', title: 'System', subtitle: 'Auto match' },
];

export function MoreScreen() {
  const {
    colors,
    isDark,
    settings,
    updateSettings,
    tasks,
    lists,
    notes,
    focusDays,
    intervalReminders,
    completionHistory,
    reminders,
    archiveTask,
    deleteTask,
    emptyArchivedTasks,
    emptyArchivedNotes,
    updateNote,
    deleteNote,
    addList,
    deleteList,
    exportBackupData,
    restoreBackupData,
    resyncAllNotifications,
    resetAllData,
    storageIssues,
    lastAutoBackupAt,
    dismissStorageIssues,
  } = useApp();

  // Notification permission live state
  const [notifPerm, setNotifPerm] = useState<{
    granted: boolean;
    canAskAgain: boolean;
  }>({ granted: true, canAskAgain: true });

  const refreshNotifPerm = useCallback(async () => {
    const status = await getNotificationPermissionStatus();
    setNotifPerm(status);
  }, []);

  useEffect(() => {
    refreshNotifPerm();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshNotifPerm();
      }
    });
    return () => sub.remove();
  }, [refreshNotifPerm]);

  // Local backup snapshots & live device storage usage
  const [snapshots, setSnapshots] = useState<LocalSnapshotInfo[]>([]);
  const [busyBackup, setBusyBackup] = useState(false);
  const [syncingSchedules, setSyncingSchedules] = useState(false);
  const [storageUsage, setStorageUsage] = useState<StorageUsageSnapshot>(() =>
    getStorageUsageSnapshot()
  );

  const refreshSnapshots = useCallback(() => {
    setSnapshots(listLocalBackupSnapshots());
    setStorageUsage(getStorageUsageSnapshot());
  }, []);

  useEffect(() => {
    refreshSnapshots();
  }, [refreshSnapshots, lastAutoBackupAt]);

  // Animated 7-day bar reveal
  const barAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(barAnim, {
      toValue: 1,
      duration: 520,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [barAnim]);

  // Archive Manager sheet state
  const [archiveModalVisible, setArchiveModalVisible] = useState(false);
  const [archiveTab, setArchiveTab] = useState<'tasks' | 'notes'>('tasks');

  // Lists Manager sheet state
  const [listsModalVisible, setListsModalVisible] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [newListColor, setNewListColor] = useState<string>(TASK_COLORS[1].hex);

  // Derived analytics
  const activeTasks = useMemo(() => tasks.filter((t) => !t.archived), [tasks]);
  const archivedTasks = useMemo(() => tasks.filter((t) => t.archived), [tasks]);
  const activeNotes = useMemo(() => notes.filter((n) => !n.archived), [notes]);
  const archivedNotes = useMemo(() => notes.filter((n) => n.archived), [notes]);
  const activeIntervals = useMemo(
    () => intervalReminders.filter((r) => r.enabled),
    [intervalReminders]
  );

  const archivedItems = useMemo<
    { id: string; title: string; kind: 'task' | 'note' }[]
  >(
    () =>
      archiveTab === 'tasks'
        ? archivedTasks.map((t) => ({ id: t.id, title: t.title, kind: 'task' }))
        : archivedNotes.map((n) => ({ id: n.id, title: n.title, kind: 'note' })),
    [archiveTab, archivedTasks, archivedNotes]
  );

  // Derived analytics
  const totalExercises = useMemo(
    () => focusDays.reduce((sum, day) => sum + day.exercises.length, 0),
    [focusDays]
  );

  const plannedDaysCount = useMemo(
    () => focusDays.filter((d) => d.exercises.length > 0 || d.label.trim().length > 0).length,
    [focusDays]
  );

  const totalMediaCount = useMemo(() => {
    let count = 0;
    for (const day of focusDays) {
      for (const ex of day.exercises) {
        count += ex.imageUris.length;
        count += getExerciseVideos(ex).length;
      }
    }
    return count;
  }, [focusDays]);

  const weeklyActivity = useMemo<DayBucket[]>(() => {
    const counts = new Map<string, number>();
    const bump = (ts?: number) => {
      if (!ts) return;
      const k = dayKey(ts);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    };

    for (const t of tasks) {
      bump(t.createdAt);
      if (t.completedAt) bump(t.completedAt);
    }
    for (const h of completionHistory) {
      bump(h.completedAt);
    }
    for (const n of notes) {
      bump(n.updatedAt);
    }

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const letters = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
    const result: DayBucket[] = [];

    for (let offset = 6; offset >= 0; offset -= 1) {
      const d = new Date(todayStart);
      d.setDate(d.getDate() - offset);
      const k = dayKey(d.getTime());
      result.push({
        key: k,
        label: letters[d.getDay()],
        count: counts.get(k) ?? 0,
        isToday: offset === 0,
      });
    }
    return result;
  }, [tasks, notes, completionHistory]);

  const maxWeeklyCount = useMemo(
    () => Math.max(1, ...weeklyActivity.map((d) => d.count)),
    [weeklyActivity]
  );

  const totalWeeklyEvents = useMemo(
    () => weeklyActivity.reduce((sum, d) => sum + d.count, 0),
    [weeklyActivity]
  );

  const colorMix = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of activeTasks) {
      const hex = (t.color ?? TASK_COLORS[0].hex).toUpperCase();
      counts.set(hex, (counts.get(hex) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([hex, count]) => ({ hex, count }))
      .sort((a, b) => b.count - a.count);
  }, [activeTasks]);

  const estimatedDataBytes = useMemo(() => {
    try {
      return JSON.stringify(exportBackupData()).length;
    } catch {
      return 0;
    }
  }, [exportBackupData]);

  // Handlers
  const handleSelectTheme = (mode: ThemeMode) => {
    if (settings.theme === mode) return;
    hapticSelection();
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    updateSettings({ theme: mode });
  };

  const handleNotificationRowPress = async () => {
    hapticLight();
    if (notifPerm.granted) {
      await Linking.openSettings().catch(() => {});
      return;
    }
    if (!notifPerm.canAskAgain) {
      await Linking.openSettings().catch(() => {});
      return;
    }
    const granted = await ensureNotificationPermissions();
    const updated = await getNotificationPermissionStatus();
    setNotifPerm(updated);
    if (granted) {
      hapticSuccess();
    } else if (!updated.canAskAgain) {
      await Linking.openSettings().catch(() => {});
    }
  };

  const handleResyncSchedules = async () => {
    if (syncingSchedules) return;
    hapticLight();
    setSyncingSchedules(true);
    try {
      const res = await resyncAllNotifications();
      setNotifPerm((prev) => ({ ...prev, granted: res.granted }));
      if (!res.granted) {
        Alert.alert(
          'Notifications Disabled',
          'Enable phone notifications in Android Settings so alarms and interval reminders can be scheduled.',
          [
            { text: 'Not Now', style: 'cancel' },
            {
              text: 'Open Settings',
              onPress: () => {
                Linking.openSettings().catch(() => {});
              },
            },
          ]
        );
      } else {
        hapticSuccess();
        Alert.alert(
          'Schedules Synced',
          `Re-registered ${res.alarms} alarm${res.alarms === 1 ? '' : 's'} and ${res.intervals} interval reminder${res.intervals === 1 ? '' : 's'}.`
        );
      }
    } finally {
      setSyncingSchedules(false);
    }
  };

  const confirmRestore = (data: TickBackupData, sourceLabel: string) => {
    Alert.alert(
      'Restore Backup?',
      `Replace current items with ${getBackupSummary(data)} from ${sourceLabel}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore',
          onPress: async () => {
            try {
              await saveLocalBackupSnapshot(exportBackupData());
            } catch {
              // Proceed with restore even if pre-restore snapshot fails on tight disk
            }
            restoreBackupData(data);
            refreshSnapshots();
            hapticSuccess();
            Alert.alert('Backup Restored', 'Your data has been restored locally. A safety snapshot was saved first.');
          },
        },
      ]
    );
  };

  const handleSaveSnapshot = async () => {
    if (busyBackup) return;
    setBusyBackup(true);
    try {
      const snap = await saveLocalBackupSnapshot(exportBackupData());
      refreshSnapshots();
      hapticSuccess();
      Alert.alert(
        'Snapshot Saved',
        `Saved ${snap.name} (${formatBytes(snap.size)}) on this device.`
      );
    } catch (err) {
      Alert.alert(
        'Backup Failed',
        err instanceof Error ? err.message : 'Could not save local backup.'
      );
    } finally {
      setBusyBackup(false);
    }
  };

  const handleShareBackup = async () => {
    if (busyBackup) return;
    hapticLight();
    setBusyBackup(true);
    try {
      await shareBackupJson(exportBackupData());
    } catch (err) {
      Alert.alert(
        'Share Failed',
        err instanceof Error ? err.message : 'Could not open share sheet.'
      );
    } finally {
      setBusyBackup(false);
    }
  };

  const handleImportBackup = async () => {
    if (busyBackup) return;
    hapticLight();
    setBusyBackup(true);
    try {
      const parsed = await pickAndParseBackupFile();
      if (parsed) {
        confirmRestore(parsed, 'selected file');
      }
    } catch (err) {
      Alert.alert(
        'Invalid Backup',
        err instanceof Error ? err.message : 'Could not read that JSON file.'
      );
    } finally {
      setBusyBackup(false);
    }
  };

  const handleRestoreSnapshot = async (snap: LocalSnapshotInfo) => {
    hapticLight();
    try {
      const parsed = await readLocalBackupSnapshot(snap.uri);
      confirmRestore(parsed, snap.name);
    } catch (err) {
      Alert.alert(
        'Restore Failed',
        err instanceof Error ? err.message : 'Snapshot file is unreadable.'
      );
    }
  };

  const handleDeleteSnapshot = (snap: LocalSnapshotInfo) => {
    hapticWarning();
    Alert.alert('Delete Snapshot?', `Remove ${snap.name} from this device?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          deleteLocalBackupSnapshot(snap.uri);
          refreshSnapshots();
        },
      },
    ]);
  };

  const handleAddList = () => {
    const trimmed = newListName.trim();
    if (!trimmed) return;
    hapticSuccess();
    addList(trimmed, newListColor);
    setNewListName('');
  };

  const handleDeleteList = (id: string, name: string) => {
    hapticWarning();
    Alert.alert(
      `Delete "${name}"?`,
      'Tasks inside this list will move safely to Inbox.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteList(id),
        },
      ]
    );
  };

  const handleEmptyArchive = () => {
    const isTaskTab = archiveTab === 'tasks';
    const items = isTaskTab ? archivedTasks : archivedNotes;
    if (items.length === 0) return;
    hapticWarning();
    Alert.alert(
      `Empty Archived ${isTaskTab ? 'Tasks' : 'Notes'}?`,
      `Permanently delete ${items.length} archived ${
        isTaskTab ? 'task' : 'note'
      }${items.length === 1 ? '' : 's'}? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete All',
          style: 'destructive',
          onPress: () => {
            if (isTaskTab) {
              emptyArchivedTasks();
            } else {
              emptyArchivedNotes();
            }
          },
        },
      ]
    );
  };

  const handleResetAllData = () => {
    hapticWarning();
    Alert.alert(
      'Reset All Local Data?',
      'This deletes all tasks, notes, workout plans, media, alarms, and reminders on this device. Save a backup snapshot first if you want a copy.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Confirm Complete Reset',
              'Are you sure? Everything stored locally in Tweaky will be cleared permanently.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Reset Everything',
                  style: 'destructive',
                  onPress: async () => {
                    await resetAllData();
                    hapticMedium();
                    Alert.alert('All Data Cleared', 'Tweaky is back to a clean slate.');
                  },
                },
              ]
            );
          },
        },
      ]
    );
  };

  const renderThemePreview = (mode: ThemeMode) => {
    if (mode === 'light') {
      return (
        <View style={[styles.previewFrame, { backgroundColor: '#F3F4F6', borderColor: '#E5E7EB' }]}>
          <View style={[styles.previewBar, { backgroundColor: '#111827' }]} />
          <View style={[styles.previewCard, { backgroundColor: '#FFFFFF' }]}>
            <View style={[styles.previewLineLg, { backgroundColor: '#111827' }]} />
            <View style={[styles.previewLineSm, { backgroundColor: '#D1D5DB' }]} />
          </View>
          <View style={[styles.previewCard, { backgroundColor: '#FFFFFF' }]}>
            <View style={[styles.previewLineMd, { backgroundColor: '#6B7280' }]} />
          </View>
        </View>
      );
    }
    if (mode === 'dark') {
      return (
        <View style={[styles.previewFrame, { backgroundColor: '#0B0F19', borderColor: '#1F2937' }]}>
          <View style={[styles.previewBar, { backgroundColor: '#F9FAFB' }]} />
          <View style={[styles.previewCard, { backgroundColor: '#1F2937' }]}>
            <View style={[styles.previewLineLg, { backgroundColor: '#F9FAFB' }]} />
            <View style={[styles.previewLineSm, { backgroundColor: '#4B5563' }]} />
          </View>
          <View style={[styles.previewCard, { backgroundColor: '#1F2937' }]}>
            <View style={[styles.previewLineMd, { backgroundColor: '#9CA3AF' }]} />
          </View>
        </View>
      );
    }
    // System split preview (half light, half dark)
    return (
      <View style={[styles.previewFrameSplit, { borderColor: colors.border }]}>
        <View style={[styles.previewHalf, { backgroundColor: '#F3F4F6' }]}>
          <View style={[styles.previewHalfBar, { backgroundColor: '#111827' }]} />
          <View style={[styles.previewHalfCard, { backgroundColor: '#FFFFFF' }]} />
          <View style={[styles.previewHalfCardSm, { backgroundColor: '#FFFFFF' }]} />
        </View>
        <View style={[styles.previewHalf, { backgroundColor: '#0B0F19' }]}>
          <View style={[styles.previewHalfBar, { backgroundColor: '#F9FAFB' }]} />
          <View style={[styles.previewHalfCard, { backgroundColor: '#1F2937' }]} />
          <View style={[styles.previewHalfCardSm, { backgroundColor: '#1F2937' }]} />
        </View>
      </View>
    );
  };

  const totalArchived = archivedTasks.length + archivedNotes.length;
  const enabledAlarmsCount = reminders.filter((r) => r.enabled).length;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Header */}
        <View style={styles.topBar}>
          <Text style={[styles.heading, { color: colors.text }]}>More</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Appearance, insights & local backup
          </Text>
        </View>

        {/* APPEARANCE — Light / Dark / System */}
        <Text style={[styles.sectionEyebrow, { color: colors.textMuted }]}>
          APPEARANCE
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.cardHeaderRow}>
            <View>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Theme</Text>
              <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
                {settings.theme === 'system'
                  ? `Following device · Currently ${isDark ? 'Dark' : 'Light'}`
                  : settings.theme === 'dark'
                  ? 'Dark mode active across all screens'
                  : 'Light mode active across all screens'}
              </Text>
            </View>
          </View>

          <View style={styles.themeGrid}>
            {THEME_OPTIONS.map((opt) => {
              const selected = settings.theme === opt.mode;
              return (
                <Pressable
                  key={opt.mode}
                  onPress={() => handleSelectTheme(opt.mode)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${opt.title} theme`}
                  style={({ pressed }) => [
                    styles.themeOption,
                    {
                      backgroundColor: selected
                        ? blendHex(colors.surface, colors.accent, isDark ? 0.14 : 0.05)
                        : colors.surfaceSecondary,
                      borderColor: selected ? colors.accent : colors.border,
                      borderWidth: selected ? 2 : 1,
                      transform: [{ scale: pressed ? 0.96 : 1 }],
                    },
                  ]}
                >
                  {renderThemePreview(opt.mode)}
                  <View style={styles.themeLabelRow}>
                    <View
                      style={[
                        styles.radioOuter,
                        { borderColor: selected ? colors.accent : colors.textMuted },
                      ]}
                    >
                      {selected && (
                        <View
                          style={[
                            styles.radioInner,
                            { backgroundColor: colors.accent },
                          ]}
                        />
                      )}
                    </View>
                    <Text
                      style={[
                        styles.themeOptionTitle,
                        { color: colors.text },
                      ]}
                    >
                      {opt.title}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.themeOptionSub,
                      { color: colors.textMuted },
                    ]}
                    numberOfLines={1}
                  >
                    {opt.subtitle}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* INSIGHTS — Local Offline Analytics */}
        <Text style={[styles.sectionEyebrow, { color: colors.textMuted }]}>
          YOUR INSIGHTS
        </Text>

        {/* 2x2 Summary Strip */}
        <View style={styles.statsGrid}>
          {[
            { label: 'Active Tasks', value: activeTasks.length },
            { label: 'Notes', value: activeNotes.length },
            { label: 'Exercises', value: totalExercises },
            { label: 'Active Intervals', value: activeIntervals.length },
          ].map((stat) => (
            <View
              key={stat.label}
              style={[
                styles.statCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.statValue, { color: colors.text }]}>
                {stat.value}
              </Text>
              <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                {stat.label}
              </Text>
            </View>
          ))}
        </View>

        {/* 7-Day Activity Card */}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.chartHeaderRow}>
            <View>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                7-Day Activity
              </Text>
              <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
                Tasks & notes logged locally
              </Text>
            </View>
            <View
              style={[
                styles.countPill,
                { backgroundColor: colors.surfaceSecondary },
              ]}
            >
              <Text style={[styles.countPillText, { color: colors.text }]}>
                {totalWeeklyEvents} total
              </Text>
            </View>
          </View>

          <View style={styles.barsRow}>
            {weeklyActivity.map((bucket) => {
              const targetPct =
                bucket.count === 0 ? 8 : Math.max(18, (bucket.count / maxWeeklyCount) * 100);
              const animatedHeight = barAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [6, Math.round((targetPct / 100) * 84)],
              });
              return (
                <View key={bucket.key} style={styles.barCol}>
                  <Text
                    style={[
                      styles.barCountText,
                      {
                        color: bucket.isToday ? colors.text : colors.textMuted,
                        opacity: bucket.count > 0 ? 1 : 0,
                      },
                    ]}
                  >
                    {bucket.count}
                  </Text>
                  <View
                    style={[
                      styles.barTrack,
                      { backgroundColor: colors.surfaceSecondary },
                    ]}
                  >
                    <Animated.View
                      style={[
                        styles.barFill,
                        {
                          height: animatedHeight,
                          backgroundColor: bucket.isToday
                            ? colors.accent
                            : bucket.count > 0
                            ? blendHex(colors.surface, colors.accent, isDark ? 0.55 : 0.42)
                            : colors.border,
                        },
                      ]}
                    />
                  </View>
                  <Text
                    style={[
                      styles.barDayLabel,
                      {
                        color: bucket.isToday ? colors.text : colors.textMuted,
                        fontWeight: bucket.isToday ? '700' : '600',
                      },
                    ]}
                  >
                    {bucket.label}
                  </Text>
                </View>
              );
            })}
          </View>

          {/* Workout Plan Progress */}
          <View style={[styles.innerDivider, { backgroundColor: colors.border }]} />
          <View style={styles.progressHeader}>
            <Text style={[styles.miniLabel, { color: colors.textSecondary }]}>
              Weekly Focus Plan
            </Text>
            <Text style={[styles.miniValue, { color: colors.text }]}>
              {plannedDaysCount} / 7 days planned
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
                  width: `${Math.round((plannedDaysCount / 7) * 100)}%`,
                  backgroundColor: colors.accent,
                },
              ]}
            />
          </View>

          {/* Task Color Mix */}
          {colorMix.length > 0 && (
            <>
              <View style={[styles.progressHeader, { marginTop: 14 }]}>
                <Text style={[styles.miniLabel, { color: colors.textSecondary }]}>
                  Task Color Mix
                </Text>
                <Text style={[styles.miniValue, { color: colors.textMuted }]}>
                  {colorMix.length} color{colorMix.length === 1 ? '' : 's'} in use
                </Text>
              </View>
              <View style={styles.stackedBar}>
                {colorMix.map((entry) => (
                  <View
                    key={entry.hex}
                    style={{
                      flex: entry.count,
                      backgroundColor:
                        entry.hex === '#111827' && isDark ? '#6B7280' : entry.hex,
                    }}
                  />
                ))}
              </View>
            </>
          )}
        </View>

        {/* WORKSPACE */}
        <Text style={[styles.sectionEyebrow, { color: colors.textMuted }]}>
          WORKSPACE
        </Text>
        <View
          style={[
            styles.groupedCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          {/* Archive Manager */}
          <Pressable
            onPress={() => {
              hapticLight();
              setArchiveModalVisible(true);
            }}
            style={({ pressed }) => [
              styles.rowItem,
              { opacity: pressed ? 0.72 : 1 },
            ]}
          >
            <View style={styles.rowCopy}>
              <Text style={[styles.rowTitle, { color: colors.text }]}>
                Archive Manager
              </Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                {archivedTasks.length} task{archivedTasks.length === 1 ? '' : 's'} ·{' '}
                {archivedNotes.length} note{archivedNotes.length === 1 ? '' : 's'}
              </Text>
            </View>
            <View
              style={[
                styles.rowBadge,
                { backgroundColor: colors.surfaceSecondary },
              ]}
            >
              <Text style={[styles.rowBadgeText, { color: colors.text }]}>
                {totalArchived}
              </Text>
            </View>
          </Pressable>

          <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

          {/* Task Lists */}
          <Pressable
            onPress={() => {
              hapticLight();
              setListsModalVisible(true);
            }}
            style={({ pressed }) => [
              styles.rowItem,
              { opacity: pressed ? 0.72 : 1 },
            ]}
          >
            <View style={styles.rowCopy}>
              <Text style={[styles.rowTitle, { color: colors.text }]}>
                Task Lists
              </Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                Add, color-code, or clean up lists
              </Text>
            </View>
            <View
              style={[
                styles.rowBadge,
                { backgroundColor: colors.surfaceSecondary },
              ]}
            >
              <Text style={[styles.rowBadgeText, { color: colors.text }]}>
                {lists.length}
              </Text>
            </View>
          </Pressable>

          <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

          {/* Phone Notifications */}
          <Pressable
            onPress={handleNotificationRowPress}
            style={({ pressed }) => [
              styles.rowItem,
              { opacity: pressed ? 0.72 : 1 },
            ]}
          >
            <View style={styles.rowCopy}>
              <Text style={[styles.rowTitle, { color: colors.text }]}>
                Phone Notifications
              </Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                {notifPerm.granted
                  ? `${enabledAlarmsCount} alarm${enabledAlarmsCount === 1 ? '' : 's'} · ${activeIntervals.length} interval${activeIntervals.length === 1 ? '' : 's'} active`
                  : 'Tap to enable alerts on this phone'}
              </Text>
            </View>
            <View
              style={[
                styles.statusPill,
                {
                  backgroundColor: blendHex(
                    colors.surface,
                    notifPerm.granted ? colors.success : colors.warning,
                    isDark ? 0.28 : 0.14
                  ),
                },
              ]}
            >
              <Text
                style={{
                  color: notifPerm.granted ? colors.success : colors.warning,
                  fontSize: 11,
                  fontWeight: '700',
                }}
              >
                {notifPerm.granted ? 'Allowed' : 'Off'}
              </Text>
            </View>
          </Pressable>

          <View style={[styles.rowDivider, { backgroundColor: colors.border }]} />

          {/* Re-sync Schedules */}
          <Pressable
            onPress={handleResyncSchedules}
            disabled={syncingSchedules}
            style={({ pressed }) => [
              styles.rowItem,
              { opacity: pressed || syncingSchedules ? 0.65 : 1 },
            ]}
          >
            <View style={styles.rowCopy}>
              <Text style={[styles.rowTitle, { color: colors.text }]}>
                Re-sync Schedules
              </Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                Refresh Android alarm & interval channels
              </Text>
            </View>
            <Text style={[styles.rowActionLabel, { color: colors.text }]}>
              {syncingSchedules ? 'Syncing...' : 'Sync'}
            </Text>
          </Pressable>
        </View>

        {/* BACKUP & RESTORE */}
        <Text style={[styles.sectionEyebrow, { color: colors.textMuted }]}>
          BACKUP & RESTORE
        </Text>
        {storageIssues.length > 0 && (
          <View
            style={[
              styles.issueBanner,
              {
                backgroundColor: blendHex(
                  colors.surface,
                  colors.warning,
                  isDark ? 0.24 : 0.14
                ),
                borderColor: blendHex(
                  colors.surface,
                  colors.warning,
                  isDark ? 0.55 : 0.4
                ),
              },
            ]}
          >
            <View style={styles.rowCopy}>
              <Text style={[styles.cardTitle, { color: colors.text, fontSize: 14 }]}>
                Storage Protection Notice
              </Text>
              <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
                {storageIssues.map((i) => i.message).join(' ')}
              </Text>
            </View>
            <Pressable
              onPress={dismissStorageIssues}
              style={[styles.snapActionPill, { backgroundColor: colors.surface }]}
            >
              <Text style={{ color: colors.text, fontSize: 11, fontWeight: '700' }}>
                Dismiss
              </Text>
            </Pressable>
          </View>
        )}
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.chartHeaderRow}>
            <View style={styles.rowCopy}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Offline JSON Backup
              </Text>
              <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
                Shadow copies & 7-day auto-backup active
                {lastAutoBackupAt
                  ? ` · Saved ${new Date(lastAutoBackupAt).toLocaleTimeString(
                      undefined,
                      { hour: 'numeric', minute: '2-digit' }
                    )}`
                  : ''}
              </Text>
            </View>
            <View
              style={[
                styles.statusPill,
                {
                  backgroundColor: blendHex(
                    colors.surface,
                    storageIssues.length > 0 ? colors.warning : colors.success,
                    isDark ? 0.26 : 0.14
                  ),
                },
              ]}
            >
              <Text
                style={{
                  color: storageIssues.length > 0 ? colors.warning : colors.success,
                  fontSize: 11,
                  fontWeight: '700',
                }}
              >
                {storageIssues.length > 0 ? 'Check' : 'Protected'}
              </Text>
            </View>
          </View>
          <Text style={[styles.backupNote, { color: colors.textMuted }]}>
            JSON backups include tasks, notes, lists, workout plans, alarms, and
            settings. Photos and videos stay on this phone and are not inside JSON
            files.
          </Text>

          <View style={styles.backupBtnRow}>
            <Pressable
              onPress={handleSaveSnapshot}
              disabled={busyBackup}
              style={({ pressed }) => [
                styles.backupPrimaryBtn,
                {
                  backgroundColor: colors.accent,
                  opacity: pressed || busyBackup ? 0.8 : 1,
                },
              ]}
            >
              <Text style={{ color: colors.accentText, fontSize: 13, fontWeight: '700' }}>
                Save Snapshot
              </Text>
            </Pressable>
          </View>

          <View style={styles.backupSecondaryRow}>
            <Pressable
              onPress={handleShareBackup}
              disabled={busyBackup}
              style={({ pressed }) => [
                styles.backupSecondaryBtn,
                {
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: colors.border,
                  opacity: pressed || busyBackup ? 0.75 : 1,
                },
              ]}
            >
              <Text style={{ color: colors.text, fontSize: 13, fontWeight: '600' }}>
                Share JSON
              </Text>
            </Pressable>
            <Pressable
              onPress={handleImportBackup}
              disabled={busyBackup}
              style={({ pressed }) => [
                styles.backupSecondaryBtn,
                {
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: colors.border,
                  opacity: pressed || busyBackup ? 0.75 : 1,
                },
              ]}
            >
              <Text style={{ color: colors.text, fontSize: 13, fontWeight: '600' }}>
                Import File
              </Text>
            </Pressable>
          </View>

          {snapshots.length > 0 && (
            <View style={[styles.snapshotsBlock, { borderTopColor: colors.border }]}>
              <Text style={[styles.miniSectionLabel, { color: colors.textMuted }]}>
                SAVED ON DEVICE
              </Text>
              {snapshots.slice(0, 5).map((snap) => (
                <View
                  key={snap.uri}
                  style={[
                    styles.snapshotRow,
                    { backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  <View style={styles.rowCopy}>
                    <View style={styles.snapNameRow}>
                      <Text
                        style={[styles.snapshotName, { color: colors.text }]}
                        numberOfLines={1}
                      >
                        {snap.createdAt
                          ? new Date(snap.createdAt).toLocaleString(undefined, {
                              month: 'short',
                              day: 'numeric',
                              hour: 'numeric',
                              minute: '2-digit',
                            })
                          : snap.name}
                      </Text>
                      <View
                        style={[
                          styles.snapKindPill,
                          { backgroundColor: colors.surface },
                        ]}
                      >
                        <Text
                          style={{
                            color: colors.textSecondary,
                            fontSize: 9,
                            fontWeight: '700',
                          }}
                        >
                          {snap.isAuto ? 'AUTO' : 'MANUAL'}
                        </Text>
                      </View>
                    </View>
                    <Text style={[styles.snapshotMeta, { color: colors.textMuted }]}>
                      {formatBytes(snap.size)}
                    </Text>
                  </View>
                  <View style={styles.snapshotActions}>
                    <Pressable
                      onPress={() => handleRestoreSnapshot(snap)}
                      style={[
                        styles.snapActionPill,
                        { backgroundColor: colors.surface },
                      ]}
                    >
                      <Text
                        style={{
                          color: colors.text,
                          fontSize: 11,
                          fontWeight: '700',
                        }}
                      >
                        Restore
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => handleDeleteSnapshot(snap)}
                      style={[
                        styles.snapActionPill,
                        { backgroundColor: colors.surface },
                      ]}
                    >
                      <Text
                        style={{
                          color: colors.danger,
                          fontSize: 11,
                          fontWeight: '700',
                        }}
                      >
                        Delete
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>

        {/* STORAGE USAGE & LIMITER */}
        <Text style={[styles.sectionEyebrow, { color: colors.textMuted }]}>
          STORAGE LIMITER
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.chartHeaderRow}>
            <View style={styles.rowCopy}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                App Data Storage
              </Text>
              <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
                Tasks, notes, lists & backups
              </Text>
            </View>
            <View
              style={[
                styles.statusPill,
                {
                  backgroundColor: blendHex(
                    colors.surface,
                    storageUsage.lowSpace ? colors.warning : colors.success,
                    isDark ? 0.26 : 0.14
                  ),
                },
              ]}
            >
              <Text
                style={{
                  color: storageUsage.lowSpace ? colors.warning : colors.success,
                  fontSize: 11,
                  fontWeight: '700',
                }}
              >
                {storageUsage.lowSpace ? 'Low Space' : 'Healthy'}
              </Text>
            </View>
          </View>

          <View style={styles.storageHeroRow}>
            <View>
              <Text style={[styles.storageBigNum, { color: colors.text }]}>
                {formatMegabytes(storageUsage.coreAppBytes)}
              </Text>
              <Text style={[styles.storageCaption, { color: colors.textMuted }]}>
                tasks, notes & backups
              </Text>
            </View>
            <View style={styles.storageRightCol}>
              <Text style={[styles.storageBigNum, { color: colors.text }]}>
                {storageUsage.freeBytes > 0
                  ? formatMegabytes(storageUsage.freeBytes)
                  : '—'}
              </Text>
              <Text style={[styles.storageCaption, { color: colors.textMuted }]}>
                {storageUsage.freeBytes > 0
                  ? `remaining (${formatCapacitySummary(storageUsage.freeBytes)})`
                  : 'remaining unavailable'}
              </Text>
            </View>
          </View>

          {(() => {
            const total = storageUsage.totalBytes || 1;
            const tweakyPct =
              storageUsage.coreAppBytes > 0
                ? Math.max(2, (storageUsage.coreAppBytes / total) * 100)
                : 0;
            const otherUsedBytes = Math.max(
              0,
              storageUsage.totalBytes -
                storageUsage.freeBytes -
                storageUsage.coreAppBytes
            );
            const otherPct =
              storageUsage.totalBytes > 0
                ? Math.max(0, Math.min(100 - tweakyPct, (otherUsedBytes / total) * 100))
                : 0;
            const freePct = Math.max(0, 100 - tweakyPct - otherPct);
            return (
              <>
                <View
                  style={[
                    styles.storageBarTrack,
                    { backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  {tweakyPct > 0 && (
                    <View
                      style={{
                        flex: tweakyPct,
                        backgroundColor: colors.accent,
                      }}
                    />
                  )}
                  {otherPct > 0 && (
                    <View
                      style={{
                        flex: otherPct,
                        backgroundColor: blendHex(
                          colors.surfaceSecondary,
                          colors.textMuted,
                          isDark ? 0.35 : 0.42
                        ),
                      }}
                    />
                  )}
                  {freePct > 0 && <View style={{ flex: freePct }} />}
                </View>
                <View style={styles.storageLegendRow}>
                  <View style={styles.legendItem}>
                    <View
                      style={[styles.legendDot, { backgroundColor: colors.accent }]}
                    />
                    <Text style={[styles.legendText, { color: colors.textSecondary }]}>
                      Tweaky
                    </Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View
                      style={[
                        styles.legendDot,
                        {
                          backgroundColor: blendHex(
                            colors.surfaceSecondary,
                            colors.textMuted,
                            isDark ? 0.35 : 0.42
                          ),
                        },
                      ]}
                    />
                    <Text style={[styles.legendText, { color: colors.textSecondary }]}>
                      Other apps
                    </Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View
                      style={[
                        styles.legendDot,
                        {
                          backgroundColor: colors.surfaceSecondary,
                          borderWidth: 1,
                          borderColor: colors.border,
                        },
                      ]}
                    />
                    <Text style={[styles.legendText, { color: colors.textSecondary }]}>
                      Free
                    </Text>
                  </View>
                </View>
              </>
            );
          })()}

          <View style={[styles.innerDivider, { backgroundColor: colors.border }]} />
          {[
            {
              label: 'Tasks, Notes & Lists',
              value: formatBytes(storageUsage.dataBytes || estimatedDataBytes),
            },
            {
              label: 'Local Backups',
              value: formatBytes(storageUsage.backupBytes),
            },
            {
              label: 'Custom Alarm Audio',
              value: formatMegabytes(storageUsage.audioBytes),
            },
            {
              label: `Photos & Videos (${totalMediaCount})`,
              value:
                storageUsage.mediaBytes > 0
                  ? `${formatMegabytes(storageUsage.mediaBytes)} old copies`
                  : 'Linked (0 MB copied)',
            },
          ].map((entry, idx) => (
            <View
              key={entry.label}
              style={[styles.storageBreakdownRow, idx > 0 && { marginTop: 8 }]}
            >
              <Text style={[styles.miniLabel, { color: colors.textSecondary }]}>
                {entry.label}
              </Text>
              <Text style={[styles.miniValue, { color: colors.text }]}>
                {entry.value}
              </Text>
            </View>
          ))}

          {storageUsage.mediaBytes > 0 && (
            <Pressable
              onPress={() => {
                hapticWarning();
                Alert.alert(
                  'Remove Old Media Copies?',
                  `Delete ${formatMegabytes(
                    storageUsage.mediaBytes
                  )} of old copied photos/videos stored inside Tweaky? Your original Gallery files will NOT be touched. Exercises referencing those old copies will need to be re-linked.`,
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Free Up Space',
                      style: 'destructive',
                      onPress: () => {
                        const freed = clearCopiedFocusMedia();
                        setStorageUsage(getStorageUsageSnapshot());
                        hapticSuccess();
                        Alert.alert(
                          'Space Freed',
                          `Removed ${formatMegabytes(freed)} of old media copies.`
                        );
                      },
                    },
                  ]
                );
              }}
              style={[
                styles.backupSecondaryBtn,
                {
                  marginTop: 12,
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '700' }}>
                Free Up {formatMegabytes(storageUsage.mediaBytes)} of Old Media Copies
              </Text>
            </Pressable>
          )}

          <View style={[styles.innerDivider, { backgroundColor: colors.border }]} />
          <View style={styles.storageFooterRow}>
            <Text style={[styles.storageTotalText, { color: colors.textMuted }]}>
              {storageUsage.totalBytes > 0
                ? `Phone total: ${formatCapacitySummary(storageUsage.totalBytes)}`
                : 'Unlimited local file store'}
            </Text>
            <Pressable
              onPress={() => {
                hapticLight();
                setStorageUsage(getStorageUsageSnapshot());
              }}
              accessibilityRole="button"
              accessibilityLabel="Refresh storage usage"
              style={[
                styles.snapActionPill,
                { backgroundColor: colors.surfaceSecondary },
              ]}
            >
              <Text style={{ color: colors.text, fontSize: 11, fontWeight: '700' }}>
                Refresh
              </Text>
            </Pressable>
          </View>
        </View>

        {/* ABOUT */}
        <Text style={[styles.sectionEyebrow, { color: colors.textMuted }]}>
          ABOUT
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.aboutTopRow}>
            <View style={styles.aboutBrandRow}>
              <Image source={APP_LOGO} style={styles.aboutLogo} />
              <View>
                <Text style={[styles.aboutTitle, { color: colors.text }]}>Tweaky</Text>
                <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
                  100% offline · Unlimited local file storage
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.versionPill,
                { backgroundColor: colors.surfaceSecondary },
              ]}
            >
              <Text style={[styles.versionText, { color: colors.text }]}>
                v{APP_VERSION}
              </Text>
            </View>
          </View>
        </View>

        {/* DANGER ZONE */}
        <Pressable
          onPress={handleResetAllData}
          style={({ pressed }) => [
            styles.resetBtn,
            {
              backgroundColor: blendHex(
                colors.surface,
                colors.danger,
                isDark ? 0.2 : 0.1
              ),
              borderColor: blendHex(
                colors.surface,
                colors.danger,
                isDark ? 0.5 : 0.32
              ),
              opacity: pressed ? 0.8 : 1,
            },
          ]}
        >
          <Text style={[styles.resetBtnText, { color: colors.danger }]}>
            Reset All Local Data
          </Text>
        </Pressable>
      </ScrollView>

      {/* Archive Manager Modal */}
      <Modal
        visible={archiveModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setArchiveModalVisible(false)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setArchiveModalVisible(false)}
          />
          <View style={[styles.sheetCard, { backgroundColor: colors.surface }]}>
            <View style={styles.handleBar} />
            <View style={styles.sheetHeaderRow}>
              <Text style={[styles.sheetTitle, { color: colors.text }]}>
                Archive Manager
              </Text>
              {(archiveTab === 'tasks' ? archivedTasks.length : archivedNotes.length) >
                0 && (
                <Pressable onPress={handleEmptyArchive} hitSlop={8}>
                  <Text
                    style={{
                      color: colors.danger,
                      fontSize: 13,
                      fontWeight: '700',
                    }}
                  >
                    Empty
                  </Text>
                </Pressable>
              )}
            </View>

            <View
              style={[
                styles.segmentBar,
                { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
              ]}
            >
              {(
                [
                  { key: 'tasks' as const, label: `Tasks (${archivedTasks.length})` },
                  { key: 'notes' as const, label: `Notes (${archivedNotes.length})` },
                ] as const
              ).map((t) => {
                const active = archiveTab === t.key;
                return (
                  <Pressable
                    key={t.key}
                    onPress={() => {
                      hapticSelection();
                      setArchiveTab(t.key);
                    }}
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
                      {t.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <FlatList
              data={archivedItems}
              keyExtractor={(item) => `${item.kind}-${item.id}`}
              style={styles.sheetList}
              showsVerticalScrollIndicator={false}
              renderItem={({ item }) => (
                <View
                  style={[
                    styles.archiveRow,
                    { backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  <Text
                    style={[styles.archiveTitle, { color: colors.text }]}
                    numberOfLines={1}
                  >
                    {item.title}
                  </Text>
                  <View style={styles.snapshotActions}>
                    <Pressable
                      onPress={() => {
                        hapticSuccess();
                        if (item.kind === 'task') {
                          archiveTask(item.id, false);
                        } else {
                          updateNote(item.id, { archived: false });
                        }
                      }}
                      style={[
                        styles.snapActionPill,
                        { backgroundColor: colors.surface },
                      ]}
                    >
                      <Text
                        style={{
                          color: colors.text,
                          fontSize: 11,
                          fontWeight: '700',
                        }}
                      >
                        Restore
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        hapticWarning();
                        if (item.kind === 'task') {
                          deleteTask(item.id);
                        } else {
                          deleteNote(item.id);
                        }
                      }}
                      style={[
                        styles.snapActionPill,
                        { backgroundColor: colors.surface },
                      ]}
                    >
                      <Text
                        style={{
                          color: colors.danger,
                          fontSize: 11,
                          fontWeight: '700',
                        }}
                      >
                        Delete
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}
              ListEmptyComponent={
                <View style={styles.sheetEmpty}>
                  <Text style={{ color: colors.textMuted, fontSize: 14 }}>
                    No archived {archiveTab}
                  </Text>
                </View>
              }
            />

            <Pressable
              onPress={() => setArchiveModalVisible(false)}
              style={[
                styles.sheetCloseBtn,
                { backgroundColor: colors.surfaceSecondary },
              ]}
            >
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>
                Done
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Task Lists Manager Modal */}
      <Modal
        visible={listsModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setListsModalVisible(false)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setListsModalVisible(false)}
          />
          <View style={[styles.sheetCard, { backgroundColor: colors.surface }]}>
            <View style={styles.handleBar} />
            <Text style={[styles.sheetTitle, { color: colors.text, marginBottom: 12 }]}>
              Task Lists
            </Text>

            <View style={styles.addListRow}>
              <TextInput
                value={newListName}
                onChangeText={setNewListName}
                placeholder="New list name..."
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.addListInput,
                  {
                    backgroundColor: colors.surfaceSecondary,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
              />
              <Pressable
                onPress={handleAddList}
                disabled={!newListName.trim()}
                style={[
                  styles.addListBtn,
                  {
                    backgroundColor: newListName.trim()
                      ? colors.accent
                      : colors.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: newListName.trim() ? colors.accentText : colors.textMuted,
                    fontSize: 13,
                    fontWeight: '700',
                  }}
                >
                  Add
                </Text>
              </Pressable>
            </View>

            <View style={styles.colorRow}>
              {TASK_COLORS.map((c) => {
                const selected = newListColor === c.hex;
                return (
                  <Pressable
                    key={c.key}
                    onPress={() => {
                      hapticSelection();
                      setNewListColor(c.hex);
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

            <FlatList
              data={lists}
              keyExtractor={(item) => item.id}
              style={styles.sheetList}
              showsVerticalScrollIndicator={false}
              renderItem={({ item }) => {
                const count = activeTasks.filter((t) => t.listId === item.id).length;
                return (
                  <View
                    style={[
                      styles.archiveRow,
                      { backgroundColor: colors.surfaceSecondary },
                    ]}
                  >
                    <View style={styles.listNameWrap}>
                      <View
                        style={[
                          styles.listDot,
                          {
                            backgroundColor:
                              item.color === '#111827' && isDark
                                ? '#6B7280'
                                : item.color,
                          },
                        ]}
                      />
                      <Text
                        style={[styles.archiveTitle, { color: colors.text }]}
                        numberOfLines={1}
                      >
                        {item.name}
                      </Text>
                    </View>
                    <View style={styles.snapshotActions}>
                      <Text
                        style={{
                          color: colors.textMuted,
                          fontSize: 12,
                          fontWeight: '600',
                          marginRight: 4,
                        }}
                      >
                        {count}
                      </Text>
                      {item.id !== 'inbox' && (
                        <Pressable
                          onPress={() => handleDeleteList(item.id, item.name)}
                          style={[
                            styles.snapActionPill,
                            { backgroundColor: colors.surface },
                          ]}
                        >
                          <Text
                            style={{
                              color: colors.danger,
                              fontSize: 11,
                              fontWeight: '700',
                            }}
                          >
                            Delete
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                );
              }}
            />

            <Pressable
              onPress={() => setListsModalVisible(false)}
              style={[
                styles.sheetCloseBtn,
                { backgroundColor: colors.surfaceSecondary },
              ]}
            >
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>
                Done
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
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: Platform.OS === 'ios' ? 40 : 32,
  },
  topBar: {
    paddingTop: 14,
    paddingBottom: 6,
  },
  heading: {
    fontSize: 30,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  sectionEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.9,
    marginTop: 20,
    marginBottom: 8,
    marginLeft: 2,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardHeaderRow: {
    marginBottom: 14,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  cardSub: {
    fontSize: 12,
    marginTop: 2,
  },
  themeGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  themeOption: {
    flex: 1,
    borderRadius: 14,
    padding: 8,
    alignItems: 'center',
  },
  previewFrame: {
    width: '100%',
    height: 68,
    borderRadius: 9,
    borderWidth: 1,
    padding: 6,
    gap: 5,
    marginBottom: 8,
  },
  previewBar: {
    width: '45%',
    height: 5,
    borderRadius: 3,
  },
  previewCard: {
    borderRadius: 5,
    padding: 5,
    gap: 3,
  },
  previewLineLg: {
    width: '78%',
    height: 3.5,
    borderRadius: 2,
  },
  previewLineMd: {
    width: '58%',
    height: 3.5,
    borderRadius: 2,
  },
  previewLineSm: {
    width: '52%',
    height: 3,
    borderRadius: 2,
  },
  previewFrameSplit: {
    width: '100%',
    height: 68,
    borderRadius: 9,
    borderWidth: 1,
    flexDirection: 'row',
    overflow: 'hidden',
    marginBottom: 8,
  },
  previewHalf: {
    flex: 1,
    padding: 5,
    gap: 5,
  },
  previewHalfBar: {
    width: '70%',
    height: 5,
    borderRadius: 3,
  },
  previewHalfCard: {
    height: 16,
    borderRadius: 4,
  },
  previewHalfCardSm: {
    height: 12,
    borderRadius: 4,
  },
  themeLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  radioOuter: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  themeOptionTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  themeOptionSub: {
    fontSize: 10,
    marginTop: 2,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 12,
  },
  statCard: {
    width: '48.4%',
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  statValue: {
    fontSize: 26,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.4,
  },
  statLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  chartHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  countPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  countPillText: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
    paddingTop: 2,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
  },
  barCountText: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  barTrack: {
    width: '100%',
    maxWidth: 28,
    height: 84,
    borderRadius: 9,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: 9,
  },
  barDayLabel: {
    fontSize: 11,
  },
  innerDivider: {
    height: 1,
    marginVertical: 14,
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 7,
  },
  miniLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  miniValue: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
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
  stackedBar: {
    flexDirection: 'row',
    height: 10,
    borderRadius: 999,
    overflow: 'hidden',
    gap: 2,
  },
  groupedCard: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  rowCopy: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  rowSub: {
    fontSize: 12,
    marginTop: 2,
  },
  rowDivider: {
    height: 1,
    marginLeft: 16,
  },
  rowBadge: {
    minWidth: 28,
    height: 26,
    borderRadius: 13,
    paddingHorizontal: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  rowActionLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  backupBtnRow: {
    marginTop: 12,
  },
  issueBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1.5,
    padding: 12,
    marginBottom: 10,
    gap: 10,
  },
  backupNote: {
    fontSize: 11,
    lineHeight: 16,
    marginTop: -6,
  },
  snapNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  snapKindPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  backupPrimaryBtn: {
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backupSecondaryRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  backupSecondaryBtn: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  snapshotsBlock: {
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    gap: 8,
  },
  miniSectionLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  snapshotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  snapshotName: {
    fontSize: 13,
    fontWeight: '600',
  },
  snapshotMeta: {
    fontSize: 11,
    marginTop: 1,
  },
  snapshotActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  snapActionPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  aboutTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  aboutBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  aboutLogo: {
    width: 38,
    height: 38,
    borderRadius: 10,
  },
  aboutTitle: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  versionPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  versionText: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  storageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  storageHeroRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: 2,
    marginBottom: 12,
    gap: 12,
  },
  storageRightCol: {
    alignItems: 'flex-end',
  },
  storageBigNum: {
    fontSize: 22,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.4,
  },
  storageCaption: {
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  storageBarTrack: {
    flexDirection: 'row',
    height: 12,
    borderRadius: 999,
    overflow: 'hidden',
  },
  storageLegendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 11,
    fontWeight: '600',
  },
  storageBreakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  storageFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  storageTotalText: {
    fontSize: 12,
    fontWeight: '600',
  },
  resetBtn: {
    marginTop: 16,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    maxHeight: '80%',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 30 : 22,
  },
  handleBar: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#9CA3AF',
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: '700',
  },
  segmentBar: {
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    gap: 4,
    marginBottom: 12,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
  },
  sheetList: {
    maxHeight: 320,
    marginBottom: 12,
  },
  archiveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    marginBottom: 8,
    gap: 10,
  },
  archiveTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  sheetEmpty: {
    alignItems: 'center',
    paddingVertical: 32,
  },
  sheetCloseBtn: {
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addListRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  addListInput: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  addListBtn: {
    height: 44,
    paddingHorizontal: 18,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  colorSwatch: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorSwatchInner: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: '#FFFFFF',
  },
  listNameWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  listDot: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
  },
});
