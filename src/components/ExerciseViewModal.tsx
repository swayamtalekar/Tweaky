import React, { useState } from 'react';
import {
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useApp } from '../context/AppContext';
import { ExerciseItem } from '../types/models';
import { getExerciseVideos } from '../utils/focusMedia';
import { hapticLight } from '../utils/haptics';
import {
  AdaptiveExercisePhoto,
  AdaptiveExerciseVideo,
} from './ExerciseMedia';

interface ExerciseViewModalProps {
  visible: boolean;
  exercise: ExerciseItem | null;
  dayLabel: string;
  accentColor: string;
  onClose: () => void;
}

/**
 * Distraction-free read-only exercise view shown on tap.
 * Editing happens via long-press -> Edit.
 */
export function ExerciseViewModal({
  visible,
  exercise,
  dayLabel,
  accentColor,
  onClose,
}: ExerciseViewModalProps) {
  const { colors } = useApp();
  const [fullscreenImage, setFullscreenImage] = useState<string | null>(null);

  if (!exercise) return null;

  const videos = getExerciseVideos(exercise);
  const hasMedia = exercise.imageUris.length > 0 || videos.length > 0;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={() => {
        if (fullscreenImage) {
          setFullscreenImage(null);
        } else {
          onClose();
        }
      }}
    >
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        {/* Header */}
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <View style={styles.headerMeta}>
            <View style={[styles.dot, { backgroundColor: accentColor }]} />
            <Text style={[styles.eyebrow, { color: colors.textMuted }]}>
              {dayLabel.toUpperCase()}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              hapticLight();
              onClose();
            }}
            style={[styles.closePill, { backgroundColor: colors.surfaceSecondary }]}
          >
            <Text style={{ color: colors.text, fontSize: 13, fontWeight: '700' }}>
              Close
            </Text>
          </Pressable>
        </View>

        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Exercise Title & Badges */}
          <Text style={[styles.title, { color: colors.text }]}>
            {exercise.name}
          </Text>

          <View style={styles.badgesRow}>
            <View style={[styles.typeBadge, { backgroundColor: accentColor }]}>
              <Text style={styles.typeBadgeText}>{exercise.type}</Text>
            </View>
            {exercise.setsReps ? (
              <View
                style={[
                  styles.setsBadge,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[styles.setsBadgeText, { color: colors.text }]}>
                  {exercise.setsReps}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Form Notes / Cues */}
          {exercise.notes ? (
            <View
              style={[
                styles.sectionCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
                Form Notes & Cues
              </Text>
              <Text style={[styles.notesText, { color: colors.text }]}>
                {exercise.notes}
              </Text>
            </View>
          ) : null}

          {/* Reference Photos */}
          {exercise.imageUris.length > 0 && (
            <View style={styles.mediaSection}>
              <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
                Photos ({exercise.imageUris.length})
              </Text>
              <View style={styles.photoList}>
                {exercise.imageUris.map((uri) => (
                  <AdaptiveExercisePhoto
                    key={uri}
                    uri={uri}
                    initialDimensions={exercise.imageDimensions?.[uri]}
                    onPress={() => {
                      hapticLight();
                      setFullscreenImage(uri);
                    }}
                  />
                ))}
              </View>
              <Text style={[styles.tapHint, { color: colors.textMuted }]}>
                Tap any photo to view full screen
              </Text>
            </View>
          )}

          {/* Demonstration Videos */}
          {videos.length > 0 && (
            <View style={styles.mediaSection}>
              <Text style={[styles.sectionLabel, { color: colors.textMuted }]}>
                {videos.length === 1
                  ? 'Demonstration Video'
                  : `Demonstration Videos (${videos.length})`}
              </Text>
              <View style={{ gap: 14 }}>
                {videos.map((vid, idx) => (
                  <AdaptiveExerciseVideo
                    key={vid.uri}
                    video={vid}
                    fallbackTitle={`Demonstration Video ${idx + 1}`}
                  />
                ))}
              </View>
            </View>
          )}

          {/* Gentle hint if no notes or media yet */}
          {!hasMedia && !exercise.notes && (
            <View
              style={[
                styles.emptyCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                No photos, video, or notes yet
              </Text>
              <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
                Hold this exercise card and choose Edit to add form notes,
                reference photos, or demonstration videos.
              </Text>
            </View>
          )}

          <Text style={[styles.footerHint, { color: colors.textMuted }]}>
            Hold the exercise card to edit or delete
          </Text>
        </ScrollView>

        {/* Fullscreen Photo Lightbox */}
        <Modal
          visible={!!fullscreenImage}
          transparent
          animationType="fade"
          onRequestClose={() => setFullscreenImage(null)}
        >
          <View style={styles.lightbox}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setFullscreenImage(null)}
            />
            {fullscreenImage && (
              <Image
                source={{ uri: fullscreenImage }}
                style={styles.lightboxImage}
                resizeMode="contain"
              />
            )}
            <Pressable
              onPress={() => setFullscreenImage(null)}
              style={styles.lightboxClose}
            >
              <Text style={{ color: '#111827', fontWeight: '700', fontSize: 14 }}>
                Close
              </Text>
            </Pressable>
          </View>
        </Modal>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? 18 : 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  headerMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  closePill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 40,
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.4,
    marginBottom: 12,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 20,
  },
  typeBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  typeBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  setsBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  setsBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sectionCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 20,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  notesText: {
    fontSize: 15,
    lineHeight: 23,
  },
  mediaSection: {
    marginBottom: 22,
  },
  photoList: {
    gap: 14,
  },
  tapHint: {
    fontSize: 11,
    marginTop: 8,
  },
  videoCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  videoPlayer: {
    width: '100%',
    height: 240,
    backgroundColor: '#000000',
  },
  videoCaption: {
    fontSize: 12,
    fontWeight: '600',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  emptyCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 6,
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  footerHint: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 8,
  },
  lightbox: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  lightboxImage: {
    width: '100%',
    height: '80%',
  },
  lightboxClose: {
    position: 'absolute',
    bottom: 40,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 999,
  },
});
