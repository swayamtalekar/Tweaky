import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useApp } from '../context/AppContext';
import { TASK_COLORS } from '../theme/theme';
import { Note, NoteChecklistItem } from '../types/models';
import {
  hapticLight,
  hapticMedium,
  hapticSelection,
  hapticSuccess,
  hapticWarning,
} from '../utils/haptics';

const PIN_ICON = require('../../assets/icons/pin.png');
const PLUS_ICON = require('../../assets/icons/plus.png');

const NOTEBOOK_LINE_HEIGHT = 30;
const NOTEBOOK_LINE_COUNT = 26;
const PRESET_CATEGORIES = ['Personal', 'Work', 'Ideas', 'Study'];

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

export function NotesScreen() {
  const { colors, isDark, notes, addNote, updateNote, deleteNote } = useApp();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const [createMenuVisible, setCreateMenuVisible] = useState(false);
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [editorKind, setEditorKind] = useState<'note' | 'checklist'>('note');
  const [isNewDraft, setIsNewDraft] = useState(false);

  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftCategory, setDraftCategory] = useState('');
  const [draftColor, setDraftColor] = useState<string>(TASK_COLORS[0].hex);
  const [draftChecklist, setDraftChecklist] = useState<NoteChecklistItem[]>([]);
  const [newCheckItem, setNewCheckItem] = useState('');

  // Long-press action sheet state
  const [actionNote, setActionNote] = useState<Note | null>(null);
  const actionSheetY = useRef(new Animated.Value(360)).current;

  const titleInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const bodyInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const counts = useMemo(() => {
    let active = 0;
    let pinned = 0;
    let archived = 0;
    for (const n of notes) {
      if (n.archived) {
        archived++;
      } else {
        active++;
        if (n.pinned) pinned++;
      }
    }
    return { active, pinned, archived };
  }, [notes]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const n of notes) {
      if (n.archived === showArchived && n.category && n.category.trim()) {
        set.add(n.category.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [notes, showArchived]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notes
      .filter((n) => n.archived === showArchived)
      .filter((n) => {
        if (
          selectedCategory &&
          (n.category ?? '').toLowerCase() !== selectedCategory.toLowerCase()
        ) {
          return false;
        }
        if (!q) return true;
  return (
          n.title.toLowerCase().includes(q) ||
          n.body.toLowerCase().includes(q) ||
          (n.category ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt - a.updatedAt;
      });
  }, [notes, showArchived, search, selectedCategory]);

  const openActionSheet = (note: Note) => {
    hapticMedium();
    setActionNote(note);
    actionSheetY.setValue(360);
    Animated.spring(actionSheetY, {
      toValue: 0,
      useNativeDriver: true,
      damping: 26,
      stiffness: 280,
      mass: 0.9,
    }).start();
  };

  const closeActionSheet = (afterClose?: () => void) => {
    Animated.timing(actionSheetY, {
      toValue: 400,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      setActionNote(null);
      afterClose?.();
    });
  };

  const actionPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_evt, gs) => gs.dy > 4,
      onPanResponderMove: (_evt, gs) => {
        if (gs.dy > 0) actionSheetY.setValue(gs.dy);
      },
      onPanResponderRelease: (_evt, gs) => {
        if (gs.dy > 70 || gs.vy > 0.7) {
          closeActionSheet();
        } else {
          Animated.spring(actionSheetY, {
            toValue: 0,
            useNativeDriver: true,
            damping: 22,
            stiffness: 260,
          }).start();
        }
      },
    })
  ).current;

  const openEditor = (note: Note, kind?: 'note' | 'checklist', isNew = false) => {
    const resolvedKind =
      kind ?? (note.checklist.length > 0 && !note.body ? 'checklist' : 'note');
    setEditingNote(note);
    setEditorKind(resolvedKind);
    setIsNewDraft(isNew);
    setDraftTitle(isNew ? '' : note.title);
    setDraftBody(note.body);
    setDraftCategory(note.category ?? '');
    setDraftColor(note.color ?? TASK_COLORS[0].hex);
    setDraftChecklist(note.checklist);
    setNewCheckItem('');
  };

  const handleCreate = (kind: 'note' | 'checklist') => {
    hapticSuccess();
    setCreateMenuVisible(false);
    const defaultColor = TASK_COLORS[0].hex;
    const created = addNote('', '', defaultColor);
    openEditor(created, kind, true);
  };

  const saveAndCloseEditor = () => {
    if (editingNote) {
      updateNote(editingNote.id, {
        title:
          draftTitle.trim() ||
          (editorKind === 'note' ? 'Untitled Note' : 'Untitled Checklist'),
        body: draftBody,
        color: draftColor,
        category: draftCategory.trim() || undefined,
        checklist: draftChecklist,
      });
    }
    hapticLight();
    setEditingNote(null);
    setIsNewDraft(false);
  };

  // Focus cursor on Title whenever a new note editor opens
  useEffect(() => {
    if (!editingNote || !isNewDraft) return;
    const timer = setTimeout(() => {
      titleInputRef.current?.focus();
    }, 180);
  return () => clearTimeout(timer);
  }, [editingNote, isNewDraft]);

  const handleAddCheckItem = () => {
    const trimmed = newCheckItem.trim();
    if (!trimmed) return;
    hapticLight();
    const next: NoteChecklistItem[] = [
      ...draftChecklist,
      { id: `chk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, text: trimmed, checked: false },
    ];
    setDraftChecklist(next);
    if (editingNote) updateNote(editingNote.id, { checklist: next });
    setNewCheckItem('');
  };

  const handleRemoveCheckItem = (id: string) => {
    hapticWarning();
    const next = draftChecklist.filter((c) => c.id !== id);
    setDraftChecklist(next);
    if (editingNote) updateNote(editingNote.id, { checklist: next });
  };

  const paperBg = useMemo(() => {
    const isNeutral = !draftColor || draftColor.toLowerCase() === '#111827';
    if (isDark) {
      return isNeutral ? '#0F172A' : blendHex('#0F172A', draftColor, 0.14);
    }
    return isNeutral ? '#FFFDF7' : blendHex('#FFFDF7', draftColor, 0.06);
  }, [isDark, draftColor]);

  const ruleLineColor = useMemo(() => {
    const isNeutral = !draftColor || draftColor.toLowerCase() === '#111827';
    if (isDark) {
      return isNeutral ? '#1E293B' : blendHex('#1E293B', draftColor, 0.25);
    }
    return isNeutral ? '#E5DFD3' : blendHex('#E5DFD3', draftColor, 0.22);
  }, [isDark, draftColor]);

  const marginLineColor = isDark
    ? 'rgba(248, 113, 113, 0.28)'
    : 'rgba(225, 29, 72, 0.28)';

  const currentLineCount = useMemo(
    () => Math.max(1, draftBody.split('\n').length),
    [draftBody]
  );

  const totalNotebookLines = useMemo(
    () => Math.max(NOTEBOOK_LINE_COUNT, currentLineCount + 6),
    [currentLineCount]
  );

  const jumpToNotebookLine = (targetLineIndex: number) => {
    const existingLines = draftBody.split('\n');
    if (targetLineIndex >= existingLines.length) {
      const extraNewlines = '\n'.repeat(targetLineIndex - existingLines.length + 1);
      const nextBody = `${draftBody}${extraNewlines}`;
      setDraftBody(nextBody);
      if (editingNote) updateNote(editingNote.id, { body: nextBody });
      setTimeout(() => {
        bodyInputRef.current?.focus();
      }, 30);
    } else {
      bodyInputRef.current?.focus();
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Clean Header */}
      <View style={styles.topBar}>
        <View>
          <Text style={[styles.heading, { color: colors.text }]}>Notes</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {counts.active} note{counts.active === 1 ? '' : 's'}
            {counts.pinned > 0 ? ` · ${counts.pinned} pinned` : ''}
          </Text>
        </View>
      </View>

      {/* Search & Archive Toggle Row */}
      <View style={styles.searchRow}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search notes..."
          placeholderTextColor={colors.textMuted}
          style={[
            styles.searchInput,
            {
              backgroundColor: colors.surface,
              color: colors.text,
              borderColor: colors.border,
            },
          ]}
        />
        <Pressable
          onPress={() => {
            hapticSelection();
            setShowArchived((a) => !a);
            setSelectedCategory(null);
          }}
          style={[
            styles.archiveToggle,
            {
              backgroundColor: showArchived ? colors.accent : colors.surface,
              borderColor: showArchived ? colors.accent : colors.border,
            },
          ]}
        >
          <Text
            style={{
              color: showArchived ? colors.accentText : colors.text,
              fontSize: 12,
              fontWeight: '700',
            }}
          >
            {showArchived ? 'Archived: ON' : 'Archived'}
          </Text>
        </Pressable>
      </View>

      {/* Category Filter Strip */}
      {categories.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.catFilterScroll}
          contentContainerStyle={styles.catFilterContent}
        >
          <Pressable
            onPress={() => {
              hapticSelection();
              setSelectedCategory(null);
            }}
            style={[
              styles.catPill,
              {
                backgroundColor: !selectedCategory
                  ? colors.accent
                  : colors.surfaceSecondary,
              },
            ]}
          >
            <Text
              style={{
                color: !selectedCategory ? colors.accentText : colors.text,
                fontSize: 12,
                fontWeight: '600',
              }}
            >
              All
            </Text>
          </Pressable>
          {categories.map((cat) => {
            const active = selectedCategory === cat;
  return (
              <Pressable
                key={cat}
                onPress={() => {
                  hapticSelection();
                  setSelectedCategory(active ? null : cat);
                }}
                style={[
                  styles.catPill,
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
                    fontSize: 12,
                    fontWeight: '600',
                  }}
                >
                  {cat}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {/* Notes List */}
      <FlatList
        data={filteredNotes}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => {
          const isNeutralColor = !item.color || item.color.toLowerCase() === '#111827';
          const accentColor = item.color ?? (isDark ? '#60A5FA' : '#111827');
          const cardBg = isNeutralColor
            ? colors.surface
            : blendHex(colors.surface, accentColor, isDark ? 0.2 : 0.1);
          const cardBorder = isNeutralColor
            ? colors.border
            : blendHex(colors.surface, accentColor, isDark ? 0.52 : 0.36);

          const isChecklist = item.checklist.length > 0 && !item.body.trim();
          const checkedCount = item.checklist.filter((c) => c.checked).length;
          const dateLabel = new Date(item.updatedAt).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
          });

          return (
            <Pressable
              onPress={() => {
                hapticLight();
                openEditor(item);
              }}
              onLongPress={() => openActionSheet(item)}
              delayLongPress={280}
              style={({ pressed }) => [
                styles.noteCard,
                {
                  backgroundColor: cardBg,
                  borderColor: cardBorder,
                  borderWidth: !isNeutralColor ? 1.5 : 1,
                  opacity: pressed ? 0.94 : 1,
                  transform: [{ scale: pressed ? 0.985 : 1 }],
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`${item.title}. Hold for note options.`}
            >
              {/* Left Color Rail */}
              <View style={[styles.colorRail, { backgroundColor: accentColor }]} />

              <View style={styles.noteBodyWrap}>
                <View style={styles.noteTopRow}>
                  <View style={styles.noteTitleRow}>
                    {item.pinned && (
                      <Image
                        source={PIN_ICON}
                        style={[styles.pinIcon, { tintColor: accentColor }]}
                      />
                    )}
                    <Text
                      style={[styles.noteTitle, { color: colors.text }]}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                  </View>
                  <Text style={[styles.noteDate, { color: colors.textMuted }]}>
                    {dateLabel}
                  </Text>
                </View>

                <View style={styles.metaRow}>
                  <View
                    style={[
                      styles.metaBadge,
                      {
                        backgroundColor: blendHex(
                          colors.surface,
                          accentColor,
                          isDark ? 0.3 : 0.14
                        ),
                      },
                    ]}
                  >
                    <Text style={[styles.metaBadgeText, { color: accentColor }]}>
                      {isChecklist ? 'Checklist' : 'Note'}
                    </Text>
                  </View>
                  {item.category && (
                    <View
                      style={[
                        styles.metaBadge,
                        { backgroundColor: colors.surfaceSecondary },
                      ]}
                    >
                      <Text
                        style={[
                          styles.metaBadgeText,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {item.category}
                      </Text>
                    </View>
                  )}
                  {item.checklist.length > 0 && (
                    <View
                      style={[
                        styles.metaBadge,
                        { backgroundColor: colors.surfaceSecondary },
                      ]}
                    >
                      <Text
                        style={[
                          styles.metaBadgeText,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {checkedCount}/{item.checklist.length} done
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <View
              style={[
                styles.emptyIconCircle,
                {
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: colors.border,
                },
              ]}
            >
              <Image
                source={PLUS_ICON}
                style={[styles.emptyIcon, { tintColor: colors.textMuted }]}
              />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>
              {showArchived ? 'No archived notes' : 'No notes yet'}
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
              {showArchived
                ? 'Deleted or archived notes will appear here.'
                : 'Tap Add Note below to start a lined notebook page or checklist.'}
            </Text>
          </View>
        }
      />

      {/* Big Prominent Floating Add Note Button */}
      <Pressable
        onPress={() => {
          hapticMedium();
          setCreateMenuVisible(true);
        }}
        style={({ pressed }) => [
          styles.fab,
          {
            backgroundColor: colors.accent,
            opacity: pressed ? 0.9 : 1,
            transform: [{ scale: pressed ? 0.97 : 1 }],
          },
        ]}
        accessibilityRole="button"
        accessibilityLabel="Create new note or checklist"
      >
        <Image
          source={PLUS_ICON}
          style={[styles.fabIcon, { tintColor: colors.accentText }]}
        />
        <Text style={[styles.fabLabel, { color: colors.accentText }]}>
          Add Note
        </Text>
      </Pressable>

      {/* Create Choice Sheet */}
      <Modal
        visible={createMenuVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setCreateMenuVisible(false)}
      >
        <View style={styles.choiceBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setCreateMenuVisible(false)}
          />
          <View
            style={[
              styles.choiceCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.choiceTitle, { color: colors.text }]}>
              Create New
            </Text>
            <Pressable
              onPress={() => handleCreate('note')}
              style={({ pressed }) => [
                styles.choiceOption,
                {
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: colors.border,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text style={[styles.choiceOptionTitle, { color: colors.text }]}>
                Note
              </Text>
              <Text style={[styles.choiceOptionSub, { color: colors.textSecondary }]}>
                Lined notebook page with color & category
              </Text>
            </Pressable>
            <Pressable
              onPress={() => handleCreate('checklist')}
              style={({ pressed }) => [
                styles.choiceOption,
                {
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: colors.border,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text style={[styles.choiceOptionTitle, { color: colors.text }]}>
                Checklist
              </Text>
              <Text style={[styles.choiceOptionSub, { color: colors.textSecondary }]}>
                Interactive checkable items with color & category
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Hold-for-Actions Sheet */}
      <Modal
        visible={!!actionNote}
        transparent
        animationType="fade"
        onRequestClose={() => closeActionSheet()}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => closeActionSheet()}
          />
          {actionNote && (
            <Animated.View
              style={[
                styles.actionSheet,
                {
                  backgroundColor: colors.surface,
                  transform: [{ translateY: actionSheetY }],
                },
              ]}
            >
              <View {...actionPanResponder.panHandlers} style={styles.dragZone}>
                <View style={styles.handleBar} />
                <View style={styles.sheetHeaderRow}>
                  <View
                    style={[
                      styles.sheetColorDot,
                      {
                        backgroundColor:
                          actionNote.color ?? (isDark ? '#60A5FA' : '#111827'),
                      },
                    ]}
                  />
                  <Text
                    style={[styles.sheetTitle, { color: colors.text }]}
                    numberOfLines={2}
                  >
                    {actionNote.title}
                  </Text>
                </View>
              </View>

              <View style={styles.actionGrid}>
                <Pressable
                  onPress={() => {
                    hapticLight();
                    const target = actionNote;
                    closeActionSheet(() => openEditor(target));
                  }}
                  style={[
                    styles.actionBtn,
                    { backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  <Text style={[styles.actionText, { color: colors.text }]}>
                    Edit
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    hapticLight();
                    const target = actionNote;
                    closeActionSheet(() =>
                      updateNote(target.id, { pinned: !target.pinned })
                    );
                  }}
                  style={[
                    styles.actionBtn,
                    { backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  <Text style={[styles.actionText, { color: colors.text }]}>
                    {actionNote.pinned ? 'Unpin' : 'Pin'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    hapticLight();
                    const target = actionNote;
                    closeActionSheet(() =>
                      updateNote(target.id, { archived: !target.archived })
                    );
                  }}
                  style={[
                    styles.actionBtnFull,
                    { backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  <Text style={[styles.actionText, { color: colors.text }]}>
                    {actionNote.archived ? 'Restore from Archive' : 'Move to Archive'}
                  </Text>
                </Pressable>
              </View>

              <Pressable
                onPress={() => {
                  hapticWarning();
                  const target = actionNote;
                  closeActionSheet(() => deleteNote(target.id));
                }}
                style={[
                  styles.deleteBtn,
                  {
                    backgroundColor: blendHex(
                      colors.surface,
                      colors.danger,
                      isDark ? 0.22 : 0.12
                    ),
                  },
                ]}
              >
                <Text style={[styles.deleteBtnText, { color: colors.danger }]}>
                  {actionNote.archived ? 'Delete Permanently' : 'Delete Note'}
                </Text>
              </Pressable>
            </Animated.View>
          )}
        </View>
      </Modal>

      {/* Full-Screen Lined Notebook / Checklist Editor */}
      <Modal
        visible={!!editingNote}
        animationType="slide"
        onRequestClose={saveAndCloseEditor}
        onShow={() => {
          if (isNewDraft) {
            setTimeout(() => titleInputRef.current?.focus(), 60);
          }
        }}
      >
        <KeyboardAvoidingView
          style={[styles.fullEditor, { backgroundColor: colors.background }]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {/* Editor Top Bar */}
          <View
            style={[
              styles.editorHeader,
              { borderBottomColor: colors.border },
            ]}
          >
            <View style={styles.editorBadgeRow}>
              <View
                style={[styles.editorColorDot, { backgroundColor: draftColor }]}
              />
              <Text
                style={{
                  color: colors.textSecondary,
                  fontSize: 12,
                  fontWeight: '700',
                  letterSpacing: 1,
                }}
              >
                {editorKind === 'note' ? 'NOTEBOOK' : 'CHECKLIST'}
              </Text>
            </View>
            <Pressable
              onPress={saveAndCloseEditor}
              style={[styles.doneBtn, { backgroundColor: colors.accent }]}
            >
              <Text
                style={{
                  color: colors.accentText,
                  fontWeight: '700',
                  fontSize: 14,
                }}
              >
                Done
              </Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.editorScroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Title Input (auto-focused on new note) */}
            <TextInput
              ref={titleInputRef}
              value={draftTitle}
              onChangeText={(t) => {
                setDraftTitle(t);
                if (editingNote) updateNote(editingNote.id, { title: t });
              }}
              placeholder={
                editorKind === 'note' ? 'Note title...' : 'Checklist title...'
              }
              placeholderTextColor={colors.textMuted}
              returnKeyType={editorKind === 'note' ? 'next' : 'done'}
              blurOnSubmit={editorKind !== 'note'}
              onSubmitEditing={() => {
                if (editorKind === 'note') {
                  bodyInputRef.current?.focus();
                }
              }}
              style={[styles.editorTitle, { color: colors.text }]}
            />

            {/* Color Swatches */}
            <View style={styles.colorRow}>
              {TASK_COLORS.map((c) => {
                const selected = draftColor === c.hex;
  return (
                  <Pressable
                    key={c.key}
                    onPress={() => {
                      hapticSelection();
                      setDraftColor(c.hex);
                      if (editingNote) updateNote(editingNote.id, { color: c.hex });
                    }}
                    style={[
                      styles.colorSwatch,
                      {
                        backgroundColor: c.hex,
                        borderColor: selected ? colors.text : 'transparent',
                        transform: [{ scale: selected ? 1.12 : 1 }],
                      },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`${c.label} note color`}
                  >
                    {selected && <View style={styles.colorSwatchInner} />}
                  </Pressable>
                );
              })}
            </View>

            {/* Category Selector */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.catScroll}
              contentContainerStyle={styles.catRow}
            >
              {PRESET_CATEGORIES.map((cat) => {
                const active = draftCategory.toLowerCase() === cat.toLowerCase();
  return (
                  <Pressable
                    key={cat}
                    onPress={() => {
                      hapticSelection();
                      const next = active ? '' : cat;
                      setDraftCategory(next);
                      if (editingNote) {
                        updateNote(editingNote.id, { category: next || undefined });
                      }
                    }}
                    style={[
                      styles.catPill,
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
                        fontSize: 12,
                        fontWeight: '600',
                      }}
                    >
                      {cat}
                    </Text>
                  </Pressable>
                );
              })}
              <TextInput
                value={draftCategory}
                onChangeText={(c) => {
                  setDraftCategory(c);
                  if (editingNote) {
                    updateNote(editingNote.id, { category: c || undefined });
                  }
                }}
                placeholder="Custom..."
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.catInput,
                  {
                    backgroundColor: colors.surfaceSecondary,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
              />
            </ScrollView>

            {editorKind === 'note' ? (
              /* Lined Notebook Book Page — tap any line to write there immediately */
              <View
                style={[
                  styles.notebookPage,
                  {
                    backgroundColor: paperBg,
                    borderColor: blendHex(colors.border, draftColor, 0.25),
                    minHeight: totalNotebookLines * NOTEBOOK_LINE_HEIGHT + 16,
                  },
                ]}
              >
                {/* Ruled Horizontal Lines (visual background) */}
                <View pointerEvents="none" style={styles.linesOverlay}>
                  {Array.from({ length: totalNotebookLines }).map((_, i) => (
                    <View
                      key={i}
                      style={[
                        styles.ruledLine,
                        {
                          height: NOTEBOOK_LINE_HEIGHT,
                          borderBottomColor: ruleLineColor,
                        },
                      ]}
                    />
                  ))}
                </View>

                <TextInput
                  ref={bodyInputRef}
                  value={draftBody}
                  onChangeText={(b) => {
                    setDraftBody(b);
                    if (editingNote) updateNote(editingNote.id, { body: b });
                  }}
                  placeholder="Write anywhere on the page..."
                  placeholderTextColor={colors.textMuted}
                  multiline
                  scrollEnabled={false}
                  textAlignVertical="top"
                  style={[styles.notebookInput, { color: colors.text }]}
                />

                {/* Tappable empty lines below text so user can jump straight to any line */}
                <View style={styles.emptyLinesTapArea}>
                  {Array.from({
                    length: Math.max(0, totalNotebookLines - currentLineCount),
                  }).map((_, idx) => {
                    const lineIndex = currentLineCount + idx;
                    return (
                      <Pressable
                        key={lineIndex}
                        onPress={() => jumpToNotebookLine(lineIndex)}
                        style={{ height: NOTEBOOK_LINE_HEIGHT, width: '100%' }}
                      />
                    );
                  })}
                </View>
              </View>
            ) : (
              /* Interactive Checklist Editor */
              <View style={styles.checklistWrap}>
                {draftChecklist.map((chk) => (
                  <View
                    key={chk.id}
                    style={[
                      styles.chkRow,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Pressable
                      onPress={() => {
                        hapticSelection();
                        const next = draftChecklist.map((c) =>
                          c.id === chk.id ? { ...c, checked: !c.checked } : c
                        );
                        setDraftChecklist(next);
                        if (editingNote) {
                          updateNote(editingNote.id, { checklist: next });
                        }
                      }}
                      style={styles.chkMain}
                    >
                      <View
                        style={[
                          styles.chkBox,
                          {
                            borderColor: chk.checked
                              ? draftColor
                              : colors.textMuted,
                            backgroundColor: chk.checked
                              ? draftColor
                              : 'transparent',
                          },
                        ]}
                      >
                        {chk.checked && <View style={styles.chkInnerDot} />}
                      </View>
                      <Text
                        style={{
                          color: chk.checked ? colors.textMuted : colors.text,
                          textDecorationLine: chk.checked
                            ? 'line-through'
                            : 'none',
                          flex: 1,
                          fontSize: 15,
                        }}
                      >
                        {chk.text}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => handleRemoveCheckItem(chk.id)}
                      hitSlop={8}
                    >
                      <Text
                        style={{
                          color: colors.danger,
                          fontSize: 12,
                          fontWeight: '600',
                        }}
                      >
                        Remove
                      </Text>
                    </Pressable>
                  </View>
                ))}
                <View style={styles.chkAddRow}>
                  <TextInput
                    value={newCheckItem}
                    onChangeText={setNewCheckItem}
                    onSubmitEditing={handleAddCheckItem}
                    placeholder="Add checklist item..."
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.chkInput,
                      {
                        backgroundColor: colors.surface,
                        color: colors.text,
                        borderColor: colors.border,
                      },
                    ]}
                  />
                  <Pressable
                    onPress={handleAddCheckItem}
                    style={[styles.chkAddBtn, { backgroundColor: colors.accent }]}
                  >
                    <Image
                      source={PLUS_ICON}
                      style={{
                        width: 20,
                        height: 20,
                        tintColor: colors.accentText,
                      }}
                    />
                  </Pressable>
                </View>
              </View>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 12,
  },
  heading: { fontSize: 30, fontWeight: '700', letterSpacing: -0.5 },
  subtitle: { fontSize: 13, marginTop: 2 },
  searchRow: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    gap: 8,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  archiveToggle: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
  },
  catFilterScroll: { maxHeight: 40, marginBottom: 10 },
  catFilterContent: { paddingHorizontal: 20, gap: 8, alignItems: 'center' },
  catPill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  listContent: { paddingHorizontal: 20, paddingBottom: 110, paddingTop: 2 },
  noteCard: {
    flexDirection: 'row',
    alignItems: 'stretch',
    height: 86,
    borderRadius: 16,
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
  noteBodyWrap: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 14,
    justifyContent: 'space-between',
  },
  noteTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  noteTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 6,
  },
  pinIcon: { width: 14, height: 14 },
  noteTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
    flex: 1,
  },
  noteDate: {
    fontSize: 11,
    fontWeight: '600',
  },
  notePreview: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  miniCheckList: {
    gap: 4,
  },
  miniCheckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  miniCheckBox: {
    width: 14,
    height: 14,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    overflow: 'hidden',
    gap: 6,
  },
  metaBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  metaBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  empty: {
    alignItems: 'center',
    paddingTop: 56,
    paddingHorizontal: 28,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyIcon: { width: 24, height: 24 },
  emptyTitle: { fontSize: 17, fontWeight: '700', marginBottom: 6 },
  emptySubtitle: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 18,
    height: 58,
    paddingHorizontal: 22,
    borderRadius: 29,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 8,
  },
  fabIcon: { width: 24, height: 24 },
  fabLabel: { fontSize: 16, fontWeight: '700', letterSpacing: 0.2 },
  choiceBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.36)',
    justifyContent: 'center',
    padding: 24,
  },
  choiceCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    gap: 10,
  },
  choiceTitle: { fontSize: 19, fontWeight: '700', marginBottom: 4 },
  choiceOption: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 16,
  },
  choiceOptionTitle: { fontSize: 16, fontWeight: '700' },
  choiceOptionSub: { fontSize: 12, marginTop: 2 },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  actionSheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 24,
  },
  dragZone: { paddingTop: 4, paddingBottom: 14 },
  handleBar: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#9CA3AF',
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sheetColorDot: { width: 12, height: 12, borderRadius: 6 },
  sheetTitle: { flex: 1, fontSize: 18, fontWeight: '700' },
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
  actionBtnFull: {
    width: '100%',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: { fontSize: 14, fontWeight: '600' },
  deleteBtn: {
    height: 50,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtnText: { fontSize: 15, fontWeight: '700' },
  fullEditor: { flex: 1 },
  editorHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? 18 : 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  editorBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  editorColorDot: { width: 10, height: 10, borderRadius: 5 },
  doneBtn: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
  },
  editorScroll: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 40,
  },
  editorTitle: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.3,
    paddingVertical: 6,
    marginBottom: 14,
  },
  colorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 16,
  },
  colorSwatch: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorSwatchInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
  },
  catScroll: { maxHeight: 40, marginBottom: 16 },
  catRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  catInput: {
    minWidth: 94,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    fontSize: 12,
  },
  notebookPage: {
    borderRadius: 14,
    borderWidth: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  linesOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    paddingTop: 4,
  },
  ruledLine: {
    borderBottomWidth: 1,
    width: '100%',
  },
  notebookInput: {
    paddingLeft: 16,
    paddingRight: 16,
    paddingTop: 8,
    paddingBottom: 0,
    fontSize: 16,
    lineHeight: NOTEBOOK_LINE_HEIGHT,
  },
  emptyLinesTapArea: {
    width: '100%',
    paddingBottom: 12,
  },
  checklistWrap: {
    gap: 10,
  },
  chkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  chkMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  chkBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chkInnerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
  },
  chkAddRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  chkInput: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  chkAddBtn: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
