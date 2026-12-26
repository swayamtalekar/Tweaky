import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { Image } from 'react-native';
import { ExerciseItem, ExerciseVideo, MediaDimensions } from '../types/models';

const MEDIA_FOLDER = 'tick_focus_media';

export type MediaOrientation = 'portrait' | 'landscape' | 'square';

export function classifyMediaOrientation(
  width?: number,
  height?: number
): MediaOrientation | null {
  if (!width || !height || width <= 0 || height <= 0) return null;
  const ratio = width / height;
  if (ratio < 0.85) return 'portrait';
  if (ratio > 1.18) return 'landscape';
  return 'square';
}

export function formatOrientationLabel(orientation: MediaOrientation | null): string | null {
  if (!orientation) return null;
  if (orientation === 'portrait') return 'Portrait';
  if (orientation === 'landscape') return 'Landscape';
  return 'Square';
}

function probeImageDimensions(uri: string): Promise<MediaDimensions | undefined> {
  return new Promise((resolve) => {
    Image.getSize(
      uri,
      (width, height) => {
        if (width > 0 && height > 0) {
          resolve({ width, height });
        } else {
          resolve(undefined);
        }
      },
      () => resolve(undefined)
    );
  });
}

/**
 * Normalizes legacy single `videoUri` exercises and new multi `videos` array into one list.
 */
export function getExerciseVideos(exercise: ExerciseItem | null | undefined): ExerciseVideo[] {
  if (!exercise) return [];
  if (Array.isArray(exercise.videos) && exercise.videos.length > 0) {
    return exercise.videos;
  }
  if (exercise.videoUri) {
    return [{ uri: exercise.videoUri, name: exercise.videoName ?? 'Demonstration Video' }];
  }
  return [];
}

export interface PickedExerciseImage {
  uri: string;
  dimensions?: MediaDimensions;
}

/**
 * Links one or multiple photos directly from the phone without copying them
 * (zero duplicate storage in Tweaky). Uses ACTION_OPEN_DOCUMENT with
 * `copyToCacheDirectory: false` so neither document nor cache copies are created.
 */
export async function pickAndSaveExerciseImages(): Promise<PickedExerciseImage[]> {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: 'image/*',
      multiple: true,
      copyToCacheDirectory: false,
    });
    if (result.canceled || !result.assets || result.assets.length === 0) {
      return [];
    }

    const linked: PickedExerciseImage[] = [];
    for (const asset of result.assets) {
      const dimensions = await probeImageDimensions(asset.uri);
      linked.push({ uri: asset.uri, dimensions });
    }
    return linked;
  } catch (error) {
    console.warn('Failed to link exercise images:', error);
    throw error;
  }
}

/**
 * Links one or multiple local demonstration videos directly from the phone
 * without copying them (zero duplicate storage in Tweaky).
 * Uses ACTION_OPEN_DOCUMENT with `copyToCacheDirectory: false` so no hidden
 * cache copy is created. Orientation dimensions are detected automatically on load.
 */
export async function pickAndSaveExerciseVideos(): Promise<ExerciseVideo[]> {
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: 'video/*',
      multiple: true,
      copyToCacheDirectory: false,
    });
    if (result.canceled || !result.assets || result.assets.length === 0) {
      return [];
    }

    return result.assets.map((asset) => ({
      uri: asset.uri,
      name: asset.name ?? 'Demonstration Video',
    }));
  } catch (error) {
    console.warn('Failed to link exercise videos:', error);
    throw error;
  }
}

/**
 * Deletes a legacy managed local media file ONLY if it lived inside `tick_focus_media/`.
 * Never deletes user files linked from the phone's Gallery.
 */
export function deleteLocalMediaIfManaged(uri?: string): void {
  if (!uri || !uri.includes(MEDIA_FOLDER)) return;
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore cleanup failures
  }
}
