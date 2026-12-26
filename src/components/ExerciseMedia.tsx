import { useVideoPlayer, VideoView } from 'expo-video';
import React, { useEffect, useState } from 'react';
import {
  Image,
  LayoutAnimation,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useApp } from '../context/AppContext';
import { ExerciseVideo, MediaDimensions } from '../types/models';
import {
  classifyMediaOrientation,
} from '../utils/focusMedia';

interface AdaptiveExercisePhotoProps {
  uri: string;
  initialDimensions?: MediaDimensions;
  onPress?: () => void;
  onRemove?: () => void;
}

/**
 * Displays an exercise photo in its exact natural orientation (Portrait, Landscape, or Square)
 * with zero awkward cropping. Automatically detects dimensions for legacy saved images.
 */
export function AdaptiveExercisePhoto({
  uri,
  initialDimensions,
  onPress,
  onRemove,
}: AdaptiveExercisePhotoProps) {
  const { colors } = useApp();
  const [missing, setMissing] = useState(false);
  const [dims, setDims] = useState<MediaDimensions | undefined>(
    initialDimensions && initialDimensions.width > 0 && initialDimensions.height > 0
      ? initialDimensions
      : undefined
  );

  useEffect(() => {
    setMissing(false);
    if (initialDimensions && initialDimensions.width > 0 && initialDimensions.height > 0) {
      setDims(initialDimensions);
      return;
    }
    let mounted = true;
    Image.getSize(
      uri,
      (width, height) => {
        if (!mounted || width <= 0 || height <= 0) return;
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        setDims({ width, height });
      },
      () => {
        // Leave fallback aspect ratio if dimensions cannot be read
      }
    );
    return () => {
      mounted = false;
    };
  }, [uri, initialDimensions]);

  const orientation = classifyMediaOrientation(dims?.width, dims?.height);

  const rawRatio =
    dims && dims.width > 0 && dims.height > 0 ? dims.width / dims.height : 4 / 3;
  // Clamp extreme ratios so cards always stay balanced and pleasing
  const clampedRatio =
    orientation === 'portrait'
      ? Math.max(0.56, Math.min(0.84, rawRatio))
      : orientation === 'landscape'
      ? Math.max(1.2, Math.min(2.0, rawRatio))
      : Math.max(0.85, Math.min(1.18, rawRatio));

  return (
    <View
      style={[
        styles.photoCard,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
        orientation === 'portrait' && styles.portraitPhotoFrame,
      ]}
    >
      {missing ? (
        <View
          style={[
            styles.missingCard,
            { backgroundColor: colors.surfaceSecondary },
          ]}
        >
          <Text style={[styles.missingTitle, { color: colors.text }]}>
            Original photo unavailable
          </Text>
          <Text style={[styles.missingSub, { color: colors.textMuted }]}>
            It may have been deleted or moved from your phone.
          </Text>
        </View>
      ) : (
        <Pressable
          onPress={onPress}
          style={[
            styles.photoStage,
            {
              backgroundColor: colors.surfaceSecondary,
              aspectRatio: clampedRatio,
            },
          ]}
        >
          <Image
            source={{ uri }}
            style={styles.fillMedia}
            resizeMode="contain"
            onError={() => setMissing(true)}
          />
        </Pressable>
      )}

      {onRemove && (
        <View style={styles.mediaFooter}>
          <Pressable onPress={onRemove} hitSlop={8}>
            <Text style={[styles.removeText, { color: colors.danger }]}>
              Remove
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

interface AdaptiveExerciseVideoProps {
  video: ExerciseVideo;
  fallbackTitle?: string;
  onRemove?: () => void;
}

/**
 * Plays a local demonstration video in its exact natural orientation (Portrait, Landscape, or Square).
 * Dynamically reads video track dimensions so even previously uploaded portrait videos render vertically!
 */
export function AdaptiveExerciseVideo({
  video,
  fallbackTitle = 'Demonstration Video',
  onRemove,
}: AdaptiveExerciseVideoProps) {
  const { colors } = useApp();
  const [missing, setMissing] = useState(false);
  const [dims, setDims] = useState<MediaDimensions | undefined>(
    video.width && video.height && video.width > 0 && video.height > 0
      ? { width: video.width, height: video.height }
      : undefined
  );

  const player = useVideoPlayer(video.uri, (p) => {
    p.loop = true;
  });

  useEffect(() => {
    const applyTrackSize = (width?: number, height?: number) => {
      if (!width || !height || width <= 0 || height <= 0) return;
      setDims((prev) => {
        if (prev && prev.width === width && prev.height === height) return prev;
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        return { width, height };
      });
    };

    const sourceSub = player.addListener('sourceLoad', (payload) => {
      const track = payload.availableVideoTracks?.[0];
      if (track?.size) {
        applyTrackSize(track.size.width, track.size.height);
      }
    });

    const trackSub = player.addListener('videoTrackChange', (payload) => {
      const size = payload.videoTrack?.size;
      if (size) {
        applyTrackSize(size.width, size.height);
      }
    });

    const statusSub = player.addListener('statusChange', (payload) => {
      if (payload.status === 'error') {
        setMissing(true);
      } else if (payload.status === 'readyToPlay') {
        setMissing(false);
      }
    });

    return () => {
      sourceSub.remove();
      trackSub.remove();
      statusSub.remove();
    };
  }, [player]);

  const orientation = classifyMediaOrientation(dims?.width, dims?.height);

  const rawRatio =
    dims && dims.width > 0 && dims.height > 0 ? dims.width / dims.height : 16 / 9;

  // Match frame geometry cleanly to portrait, square, or landscape
  const frameStyle =
    orientation === 'portrait'
      ? {
          width: '74%' as const,
          maxWidth: 320,
          aspectRatio: Math.max(0.5, Math.min(0.84, rawRatio)),
          maxHeight: 500,
          alignSelf: 'center' as const,
        }
      : orientation === 'square'
      ? {
          width: '88%' as const,
          maxWidth: 360,
          aspectRatio: Math.max(0.85, Math.min(1.18, rawRatio)),
          alignSelf: 'center' as const,
        }
      : {
          width: '100%' as const,
          aspectRatio: Math.max(1.2, Math.min(2.0, rawRatio)),
          maxHeight: 300,
        };

  return (
    <View
      style={[
        styles.videoCard,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
      ]}
    >
      {missing ? (
        <View
          style={[
            styles.missingCard,
            { backgroundColor: colors.surfaceSecondary },
          ]}
        >
          <Text style={[styles.missingTitle, { color: colors.text }]}>
            Original video unavailable
          </Text>
          <Text style={[styles.missingSub, { color: colors.textMuted }]}>
            It may have been deleted or moved from your phone.
          </Text>
        </View>
      ) : (
        <View
          style={[
            styles.videoStage,
            {
              backgroundColor: orientation === 'portrait' ? '#090D16' : '#000000',
            },
          ]}
        >
          <View style={[styles.videoFrame, frameStyle]}>
            <VideoView
              player={player}
              style={styles.fillMedia}
              nativeControls
              contentFit="contain"
              fullscreenOptions={{ enable: true }}
            />
          </View>
        </View>
      )}

      {onRemove && (
        <View style={styles.mediaFooter}>
          <Pressable onPress={onRemove} hitSlop={8}>
            <Text style={[styles.removeText, { color: colors.danger }]}>
              Remove
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  photoCard: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  portraitPhotoFrame: {
    width: '78%',
    maxWidth: 320,
    alignSelf: 'center',
  },
  photoStage: {
    width: '100%',
    maxHeight: 460,
    overflow: 'hidden',
  },
  fillMedia: {
    width: '100%',
    height: '100%',
  },
  videoCard: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  videoStage: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoFrame: {
    overflow: 'hidden',
  },
  mediaFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  removeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  missingCard: {
    paddingVertical: 28,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  missingTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  missingSub: {
    fontSize: 12,
    textAlign: 'center',
  },
});
