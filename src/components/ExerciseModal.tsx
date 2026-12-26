import React, { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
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
  ExerciseItem,
  ExerciseType,
  ExerciseVideo,
  MediaDimensions,
} from '../types/models';
import {
  deleteLocalMediaIfManaged,
  getExerciseVideos,
  pickAndSaveExerciseImages,
  pickAndSaveExerciseVideos,
} from '../utils/focusMedia';
import {
  hapticLight,
  hapticSelection,
  hapticSuccess,
  hapticWarning,
} from '../utils/haptics';
import {
  AdaptiveExercisePhoto,
  AdaptiveExerciseVideo,
} from './ExerciseMedia';

const PLUS_ICON = require('../../assets/icons/plus.png');

export type ExerciseModalTab = 'overview' | 'photos' | 'video';

interface ExerciseModalProps {
  visible: boolean;
  exercise: ExerciseItem | null;
  dayLabel: string;
  accentColor: string;
  initialTab?: ExerciseModalTab;
  onSave: (data: Omit<ExerciseItem, 'id' | 'createdAt'>) => void;
  onDelete?: () => void;
  onClose: () => void;
}

const EXERCISE_TYPES: ExerciseType[] = [
  'Strength',
  'Cardio',
  'Mobility',
  'Core',
  'Warm-up',
];

