import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useApp } from '../context/AppContext';
import { hapticLight, hapticSelection, hapticSuccess } from '../utils/haptics';

const SCREEN_WIDTH = Dimensions.get('window').width;
const TRACK_HORIZONTAL_MARGIN = 28;
const TRACK_WIDTH = Math.min(360, SCREEN_WIDTH - TRACK_HORIZONTAL_MARGIN * 2);
const TRACK_HEIGHT = 68;
const KNOB_SIZE = 56;
const KNOB_PADDING = (TRACK_HEIGHT - KNOB_SIZE) / 2;
const MAX_SLIDE_X = TRACK_WIDTH - KNOB_SIZE - KNOB_PADDING * 2;
const DISMISS_THRESHOLD = MAX_SLIDE_X * 0.78;

function SonarWave({
  anim,
  baseSize,
}: {
  anim: Animated.Value;
  baseSize: number;
}) {
  const scale = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.85, 1.95],
  });
  const opacity = anim.interpolate({
    inputRange: [0, 0.15, 1],
    outputRange: [0, 0.35, 0],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.sonarWave,
        {
          width: baseSize,
          height: baseSize,
          borderRadius: baseSize / 2,
          opacity,
          transform: [{ scale }],
        },
      ]}
    />
  );
}

export function AlarmRingingModal() {
  const { ringingAlarm, dismissRingingAlarm, snoozeRingingAlarm } = useApp();
  const [now, setNow] = useState(() => new Date());

  // Staggered sonar wave rings
  const wave1 = useRef(new Animated.Value(0)).current;
  const wave2 = useRef(new Animated.Value(0)).current;
  const wave3 = useRef(new Animated.Value(0)).current;

  // Breathing core sphere, orbiting dot, colon blink, entrance fade
  const breathe = useRef(new Animated.Value(1)).current;
  const orbit = useRef(new Animated.Value(0)).current;
  const dotPulse = useRef(new Animated.Value(0.4)).current;
  const fadeIn = useRef(new Animated.Value(0)).current;

  // Slide-to-dismiss gesture state
  const slideX = useRef(new Animated.Value(0)).current;
  const passedMidRef = useRef(false);
  const dismissRef = useRef(dismissRingingAlarm);
  dismissRef.current = dismissRingingAlarm;

  useEffect(() => {
    if (!ringingAlarm) {
      fadeIn.setValue(0);
      slideX.setValue(0);
      return;
    }

    setNow(new Date());
    const clockTimer = setInterval(() => setNow(new Date()), 1000);

    Animated.timing(fadeIn, {
      toValue: 1,
      duration: 320,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();

    const makeWave = (val: Animated.Value, delayMs: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delayMs),
          Animated.timing(val, {
            toValue: 1,
            duration: 2600,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(val, {
            toValue: 0,
            duration: 0,
            useNativeDriver: true,
          }),
        ])
      );

    wave1.setValue(0);
    wave2.setValue(0);
    wave3.setValue(0);
    const w1 = makeWave(wave1, 0);
    const w2 = makeWave(wave2, 860);
    const w3 = makeWave(wave3, 1720);

    const breatheLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, {
          toValue: 1.055,
          duration: 1100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(breathe, {
          toValue: 1,
          duration: 1100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    orbit.setValue(0);
    const orbitLoop = Animated.loop(
      Animated.timing(orbit, {
        toValue: 1,
        duration: 4200,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const dotLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(dotPulse, {
          toValue: 1,
          duration: 500,
          useNativeDriver: true,
        }),
        Animated.timing(dotPulse, {
          toValue: 0.25,
          duration: 500,
          useNativeDriver: true,
        }),
      ])
    );

    w1.start();
    w2.start();
    w3.start();
    breatheLoop.start();
    orbitLoop.start();
    dotLoop.start();

    return () => {
      clearInterval(clockTimer);
      w1.stop();
      w2.stop();
      w3.stop();
      breatheLoop.stop();
      orbitLoop.stop();
      dotLoop.stop();
    };
  }, [ringingAlarm, wave1, wave2, wave3, breathe, orbit, dotPulse, fadeIn, slideX]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_evt, gs) => Math.abs(gs.dx) > 3,
      onPanResponderGrant: () => {
        passedMidRef.current = false;
        hapticLight();
      },
      onPanResponderMove: (_evt, gs) => {
        const clamped = Math.max(0, Math.min(MAX_SLIDE_X, gs.dx));
        slideX.setValue(clamped);
        if (!passedMidRef.current && clamped >= MAX_SLIDE_X * 0.5) {
          passedMidRef.current = true;
          hapticSelection();
        }
      },
      onPanResponderRelease: (_evt, gs) => {
        const clamped = Math.max(0, Math.min(MAX_SLIDE_X, gs.dx));
        if (clamped >= DISMISS_THRESHOLD || gs.vx > 0.9) {
          hapticSuccess();
          Animated.timing(slideX, {
            toValue: MAX_SLIDE_X,
            duration: 130,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }).start(() => {
            slideX.setValue(0);
            dismissRef.current();
          });
        } else {
          Animated.spring(slideX, {
            toValue: 0,
            damping: 20,
            stiffness: 260,
            useNativeDriver: true,
          }).start();
        }
      },
    })
  ).current;

  if (!ringingAlarm) return null;

  const h24 = now.getHours();
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const mins = String(now.getMinutes()).padStart(2, '0');
  const secs = String(now.getSeconds()).padStart(2, '0');
  const dateLabel = now.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const orbitRotate = orbit.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const labelOpacity = slideX.interpolate({
    inputRange: [0, MAX_SLIDE_X * 0.55],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  const knobScale = slideX.interpolate({
    inputRange: [0, MAX_SLIDE_X],
    outputRange: [1, 0.92],
    extrapolate: 'clamp',
  });

  return (
    <Modal
      visible={!!ringingAlarm}
      animationType="none"
      statusBarTranslucent
      onRequestClose={() => {}}
    >
      <Animated.View style={[styles.container, { opacity: fadeIn }]}>
        {/* Top Eyebrow Status Pill */}
        <View style={styles.topSection}>
          <View style={styles.alarmPill}>
            <Animated.View style={[styles.liveDot, { opacity: dotPulse }]} />
            <Text style={styles.badge}>ALARM</Text>
          </View>
          <Text style={styles.dateText}>{dateLabel}</Text>
        </View>

        {/* Central Sonar & Orbiting Clock Sphere */}
        <View style={styles.clockStage}>
          <SonarWave anim={wave1} baseSize={196} />
          <SonarWave anim={wave2} baseSize={196} />
          <SonarWave anim={wave3} baseSize={196} />

          {/* Orbiting Sweep Ring */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.orbitRing,
              { transform: [{ rotate: orbitRotate }] },
            ]}
          >
            <View style={styles.orbitDot} />
          </Animated.View>

          {/* Breathing Main Sphere */}
          <Animated.View
            style={[
              styles.clockCore,
              { transform: [{ scale: breathe }] },
            ]}
          >
            <View style={styles.timeRow}>
              <Text style={styles.hourMinText}>
                {String(h12).padStart(2, '0')}
              </Text>
              <Animated.Text style={[styles.colonText, { opacity: dotPulse }]}>
                :
              </Animated.Text>
              <Text style={styles.hourMinText}>{mins}</Text>
            </View>
            <View style={styles.subTimeRow}>
              <Text style={styles.ampmText}>{ampm}</Text>
              <Text style={styles.secDivider}>·</Text>
              <Text style={styles.secText}>{secs}s</Text>
            </View>
          </Animated.View>
        </View>

        {/* Alarm Task Title & Tune Meta */}
        <View style={styles.infoSection}>
          <Text style={styles.title} numberOfLines={3}>
            {ringingAlarm.title || 'Tweaky Alarm'}
          </Text>
          <View style={styles.metaPill}>
            <Text style={styles.tuneText}>
              {ringingAlarm.soundName ?? 'System Default'}
              {ringingAlarm.gradualVolume ? '  ·  Gradual Volume' : ''}
            </Text>
          </View>
        </View>

        {/* Bottom Controls: Snooze + Slide-to-Dismiss */}
        <View style={styles.controls}>
          <Pressable
            onPress={() => {
              hapticLight();
              snoozeRingingAlarm(10);
            }}
            accessibilityRole="button"
            accessibilityLabel="Snooze alarm for 10 minutes"
            style={({ pressed }) => [
              styles.snoozeBtn,
              {
                opacity: pressed ? 0.8 : 1,
                transform: [{ scale: pressed ? 0.97 : 1 }],
              },
            ]}
          >
            <Text style={styles.snoozeText}>Snooze 10 min</Text>
          </Pressable>

          {/* Authentic Phone Alarm Slide-to-Dismiss Track */}
          <View style={styles.slideTrack}>
            <Animated.View
              pointerEvents="none"
              style={[styles.slideLabelWrap, { opacity: labelOpacity }]}
            >
              <Text style={styles.slideLabel}>Slide to dismiss</Text>
              <Text style={styles.slideChevrons}>› › ›</Text>
            </Animated.View>

            <Animated.View
              {...panResponder.panHandlers}
              accessible
              accessibilityRole="button"
              accessibilityLabel="Slide to dismiss alarm"
              style={[
                styles.slideKnob,
                {
                  transform: [{ translateX: slideX }, { scale: knobScale }],
                },
              ]}
            >
              <View style={styles.knobStopSquare} />
            </Animated.View>
          </View>
        </View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#05070D',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 64,
    paddingBottom: 46,
    paddingHorizontal: TRACK_HORIZONTAL_MARGIN,
  },
  topSection: {
    alignItems: 'center',
    gap: 10,
  },
  alarmPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#F87171',
  },
  badge: {
    color: '#F9FAFB',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2.6,
  },
  dateText: {
    color: '#9CA3AF',
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  clockStage: {
    width: 280,
    height: 280,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sonarWave: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  orbitRing: {
    position: 'absolute',
    width: 232,
    height: 232,
    borderRadius: 116,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
  },
  orbitDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
    marginTop: -5,
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 8,
  },
  clockCore: {
    width: 196,
    height: 196,
    borderRadius: 98,
    backgroundColor: '#0F172A',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 12,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hourMinText: {
    color: '#FFFFFF',
    fontSize: 44,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: -1,
  },
  colonText: {
    color: '#FFFFFF',
    fontSize: 38,
    fontWeight: '700',
    marginHorizontal: 2,
    marginTop: -4,
  },
  subTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  ampmText: {
    color: '#E5E7EB',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  secDivider: {
    color: '#6B7280',
    fontSize: 13,
  },
  secText: {
    color: '#9CA3AF',
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  infoSection: {
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 10,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  metaPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  tuneText: {
    color: '#D1D5DB',
    fontSize: 12,
    fontWeight: '600',
  },
  controls: {
    width: TRACK_WIDTH,
    alignItems: 'center',
    gap: 16,
  },
  snoozeBtn: {
    paddingHorizontal: 28,
    height: 48,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  snoozeText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  slideTrack: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    justifyContent: 'center',
    padding: KNOB_PADDING,
    position: 'relative',
  },
  slideLabelWrap: {
    position: 'absolute',
    left: KNOB_SIZE + 14,
    right: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  slideLabel: {
    color: '#E5E7EB',
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  slideChevrons: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 2,
  },
  slideKnob: {
    width: KNOB_SIZE,
    height: KNOB_SIZE,
    borderRadius: KNOB_SIZE / 2,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
  },
  knobStopSquare: {
    width: 16,
    height: 16,
    borderRadius: 4,
    backgroundColor: '#111827',
  },
});
