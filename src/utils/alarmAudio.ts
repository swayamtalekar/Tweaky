import {
  AudioPlayer,
  AudioSource,
  createAudioPlayer,
  setAudioModeAsync,
} from 'expo-audio';
import { Vibration } from 'react-native';

const CHIME_SOUND = require('../../assets/sounds/chime.wav');
const BELL_SOUND = require('../../assets/sounds/bell.wav');
const GENTLE_SOUND = require('../../assets/sounds/gentle.wav');

const TUNE_SOURCES: Record<string, number> = {
  'System Default': CHIME_SOUND,
  Chime: CHIME_SOUND,
  Bell: BELL_SOUND,
  Gentle: GENTLE_SOUND,
};

let activePlayer: AudioPlayer | null = null;
let previewPlayer: AudioPlayer | null = null;
let previewStopTimer: ReturnType<typeof setTimeout> | null = null;
let rampInterval: ReturnType<typeof setInterval> | null = null;
let isVibrating = false;
let previewGeneration = 0;
let alarmGeneration = 0;

function resolveSource(soundName?: string, soundUri?: string): AudioSource {
  if (soundUri) {
    return { uri: soundUri };
  }
  return TUNE_SOURCES[soundName ?? 'System Default'] ?? CHIME_SOUND;
}

async function ensureAudioMode(): Promise<void> {
  try {
    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    });
  } catch (error) {
    console.warn('Failed to set audio mode:', error);
  }
}

export function stopPreview(): void {
  previewGeneration += 1;
  if (previewStopTimer) {
    clearTimeout(previewStopTimer);
    previewStopTimer = null;
  }
  if (previewPlayer) {
    try {
      previewPlayer.pause();
      previewPlayer.remove();
    } catch {
      // Ignore cleanup errors
    }
    previewPlayer = null;
  }
}

/**
 * Plays a short preview of the selected built-in or user-picked alarm tune.
 */
export async function previewTune(soundName?: string, soundUri?: string): Promise<void> {
  stopPreview();
  const gen = previewGeneration;
  try {
    await ensureAudioMode();
    if (gen !== previewGeneration) return;
    const player = createAudioPlayer(resolveSource(soundName, soundUri));
    player.loop = false;
    player.volume = 0.85;
    player.play();
    previewPlayer = player;
    previewStopTimer = setTimeout(() => {
      if (gen === previewGeneration) stopPreview();
    }, 3500);
  } catch (error) {
    console.warn('Failed to preview alarm tune:', error);
  }
}

/**
 * Distinct, loud notification chime + strong multi-pulse vibration for continuous
 * interval reminders (unmistakable without turning into a full looping alarm).
 */
export async function playIntervalAlert(): Promise<void> {
  stopPreview();
  const gen = previewGeneration;
  try {
    // Always trigger crisp multi-pulse vibration by default for interval alerts
    Vibration.vibrate([0, 450, 180, 450, 180, 650], false);
  } catch {
    // Ignore on devices without vibration motor
  }

  try {
    await ensureAudioMode();
    if (gen !== previewGeneration) return;
    const player = createAudioPlayer(BELL_SOUND);
    player.loop = false;
    player.volume = 1.0;
    player.play();
    previewPlayer = player;

    // Play a second crisp bell ring so it's impossible to miss
    previewStopTimer = setTimeout(() => {
      if (gen !== previewGeneration) return;
      try {
        if (previewPlayer === player) {
          player.seekTo(0);
          player.play();
        }
      } catch {
        // Ignore if player disposed
      }
      previewStopTimer = setTimeout(() => {
        if (gen === previewGeneration) stopPreview();
      }, 1700);
    }, 1500);
  } catch (error) {
    console.warn('Failed to play interval alert sound:', error);
  }
}

export interface RingOptions {
  soundName?: string;
  soundUri?: string;
  vibrate?: boolean;
  gradualVolume?: boolean;
}

/**
 * Starts looping alarm audio, optional gradual volume ramp, and optional vibration.
 */
export async function startRingingAlarm(options: RingOptions): Promise<void> {
  stopPreview();
  stopRingingAlarm();
  const gen = alarmGeneration;

  if (options.vibrate !== false) {
    try {
      Vibration.vibrate([0, 500, 350, 500], true);
      isVibrating = true;
    } catch {
      // Ignore if vibration unavailable
    }
  }

  try {
    await ensureAudioMode();
    if (gen !== alarmGeneration) return;
    const player = createAudioPlayer(resolveSource(options.soundName, options.soundUri));
    player.loop = true;

    const useGradual = options.gradualVolume ?? false;
    let currentVol = useGradual ? 0.15 : 1.0;
    player.volume = currentVol;
    player.play();
    activePlayer = player;

    if (useGradual) {
      rampInterval = setInterval(() => {
        if (gen !== alarmGeneration || !activePlayer) return;
        currentVol = Math.min(1.0, currentVol + 0.1);
        try {
          activePlayer.volume = currentVol;
        } catch {
          // Ignore if player disposed
        }
        if (currentVol >= 1.0 && rampInterval) {
          clearInterval(rampInterval);
          rampInterval = null;
        }
      }, 900);
    }
  } catch (error) {
    console.warn('Failed to play alarm audio:', error);
  }
}

/**
 * Stops ringing alarm audio, clears volume ramp timer, and cancels vibration.
 */
export function stopRingingAlarm(): void {
  alarmGeneration += 1;
  if (rampInterval) {
    clearInterval(rampInterval);
    rampInterval = null;
  }
  if (activePlayer) {
    try {
      activePlayer.pause();
      activePlayer.remove();
    } catch {
      // Ignore cleanup errors
    }
    activePlayer = null;
  }
  if (isVibrating) {
    try {
      Vibration.cancel();
    } catch {
      // Ignore
    }
    isVibrating = false;
  }
}