export function ExerciseModal({
  visible,
  exercise,
  dayLabel,
  accentColor,
  initialTab = 'overview',
  onSave,
  onDelete,
  onClose,
}: ExerciseModalProps) {
  const { colors } = useApp();

  const [tab, setTab] = useState<ExerciseModalTab>(initialTab);
  const [name, setName] = useState('');
  const [type, setType] = useState<ExerciseType>('Strength');
  const [setsReps, setSetsReps] = useState('');
  const [notes, setNotes] = useState('');
  const [imageUris, setImageUris] = useState<string[]>([]);
  const [imageDimensions, setImageDimensions] = useState<
    Record<string, MediaDimensions>
  >({});
  const [videos, setVideos] = useState<ExerciseVideo[]>([]);
  const [fullscreenImage, setFullscreenImage] = useState<string | null>(null);
  const [pickingMedia, setPickingMedia] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setTab(initialTab);
    setName(exercise?.name ?? '');
    setType(exercise?.type ?? 'Strength');
    setSetsReps(exercise?.setsReps ?? '');
    setNotes(exercise?.notes ?? '');
    setImageUris(exercise?.imageUris ?? []);
    setImageDimensions(exercise?.imageDimensions ?? {});
    setVideos(getExerciseVideos(exercise));
    setFullscreenImage(null);
  }, [visible, exercise, initialTab]);

  const handlePickPhotos = async () => {
    setPickingMedia(true);
    try {
      const picked = await pickAndSaveExerciseImages();
      if (picked.length === 0) return;
      hapticSuccess();
      setImageUris((prev) => [...prev, ...picked.map((p) => p.uri)]);
      setImageDimensions((prev) => {
        const next = { ...prev };
        for (const item of picked) {
          if (item.dimensions) {
            next[item.uri] = item.dimensions;
          }
        }
        return next;
      });
    } catch {
      Alert.alert('Photo Error', 'Could not load images from device.');
    } finally {
      setPickingMedia(false);
    }
  };

  const handleRemovePhoto = (uri: string) => {
    hapticWarning();
    setImageUris((prev) => prev.filter((item) => item !== uri));
    setImageDimensions((prev) => {
      const next = { ...prev };
      delete next[uri];
      return next;
    });
    if (!exercise?.imageUris.includes(uri)) {
      deleteLocalMediaIfManaged(uri);
    }
  };

  const handlePickVideos = async () => {
    setPickingMedia(true);
    try {
      const pickedVideos = await pickAndSaveExerciseVideos();
      if (pickedVideos.length === 0) return;
      hapticSuccess();
      setVideos((prev) => [...prev, ...pickedVideos]);
    } catch {
      Alert.alert('Video Error', 'Could not load videos from device.');
    } finally {
      setPickingMedia(false);
    }
  };

  const handleRemoveVideo = (uri: string) => {
    hapticWarning();
    setVideos((prev) => prev.filter((v) => v.uri !== uri));
    const existed = getExerciseVideos(exercise).some((v) => v.uri === uri);
    if (!existed) {
      deleteLocalMediaIfManaged(uri);
    }
  };

  const handleSave = () => {
    const cleanName = name.trim();
    if (!cleanName) return;
    hapticSuccess();
    onSave({
      name: cleanName,
      type,
      setsReps: setsReps.trim() || undefined,
      notes: notes.trim() || undefined,
      imageUris,
      imageDimensions,
      videos,
      videoUri: undefined,
      videoName: undefined,
    });
    onClose();
  };

  const canSave = name.trim().length > 0;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={[styles.container, { backgroundColor: colors.background }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Header */}
        <View style={[styles.header, { borderBottomColor: colors.border }]}>
          <View style={styles.headerTitleWrap}>
            <View style={[styles.dot, { backgroundColor: accentColor }]} />
            <View>
              <Text style={[styles.headerEyebrow, { color: colors.textMuted }]}>
                {dayLabel.toUpperCase()}
              </Text>
              <Text style={[styles.headerTitle, { color: colors.text }]}>
                {exercise ? 'Edit Exercise' : 'New Exercise'}
              </Text>
            </View>
          </View>
          <Pressable
            onPress={() => {
              hapticLight();
              onClose();
            }}
            style={[styles.closePill, { backgroundColor: colors.surfaceSecondary }]}
          >
            <Text style={{ color: colors.text, fontSize: 13, fontWeight: '600' }}>
              Close
            </Text>
          </Pressable>
        </View>

        {/* Segmented Mode Switcher */}
        <View style={styles.tabsRow}>
          {(
            [
              { key: 'overview' as ExerciseModalTab, label: 'Overview' },
              {
                key: 'photos' as ExerciseModalTab,
                label: imageUris.length > 0 ? `Photos (${imageUris.length})` : 'Photos',
              },
              {
                key: 'video' as ExerciseModalTab,
                label: videos.length > 0 ? `Videos (${videos.length})` : 'Videos',
              },
            ] as const
          ).map((item) => {
            const active = tab === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => {
                  hapticSelection();
                  setTab(item.key);
                }}
                style={[
                  styles.modeTab,
                  {
                    backgroundColor: active
                      ? colors.accent
                      : colors.surfaceSecondary,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? colors.accentText : colors.text,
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

        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {tab === 'overview' && (
            <>
              <Text style={[styles.label, { color: colors.textSecondary }]}>
                Exercise Name
              </Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="e.g. Incline Bench Press"
                placeholderTextColor={colors.textMuted}
                autoFocus={!exercise}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surface,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
              />

              <Text style={[styles.label, { color: colors.textSecondary }]}>
                Exercise Type
              </Text>
              <View style={styles.rowWrap}>
                {EXERCISE_TYPES.map((et) => {
                  const active = type === et;
                  return (
                    <Pressable
                      key={et}
                      onPress={() => {
                        hapticSelection();
                        setType(et);
                      }}
                      style={[
                        styles.typePill,
                        {
                          backgroundColor: active ? accentColor : colors.surface,
                          borderColor: active ? accentColor : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: active ? '#FFFFFF' : colors.text,
                          fontSize: 13,
                          fontWeight: '600',
                        }}
                      >
                        {et}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.label, { color: colors.textSecondary }]}>
                Sets & Reps / Target
              </Text>
              <TextInput
                value={setsReps}
                onChangeText={setSetsReps}
                placeholder="e.g. 4 x 10 · 60s rest"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surface,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
              />

              <Text style={[styles.label, { color: colors.textSecondary }]}>
                Form Notes & Cues
              </Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder="Keep elbows tucked, slow eccentric..."
                placeholderTextColor={colors.textMuted}
                multiline
                textAlignVertical="top"
                style={[
                  styles.notesInput,
                  {
                    backgroundColor: colors.surface,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
              />

              <Text style={[styles.label, { color: colors.textSecondary }]}>
                Quick Glance Media
              </Text>
              <View style={styles.mediaSummaryRow}>
                <Pressable
                  onPress={() => {
                    hapticSelection();
                    setTab('photos');
                  }}
                  style={[
                    styles.mediaSummaryCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.mediaSummaryValue, { color: colors.text }]}>
                    {imageUris.length}
                  </Text>
                  <Text
                    style={[
                      styles.mediaSummaryLabel,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {imageUris.length === 1 ? 'Photo' : 'Photos'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    hapticSelection();
                    setTab('video');
                  }}
                  style={[
                    styles.mediaSummaryCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.mediaSummaryValue, { color: colors.text }]}>
                    {videos.length}
                  </Text>
                  <Text
                    style={[
                      styles.mediaSummaryLabel,
                      { color: colors.textSecondary },
                    ]}
                  >
                    {videos.length === 1
                      ? 'Demonstration Video'
                      : 'Demonstration Videos'}
                  </Text>
                </Pressable>
              </View>

              {exercise && onDelete && (
                <Pressable
                  onPress={() => {
                    hapticWarning();
                    onDelete();
                    onClose();
                  }}
                  style={[styles.deleteBtn, { borderColor: colors.danger }]}
                >
                  <Text
                    style={{
                      color: colors.danger,
                      fontSize: 14,
                      fontWeight: '700',
                    }}
                  >
                    Delete Exercise
                  </Text>
                </Pressable>
              )}
            </>
          )}

          {tab === 'photos' && (
            <View>
              <Pressable
                onPress={handlePickPhotos}
                disabled={pickingMedia}
                style={({ pressed }) => [
                  styles.uploadBtn,
                  {
                    backgroundColor: colors.accent,
                    opacity: pressed || pickingMedia ? 0.8 : 1,
                  },
                ]}
              >
                <Image
                  source={PLUS_ICON}
                  style={{ width: 18, height: 18, tintColor: colors.accentText }}
                />
                <Text
                  style={{
                    color: colors.accentText,
                    fontSize: 15,
                    fontWeight: '700',
                  }}
                >
                  {pickingMedia ? 'Loading...' : 'Add Photos'}
                </Text>
              </Pressable>

              <Text style={[styles.helperText, { color: colors.textMuted }]}>
                Select one or multiple photos at once from your gallery. Saved
                offline inside the app.
              </Text>

              {imageUris.length === 0 ? (
                <View
                  style={[
                    styles.emptyMediaBox,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.emptyMediaTitle, { color: colors.text }]}>
                    No photos yet
                  </Text>
                  <Text
                    style={[
                      styles.emptyMediaSub,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Upload pictures showing form, machine setup, or muscle focus.
                  </Text>
                </View>
              ) : (
                <View style={styles.photoList}>
                  {imageUris.map((uri) => (
                    <AdaptiveExercisePhoto
                      key={uri}
                      uri={uri}
                      initialDimensions={imageDimensions[uri]}
                      onPress={() => {
                        hapticLight();
                        setFullscreenImage(uri);
                      }}
                      onRemove={() => handleRemovePhoto(uri)}
                    />
                  ))}
                </View>
              )}
            </View>
          )}

          {tab === 'video' && (
            <View>
              <Pressable
                onPress={handlePickVideos}
                disabled={pickingMedia}
                style={({ pressed }) => [
                  styles.uploadBtn,
                  {
                    backgroundColor: colors.accent,
                    opacity: pressed || pickingMedia ? 0.8 : 1,
                  },
                ]}
              >
                <Image
                  source={PLUS_ICON}
                  style={{ width: 18, height: 18, tintColor: colors.accentText }}
                />
                <Text
                  style={{
                    color: colors.accentText,
                    fontSize: 15,
                    fontWeight: '700',
                  }}
                >
                  {pickingMedia ? 'Loading...' : 'Add Demonstration Videos'}
                </Text>
              </Pressable>

              <Text style={[styles.helperText, { color: colors.textMuted }]}>
                Select one or multiple demonstration videos at once from your
                gallery for offline playback.
              </Text>

              {videos.length === 0 ? (
                <View
                  style={[
                    styles.emptyMediaBox,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.emptyMediaTitle, { color: colors.text }]}>
                    No demonstration videos yet
                  </Text>
                  <Text
                    style={[
                      styles.emptyMediaSub,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Upload local exercise clips from your gallery to watch your
                    form anytime offline.
                  </Text>
                </View>
              ) : (
                <View style={styles.videoList}>
                  {videos.map((vid, idx) => (
                    <AdaptiveExerciseVideo
                      key={vid.uri}
                      video={vid}
                      fallbackTitle={`Demonstration Video ${idx + 1}`}
                      onRemove={() => handleRemoveVideo(vid.uri)}
                    />
                  ))}
                </View>
              )}
            </View>
          )}
        </ScrollView>

        {/* Persistent Floating Save Bar */}
        <View
          style={[
            styles.footer,
            { backgroundColor: colors.surface, borderTopColor: colors.border },
          ]}
        >
          <Pressable
            onPress={handleSave}
            disabled={!canSave}
            style={({ pressed }) => [
              styles.saveBtn,
              {
                backgroundColor: canSave ? colors.accent : colors.border,
                opacity: pressed ? 0.9 : 1,
              },
            ]}
          >
            <Text
              style={{
                color: canSave ? colors.accentText : colors.textMuted,
                fontSize: 16,
                fontWeight: '700',
              }}
            >
              {exercise ? 'Save Exercise' : 'Add Exercise'}
            </Text>
          </Pressable>
        </View>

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
      </KeyboardAvoidingView>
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
  headerTitleWrap: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  headerEyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  headerTitle: { fontSize: 20, fontWeight: '700' },
  closePill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  tabsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 32 },
  label: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 14,
    marginBottom: 8,
  },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
  },
  notesInput: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 104,
    fontSize: 15,
    lineHeight: 22,
  },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  typePill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  mediaSummaryRow: { flexDirection: 'row', gap: 10 },
  mediaSummaryCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 16,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  mediaSummaryValue: { fontSize: 18, fontWeight: '700' },
  mediaSummaryLabel: {
    fontSize: 11,
    marginTop: 2,
    fontWeight: '600',
    textAlign: 'center',
  },
  deleteBtn: {
    marginTop: 24,
    height: 48,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadBtn: {
    height: 50,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  helperText: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 16,
  },
  emptyMediaBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 28,
    alignItems: 'center',
  },
  emptyMediaTitle: { fontSize: 16, fontWeight: '700', marginBottom: 6 },
  emptyMediaSub: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  photoList: { gap: 14 },
  videoList: { gap: 14 },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 18,
    borderTopWidth: 1,
  },
  saveBtn: {
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightbox: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  lightboxImage: { width: '100%', height: '80%' },
  lightboxClose: {
    position: 'absolute',
    bottom: 40,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 999,
  },
});
