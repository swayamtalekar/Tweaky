import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  LayoutAnimation,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useApp } from '../context/AppContext';
import { hapticLight, hapticSelection } from '../utils/haptics';

export interface ClockTimeValue {
  hour12: number; // 1..12
  minute: number; // 0..59
  ampm: 'AM' | 'PM';
}

interface ClockTimePickerProps {
  value: ClockTimeValue;
  onChange: (next: ClockTimeValue) => void;
  onDragStateChange?: (dragging: boolean) => void;
}

type DialMode = 'hour' | 'minute';

const DIAL_SIZE = 248;
const CENTER = DIAL_SIZE / 2;
const NUMBER_RADIUS = 96;
const BADGE_SIZE = 38;
const HAND_THICKNESS = 2.5;

const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const MINUTE_MARKS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];

/**
 * Interactive radial clock dial matching the classic Android Clock app experience.
 * Supports tapping any number or dragging smoothly around the dial in both Hour and Minute modes.
 */
export function ClockTimePicker({
  value,
  onChange,
  onDragStateChange,
}: ClockTimePickerProps) {
  const { colors, isDark } = useApp();
  const [mode, setMode] = useState<DialMode>('hour');

  const valueRef = useRef(value);
  valueRef.current = value;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onDragRef = useRef(onDragStateChange);
  onDragRef.current = onDragStateChange;

  const angleDeg = useMemo(() => {
    if (mode === 'hour') {
      return (value.hour12 % 12) * 30;
    }
    return value.minute * 6;
  }, [mode, value.hour12, value.minute]);

  const applyTouchAt = useCallback((x: number, y: number) => {
    const dx = x - CENTER;
    const dy = y - CENTER;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 14) return;

    // 0 deg at 12 o'clock, increasing clockwise
    let theta = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (theta < 0) theta += 360;

    if (modeRef.current === 'hour') {
      const snappedHour = Math.round(theta / 30) % 12;
      const hour12 = snappedHour === 0 ? 12 : snappedHour;
      if (hour12 !== valueRef.current.hour12) {
        hapticSelection();
        onChangeRef.current({ ...valueRef.current, hour12 });
      }
    } else {
      const minute = Math.round(theta / 6) % 60;
      if (minute !== valueRef.current.minute) {
        hapticSelection();
        onChangeRef.current({ ...valueRef.current, minute });
      }
    }
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        onDragRef.current?.(true);
        applyTouchAt(evt.nativeEvent.locationX, evt.nativeEvent.locationY);
      },
      onPanResponderMove: (evt) => {
        applyTouchAt(evt.nativeEvent.locationX, evt.nativeEvent.locationY);
      },
      onPanResponderRelease: () => {
        onDragRef.current?.(false);
        if (modeRef.current === 'hour') {
          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          setMode('minute');
        }
      },
      onPanResponderTerminate: () => {
        onDragRef.current?.(false);
      },
    })
  ).current;

  const switchMode = (next: DialMode) => {
    if (next === mode) return;
    hapticLight();
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setMode(next);
  };

  const dialBg = isDark ? '#1F2937' : '#FFFFFF';
  const activeBg = colors.accent;
  const activeText = colors.accentText;
  const inactiveChipBg = isDark ? '#111827' : '#E5E7EB';

  const marks = mode === 'hour' ? HOURS : MINUTE_MARKS;
  const activeAngleRad = ((angleDeg - 90) * Math.PI) / 180;
  const knobX = CENTER + NUMBER_RADIUS * Math.cos(activeAngleRad);
  const knobY = CENTER + NUMBER_RADIUS * Math.sin(activeAngleRad);

  const isExactMark = mode === 'hour' || value.minute % 5 === 0;

  return (
    <View style={styles.wrapper}>
      {/* Digital Readout + AM/PM Header */}
      <View style={styles.readoutRow}>
        <Pressable
          onPress={() => switchMode('hour')}
          style={[
            styles.timeBox,
            {
              backgroundColor: mode === 'hour' ? activeBg : inactiveChipBg,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`Select hour, currently ${value.hour12}`}
        >
          <Text
            style={[
              styles.timeText,
              { color: mode === 'hour' ? activeText : colors.text },
            ]}
          >
            {String(value.hour12).padStart(2, '0')}
          </Text>
        </Pressable>

        <Text style={[styles.colon, { color: colors.text }]}>:</Text>

        <Pressable
          onPress={() => switchMode('minute')}
          style={[
            styles.timeBox,
            {
              backgroundColor: mode === 'minute' ? activeBg : inactiveChipBg,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel={`Select minute, currently ${String(value.minute).padStart(2, '0')}`}
        >
          <Text
            style={[
              styles.timeText,
              { color: mode === 'minute' ? activeText : colors.text },
            ]}
          >
            {String(value.minute).padStart(2, '0')}
          </Text>
        </Pressable>

        <View
          style={[
            styles.ampmToggle,
            { borderColor: colors.border, backgroundColor: inactiveChipBg },
          ]}
        >
          {(['AM', 'PM'] as const).map((period) => {
            const selected = value.ampm === period;
            return (
              <Pressable
                key={period}
                onPress={() => {
                  hapticLight();
                  onChange({ ...value, ampm: period });
                }}
                style={[
                  styles.ampmBtn,
                  selected && { backgroundColor: activeBg },
                ]}
              >
                <Text
                  style={[
                    styles.ampmText,
                    { color: selected ? activeText : colors.textSecondary },
                  ]}
                >
                  {period}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <Text style={[styles.hintText, { color: colors.textMuted }]}>
        {mode === 'hour'
          ? 'Tap or drag the dial to pick hour'
          : 'Tap or drag the dial to pick minutes'}
      </Text>

      {/* Analog Radial Dial */}
      <View
        style={[
          styles.dial,
          {
            backgroundColor: dialBg,
            borderColor: colors.border,
          },
        ]}
      >
        {/* Subtle minute tick ring */}
        {Array.from({ length: 12 }).map((_, i) => {
          const deg = i * 30;
          return (
            <View
              key={`tick-${i}`}
              pointerEvents="none"
              style={[
                styles.tickAnchor,
                { transform: [{ rotate: `${deg}deg` }] },
              ]}
            >
              <View
                style={[
                  styles.tick,
                  { backgroundColor: colors.border },
                ]}
              />
            </View>
          );
        })}

        {/* Clock Hand anchored at exact center and rotated */}
        <View
          pointerEvents="none"
          style={[
            styles.handPivot,
            { transform: [{ rotate: `${angleDeg}deg` }] },
          ]}
        >
          <View
            style={[
              styles.handLine,
              { backgroundColor: activeBg },
            ]}
          />
        </View>

        {/* Selection knob circle at tip of hand */}
        <View
          pointerEvents="none"
          style={[
            styles.selectionKnob,
            {
              backgroundColor: activeBg,
              left: knobX - BADGE_SIZE / 2,
              top: knobY - BADGE_SIZE / 2,
            },
          ]}
        >
          {!isExactMark && (
            <View
              style={[
                styles.fineMinuteDot,
                { backgroundColor: activeText },
              ]}
            />
          )}
        </View>

        {/* Center Pivot Dot */}
        <View
          pointerEvents="none"
          style={[styles.centerDot, { backgroundColor: activeBg }]}
        />

        {/* Dial Numbers */}
        {marks.map((num, index) => {
          const rad = ((index * 30 - 90) * Math.PI) / 180;
          const x = CENTER + NUMBER_RADIUS * Math.cos(rad) - BADGE_SIZE / 2;
          const y = CENTER + NUMBER_RADIUS * Math.sin(rad) - BADGE_SIZE / 2;
          const isSelected =
            mode === 'hour' ? value.hour12 === num : value.minute === num;
          const displayLabel =
            mode === 'hour' ? String(num) : String(num).padStart(2, '0');

          return (
            <View
              key={`${mode}-${num}`}
              pointerEvents="none"
              style={[styles.numberBadge, { left: x, top: y }]}
            >
              <Text
                style={[
                  styles.numberText,
                  {
                    color: isSelected ? activeText : colors.text,
                    fontWeight: isSelected ? '700' : '600',
                  },
                ]}
              >
                {displayLabel}
              </Text>
            </View>
          );
        })}

        {/* Single transparent touch overlay on top so locationX/locationY are always relative to DIAL */}
        <View
          style={styles.touchLayer}
          collapsable={false}
          {...panResponder.panHandlers}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
  },
  readoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 8,
  },
  timeBox: {
    minWidth: 66,
    height: 54,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  timeText: {
    fontSize: 30,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  colon: {
    fontSize: 28,
    fontWeight: '700',
    marginHorizontal: 1,
  },
  ampmToggle: {
    marginLeft: 6,
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  ampmBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ampmText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  hintText: {
    fontSize: 11,
    fontWeight: '500',
    marginBottom: 12,
  },
  dial: {
    width: DIAL_SIZE,
    height: DIAL_SIZE,
    borderRadius: DIAL_SIZE / 2,
    borderWidth: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  tickAnchor: {
    position: 'absolute',
    left: CENTER - 1,
    top: 0,
    width: 2,
    height: DIAL_SIZE,
    alignItems: 'center',
  },
  tick: {
    width: 2,
    height: 6,
    borderRadius: 1,
    marginTop: 4,
    opacity: 0.45,
  },
  handPivot: {
    position: 'absolute',
    left: CENTER - HAND_THICKNESS / 2,
    top: CENTER - NUMBER_RADIUS,
    width: HAND_THICKNESS,
    height: NUMBER_RADIUS * 2,
    alignItems: 'center',
  },
  handLine: {
    width: HAND_THICKNESS,
    height: NUMBER_RADIUS,
    borderRadius: HAND_THICKNESS / 2,
  },
  selectionKnob: {
    position: 'absolute',
    width: BADGE_SIZE,
    height: BADGE_SIZE,
    borderRadius: BADGE_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fineMinuteDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  centerDot: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
    left: CENTER - 5,
    top: CENTER - 5,
  },
  numberBadge: {
    position: 'absolute',
    width: BADGE_SIZE,
    height: BADGE_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberText: {
    fontSize: 14,
  },
  touchLayer: {
    position: 'absolute',
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'transparent',
  },
});
