import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useApp } from '../context/AppContext';
import { Task } from '../types/models';
import { hapticLight, hapticMedium, hapticSelection, hapticWarning } from '../utils/haptics';

const PIN_ICON = require('../../assets/icons/pin.png');

interface TaskRowProps {
  task: Task;
  selectionMode?: boolean;
  selected?: boolean;
  onSelectToggle?: (id: string) => void;
  onPressDetail?: (task: Task) => void;
}

function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(17, 24, 39, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Mixes two hex colors into a fully opaque hex string so Android elevation shadows
 * never bleed through translucent card backgrounds.
 */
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

export function TaskRow({
  task,
  selectionMode = false,
  selected = false,
  onSelectToggle,
  onPressDetail,
}: TaskRowProps) {
  const {
    colors,
    isDark,
    reminders,
    togglePinTask,
    duplicateTask,
    archiveTask,
    deleteTask,
    reorderTask,
  } = useApp();

  const [actionsVisible, setActionsVisible] = useState(false);
  const sheetY = useRef(new Animated.Value(360)).current;

  const activeAlarm = reminders.find(
    (r) => r.taskId === task.id && r.enabled && r.type === 'alarm'
  );

  const hasCustomColor = Boolean(task.color);
  const isNeutralColor = !task.color || task.color.toLowerCase() === '#111827';
  // Use task's assigned color, falling back to neutral accent
  const accentColor = task.color ?? (isDark ? '#60A5FA' : '#111827');
  // Keep default/slate cards crisp white (surface); tint only vibrant custom colors
  const cardBg = isNeutralColor
    ? colors.surface
    : blendHex(colors.surface, accentColor, isDark ? 0.2 : 0.1);
  const cardBorder = selected
    ? accentColor
    : isNeutralColor
    ? colors.border
    : blendHex(colors.surface, accentColor, isDark ? 0.52 : 0.36);
  const priorityColor =
    task.priority === 'high'
      ? colors.danger
      : task.priority === 'medium'
      ? colors.warning
      : colors.textMuted;

  const completedSubtasks = task.subtasks.filter((s) => s.completed).length;

  const openActions = () => {
    setActionsVisible(true);
    sheetY.setValue(360);
    Animated.spring(sheetY, {
      toValue: 0,
      useNativeDriver: true,
      damping: 26,
      stiffness: 280,
      mass: 0.9,
    }).start();
  };

  const closeActions = (afterClose?: () => void) => {
    Animated.timing(sheetY, {
      toValue: 400,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      setActionsVisible(false);
      afterClose?.();
    });
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_evt, gs) => gs.dy > 4,
      onPanResponderMove: (_evt, gs) => {
        if (gs.dy > 0) sheetY.setValue(gs.dy);
      },
      onPanResponderRelease: (_evt, gs) => {
        if (gs.dy > 70 || gs.vy > 0.7) {
          closeActions();
        } else {
          Animated.spring(sheetY, {
            toValue: 0,
            useNativeDriver: true,
            damping: 22,
            stiffness: 260,
          }).start();
        }
      },
    })
  ).current;

  useEffect(() => {
    if (selectionMode && actionsVisible) {
      setActionsVisible(false);
    }
  }, [selectionMode, actionsVisible]);

  const handlePress = () => {
    if (selectionMode && onSelectToggle) {
      hapticSelection();
      onSelectToggle(task.id);
    } else {
      hapticLight();
      onPressDetail?.(task);
    }
  };

  const handleLongPress = () => {
    if (selectionMode) {
      hapticSelection();
      onSelectToggle?.(task.id);
    } else {
      hapticMedium();
      openActions();
    }
  };

  const dueLabel = task.dueDate
    ? new Date(task.dueDate).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      })
    : null;

  const alarmLabel = activeAlarm
    ? new Date(activeAlarm.snoozedUntil ?? activeAlarm.triggerAt).toLocaleTimeString(
        undefined,
        { hour: 'numeric', minute: '2-digit' }
      )
    : null;

  return (
    <>
      <Pressable
        onPress={handlePress}
        onLongPress={handleLongPress}
        delayLongPress={280}
        style={({ pressed }) => [
          styles.card,
          {
            backgroundColor: cardBg,
            borderColor: cardBorder,
            borderWidth: selected || !isNeutralColor ? 1.5 : 1,
            opacity: pressed ? 0.94 : 1,
            transform: [{ scale: pressed ? 0.985 : 1 }],
          },
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${task.title}. Hold for task options.`}
      >
        {/* Left Color Classification Accent Rail */}
        <View style={[styles.colorRail, { backgroundColor: accentColor }]} />

        {/* Bulk selection indicator only in Select mode */}
        {selectionMode && (
          <View
            style={[
              styles.selectCircle,
              {
                borderColor: selected ? accentColor : colors.textMuted,
                backgroundColor: selected ? accentColor : 'transparent',
              },
            ]}
          >
            {selected && <View style={styles.selectInnerDot} />}
          </View>
        )}

        <View style={styles.body}>
          {/* Title + Pin / Priority Row */}
          <View style={styles.topRow}>
            <View style={styles.titleWrap}>
              {task.pinned && (
                <Image
                  source={PIN_ICON}
                  style={[styles.pinIcon, { tintColor: accentColor }]}
                />
              )}
              <Text
                style={[styles.title, { color: colors.text }]}
                numberOfLines={2}
              >
                {task.title}
              </Text>
            </View>

            <View
              style={[
                styles.priorityBadge,
                { backgroundColor: withAlpha(priorityColor, isDark ? 0.22 : 0.12) },
              ]}
            >
              <View style={[styles.priorityDot, { backgroundColor: priorityColor }]} />
              <Text style={[styles.priorityText, { color: priorityColor }]}>
                {task.priority === 'high'
                  ? 'HIGH'
                  : task.priority === 'medium'
                  ? 'MED'
                  : 'LOW'}
              </Text>
            </View>
          </View>

          {/* Rich Metadata Pills */}
          {(dueLabel ||
            alarmLabel ||
            task.effort ||
            task.estimatedMinutes ||
            task.category ||
            task.tags.length > 0 ||
            task.subtasks.length > 0) && (
            <View style={styles.metaRow}>
              {dueLabel && (
                <View
                  style={[
                    styles.metaBadge,
                    { backgroundColor: withAlpha(accentColor, isDark ? 0.2 : 0.09) },
                  ]}
                >
                  <Text style={[styles.metaBadgeText, { color: accentColor }]}>
                    {dueLabel}
                  </Text>
                </View>
              )}
              {alarmLabel && (
                <View
                  style={[
                    styles.metaBadge,
                    { backgroundColor: colors.accent },
                  ]}
                >
                  <Text style={[styles.metaBadgeText, { color: colors.accentText }]}>
                    Alarm {alarmLabel}
                  </Text>
                </View>
              )}
              {(task.effort || task.estimatedMinutes) && (
                <View
                  style={[
                    styles.metaBadge,
                    { backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  <Text style={[styles.metaBadgeText, { color: colors.textSecondary }]}>
                    {[
                      task.effort ? task.effort : null,
                      task.estimatedMinutes ? `${task.estimatedMinutes}m` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
              )}
              {task.category && (
                <View
                  style={[
                    styles.metaBadge,
                    { backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  <Text style={[styles.metaBadgeText, { color: colors.textSecondary }]}>
                    @{task.category}
                  </Text>
                </View>
              )}
              {task.tags.slice(0, 2).map((tag) => (
                <Text key={tag} style={[styles.tagText, { color: colors.textMuted }]}>
                  #{tag}
                </Text>
              ))}
              {task.subtasks.length > 0 && (
                <View
                  style={[
                    styles.metaBadge,
                    { backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  <Text style={[styles.metaBadgeText, { color: colors.textSecondary }]}>
                    {completedSubtasks}/{task.subtasks.length} steps
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>
      </Pressable>

      {/* Hold-for-Actions Bottom Sheet */}
      <Modal
        visible={actionsVisible}
        transparent
        animationType="fade"
        onRequestClose={() => closeActions()}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => closeActions()}
          />
          <Animated.View
            style={[
              styles.sheet,
              {
                backgroundColor: colors.surface,
                transform: [{ translateY: sheetY }],
              },
            ]}
          >
            <View {...panResponder.panHandlers} style={styles.dragZone}>
              <View style={styles.handleBar} />
              <View style={styles.sheetHeaderRow}>
                <View style={[styles.sheetColorDot, { backgroundColor: accentColor }]} />
                <Text
                  style={[styles.sheetTitle, { color: colors.text }]}
                  numberOfLines={2}
                >
                  {task.title}
                </Text>
              </View>
            </View>

            <View style={styles.actionGrid}>
              <Pressable
                onPress={() => {
                  hapticLight();
                  closeActions(() => onPressDetail?.(task));
                }}
                style={[styles.actionBtn, { backgroundColor: colors.surfaceSecondary }]}
              >
                <Text style={[styles.actionText, { color: colors.text }]}>
                  Edit Task
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticLight();
                  closeActions(() => togglePinTask(task.id));
                }}
                style={[styles.actionBtn, { backgroundColor: colors.surfaceSecondary }]}
              >
                <Text style={[styles.actionText, { color: colors.text }]}>
                  {task.pinned ? 'Unpin Task' : 'Pin Task'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticLight();
                  closeActions(() => reorderTask(task.id, 'up'));
                }}
                style={[styles.actionBtn, { backgroundColor: colors.surfaceSecondary }]}
              >
                <Text style={[styles.actionText, { color: colors.text }]}>
                  Move Up
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticLight();
                  closeActions(() => reorderTask(task.id, 'down'));
                }}
                style={[styles.actionBtn, { backgroundColor: colors.surfaceSecondary }]}
              >
                <Text style={[styles.actionText, { color: colors.text }]}>
                  Move Down
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticLight();
                  closeActions(() => duplicateTask(task.id));
                }}
                style={[styles.actionBtn, { backgroundColor: colors.surfaceSecondary }]}
              >
                <Text style={[styles.actionText, { color: colors.text }]}>
                  Duplicate
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticLight();
                  closeActions(() => archiveTask(task.id, !task.archived));
                }}
                style={[styles.actionBtn, { backgroundColor: colors.surfaceSecondary }]}
              >
                <Text style={[styles.actionText, { color: colors.text }]}>
                  {task.archived ? 'Unarchive' : 'Archive'}
                </Text>
              </Pressable>
            </View>

            <Pressable
              onPress={() => {
                hapticWarning();
                closeActions(() => deleteTask(task.id));
              }}
              style={[
                styles.deleteBtn,
                { backgroundColor: withAlpha(colors.danger, isDark ? 0.2 : 0.1) },
              ]}
            >
              <Text style={[styles.deleteBtnText, { color: colors.danger }]}>
                {task.archived ? 'Delete Permanently' : 'Delete Task'}
              </Text>
            </Pressable>
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  colorRail: {
    width: 10,
  },
  selectCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignSelf: 'center',
    marginLeft: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectInnerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
  },
  body: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  titleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pinIcon: {
    width: 14,
    height: 14,
  },
  title: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
    lineHeight: 21,
  },
  priorityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  priorityDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  priorityText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
  },
  metaBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  metaBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  tagText: {
    fontSize: 11,
    fontWeight: '600',
    paddingHorizontal: 2,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 24,
  },
  dragZone: {
    paddingTop: 4,
    paddingBottom: 14,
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
    gap: 10,
  },
  sheetColorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  sheetTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
  },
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
  actionText: {
    fontSize: 14,
    fontWeight: '600',
  },
  deleteBtn: {
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
