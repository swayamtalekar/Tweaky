import React from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { previewTune, stopPreview } from '../utils/alarmAudio';
import { hapticLight, hapticMedium } from '../utils/haptics';
import { pickAndPersistAudioFile } from '../utils/reminders';
import { ClockTimePicker } from './ClockTimePicker';

export interface AlarmConfigValue {
  hour12: number; // 1..12
  minute: number; // 0..59
  ampm: 'AM' | 'PM';
  soundName: string;
  soundUri?: string;
  vibrate?: boolean;
  gradualVolume?: boolean;
}

interface AlarmConfigPanelProps {
  value: AlarmConfigValue;
  onChange: (next: AlarmConfigValue) => void;
  baseDateMs?: number;
  taskTitle?: string;
  onDragStateChange?: (dragging: boolean) => void;
}

const DEFAULT_TUNES = ['System Default', 'Chime', 'Bell', 'Gentle'];

export function toTriggerTimestamp(cfg: AlarmConfigValue, baseDateMs?: number): number {
  const base = baseDateMs ? new Date(baseDateMs) : new Date();
  let h24 = cfg.hour12 % 12;
  if (cfg.ampm === 'PM') h24 += 12;
  const target = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate(),
    h24,
    cfg.minute,
    0,
    0
  );
  const now = new Date();
  if (target.getTime() <= now.getTime()) {
    // Guarantee alarms on today or overdue tasks always schedule for the next future occurrence
    const next = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      h24,
      cfg.minute,
      0,
      0
    );
    if (next.getTime() <= now.getTime()) {
      next.setDate(next.getDate() + 1);
    }
    return next.getTime();
  }
  return target.getTime();
}

export function fromTriggerTimestamp(ts: number): Pick<AlarmConfigValue, 'hour12' | 'minute' | 'ampm'> {
  const d = new Date(ts);
  const h24 = d.getHours();
  const ampm: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  const hour12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return {
    hour12,
    minute: d.getMinutes(),
    ampm,
  };
}

function formatAlarmPreview(ts: number): string {
  const now = new Date();
  const target = new Date(ts);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetStart = new Date(
    target.getFullYear(),
    target.getMonth(),
    target.getDate()
  ).getTime();
  const dayDiff = Math.round((targetStart - todayStart) / 86400000);

  const timeStr = target.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });

  if (dayDiff === 0) return `Rings today at ${timeStr}`;
  if (dayDiff === 1) return `Rings tomorrow at ${timeStr}`;
  return `Rings ${target.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })} at ${timeStr}`;
}

export function AlarmConfigPanel({
  value,
  onChange,
  baseDateMs,
  taskTitle,
  onDragStateChange,
}: AlarmConfigPanelProps) {
  const { colors, triggerAlarmNow } = useApp();

  const handlePickAudio = async () => {
    const picked = await pickAndPersistAudioFile();
    if (picked) {
      onChange({ ...value, soundName: picked.name, soundUri: picked.uri });
      previewTune(picked.name, picked.uri);
    }
  };

  const handleTestAlarm = () => {
    hapticMedium();
    stopPreview();
    triggerAlarmNow({
      title: taskTitle?.trim() || 'Test Alarm',
      soundName: value.soundName,
      soundUri: value.soundUri,
      vibrate: value.vibrate ?? true,
      gradualVolume: value.gradualVolume ?? true,
    });
  };

  const previewTs = toTriggerTimestamp(value, baseDateMs);
  const vibrate = value.vibrate ?? true;
  const gradualVolume = value.gradualVolume ?? true;

  return (
    <View
      style={[
        styles.panel,
        { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
      ]}
    >
      <View style={styles.previewBadge}>
        <Text style={[styles.previewText, { color: colors.text }]}>
          {formatAlarmPreview(previewTs)}
        </Text>
      </View>

      <ClockTimePicker
        value={{ hour12: value.hour12, minute: value.minute, ampm: value.ampm }}
        onChange={(nextTime) => onChange({ ...value, ...nextTime })}
        onDragStateChange={onDragStateChange}
      />

      <View style={[styles.divider, { backgroundColor: colors.border }]} />

      <View style={styles.tuneHeaderRow}>
        <Text style={[styles.sectionLabel, { color: colors.textSecondary, marginBottom: 0 }]}>
          Alarm Tune
        </Text>
        <Pressable
          onPress={() => previewTune(value.soundName, value.soundUri)}
          accessibilityRole="button"
          accessibilityLabel="Preview alarm sound"
          hitSlop={8}
        >
          <Text style={[styles.previewLink, { color: colors.text }]}>
            Preview Sound
          </Text>
        </Pressable>
      </View>
      <View style={styles.tunesRow}>
        {DEFAULT_TUNES.map((tune) => {
          const active = value.soundName === tune && !value.soundUri;
          return (
            <Pressable
              key={tune}
              onPress={() => {
                hapticLight();
                onChange({ ...value, soundName: tune, soundUri: undefined });
                previewTune(tune, undefined);
              }}
              style={[
                styles.tunePill,
                { backgroundColor: active ? colors.accent : colors.surface },
              ]}
            >
              <Text
                style={{
                  color: active ? colors.accentText : colors.text,
                  fontSize: 12,
                  fontWeight: '600',
                }}
              >
                {tune}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          onPress={handlePickAudio}
          style={[
            styles.tunePill,
            { backgroundColor: value.soundUri ? colors.accent : colors.surface },
          ]}
        >
          <Text
            style={{
              color: value.soundUri ? colors.accentText : colors.text,
              fontSize: 12,
              fontWeight: '600',
            }}
          >
            {value.soundUri ? value.soundName : 'Pick Local Audio'}
          </Text>
        </Pressable>
      </View>

      <View style={[styles.divider, { backgroundColor: colors.border }]} />

      <View style={styles.toggleRow}>
        <View style={styles.toggleCopy}>
          <Text style={[styles.toggleTitle, { color: colors.text }]}>Vibrate</Text>
          <Text style={[styles.toggleSub, { color: colors.textMuted }]}>
            Buzz when alarm triggers
          </Text>
        </View>
        <Switch
          value={vibrate}
          onValueChange={(next) => onChange({ ...value, vibrate: next })}
          trackColor={{ false: colors.border, true: colors.accent }}
        />
      </View>

      <View style={[styles.toggleRow, { marginTop: 8 }]}>
        <View style={styles.toggleCopy}>
          <Text style={[styles.toggleTitle, { color: colors.text }]}>
            Gradual Volume
          </Text>
          <Text style={[styles.toggleSub, { color: colors.textMuted }]}>
            Fade alarm sound in smoothly
          </Text>
        </View>
        <Switch
          value={gradualVolume}
          onValueChange={(next) => onChange({ ...value, gradualVolume: next })}
          trackColor={{ false: colors.border, true: colors.accent }}
        />
      </View>

      <Pressable
        onPress={handleTestAlarm}
        accessibilityRole="button"
        accessibilityLabel="Test alarm now"
        style={({ pressed }) => [
          styles.testBtn,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <Text style={[styles.testBtnText, { color: colors.text }]}>
          Test Alarm Now
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    marginTop: 10,
    marginBottom: 4,
  },
  previewBadge: {
    alignSelf: 'center',
    marginBottom: 12,
  },
  previewText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  divider: {
    height: 1,
    marginVertical: 14,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  tuneHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  previewLink: {
    fontSize: 12,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  testBtn: {
    marginTop: 14,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  testBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  tunesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tunePill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  toggleCopy: {
    flex: 1,
    marginRight: 12,
  },
  toggleTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  toggleSub: {
    fontSize: 11,
    marginTop: 1,
  },
});
