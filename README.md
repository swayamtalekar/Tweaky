<p align="left">
  <img src="assets/icon.png" alt="Tweaky logo" width="76" />
</p>

# Tweaky

**Tweaky** is a fast, lightweight, **100% offline** personal productivity app for Android built with **Expo (SDK 58)**, **React Native (0.88)**, **React 19**, and **TypeScript (strict mode)**.

There is **no backend, no account, no cloud sync, no telemetry, and no external API dependency**. Everything—tasks, notes, alarms, workout plans, continuous reminders, analytics, and backups—lives directly on your phone.

---

## Download for Android (v1.0.0)

- **[Download Tweaky v1.0.0 APK (~68 MB)](https://github.com/swayamtalekar/Tweaky/releases/download/v1.0.0/Tweaky-v1.0.0.apk)**
- Or browse all versions on the **[Releases page](https://github.com/swayamtalekar/Tweaky/releases)**.

### How to install on your phone
1. Download `Tweaky-v1.0.0.apk` on your Android phone.
2. Open the downloaded file from your notification shade or **Files / Downloads** app.
3. If Android asks, allow **Install unknown apps** for your browser or file manager.
4. Tap **Install**, then open **Tweaky** (no Expo Go or developer server required).
5. After opening, allow **Notifications** (and **Alarms & reminders** on Android 12+) so alarms and interval reminders pop up reliably.

---

## Table of Contents

- [Download for Android (v1.0.0)](#download-for-android-v100)
- [Features](#features)
- [How to Use Tweaky](#how-to-use-tweaky)
- [Architecture & Storage Design](#architecture--storage-design)
- [Tech Stack & Dependencies](#tech-stack--dependencies)
- [Project Structure](#project-structure)
- [Getting Started (Local Development)](#getting-started-local-development)
- [Scripts & Verification Commands](#scripts--verification-commands)
- [Building the Standalone Android APK (EAS)](#building-the-standalone-android-apk-eas)
- [Developer Guide: Extending Tweaky](#developer-guide-extending-tweaky)
- [Important Android Notes & Limitations](#important-android-notes--limitations)
- [License](#license)

---

## Features

Tweaky is organized into **5 navigation tabs**: **Home**, **Tasks**, **Notes**, **Focus**, and **More**.

### 1. Home
- **At-a-glance summary** cards: **Today**, **Overdue**, **Upcoming**, and **Important** counts, plus live header (`X due today · Y active`).
- **Daily Review banner**: Automatically appears when unfinished tasks are overdue, with one-tap bulk rescheduling.
- **Interactive monthly calendar**: Displays weekday headers, task-dot indicators, safe month-to-month navigation (automatically clamps day selection across shorter months), and the selected day's task list.

### 2. Tasks
- **Smart lists & custom lists**: Filter by `All`, `Today`, `Upcoming`, `Overdue`, `Important`, or `Archived`, plus user-created color-coded lists (with `Inbox` always protected).
- **Rich task creation (`+ Add Task`)**:
  - **Pure TypeScript smart text parser** (no AI APIs): Type natural input like `Pay rent tomorrow 9am !high @home #bills 15m` to auto-detect due dates, times, priorities, categories, tags, and durations with dismissible confirmation chips.
  - **Color classification**: 7 curated colors (`Slate`, `Indigo`, `Ocean`, `Emerald`, `Amber`, `Coral`, `Violet`). Default `Slate` cards keep a crisp white surface in Light mode; vibrant colors apply a subtle left rail and solid blended tint.
  - **Priority, effort & duration**: Low/Medium/High priority, Quick/Medium/Deep effort levels, preset duration grid + custom minutes.
  - **Due date presets**: None, Today, Tomorrow, +7d (or parsed date).
  - **Interactive analog clock alarm**: Drag or tap the radial clock dial (`ClockTimePicker`) to pick hour & minute with haptic feedback. Automatically rolls past times on today/overdue tasks to the next future occurrence so alarms always fire.
  - **Offline alarm tunes**: Built-in bundled WAV sounds (`Chime`, `Bell`, `Gentle`, `System Default`) or pick any local audio file (copied into app storage so it persists across restarts).
  - **Alarm options**: Sound preview, vibration toggle, gradual volume fade-in toggle, and **Test Alarm Now**.
- **Ultra-clean task cards & gestures**:
  - **No clutter**: No dropdown chevrons, no tick-mark/strikethrough checkboxes, and no recurrence overlap.
  - **Tap** a task to open the full **Edit Task** sheet (with subtasks, floating **Save Changes** footer, and double-tap save protection).
  - **Long-press (hold)** a task to open the animated actions sheet with haptic feedback: **Edit Task**, **Pin/Unpin**, **Move Up / Down**, **Duplicate**, **Archive / Unarchive**, and **Delete**.
  - **Safe two-step Delete**: Deleting an active task moves it to **Archive** first (with a 4-second **Undo** bar); deleting an archived task permanently removes it (and cancels/removes any linked alarms).
- **Search, sorting & filters**: Instant search across titles, `#tags`, and `@categories`, combined with priority, effort, max duration filters, and sorting (`Manual`, `Priority`, `Due Date`, `Created`).

### 3. Notes
- **Clean card grid**: Uniform-height color-coded cards showing title, pin icon, last-updated date, category badge, and checklist badge—keeping note bodies private on the outside.
- **Create Note or Checklist**: Big `+ Add Note` button lets you choose **Note** or **Checklist**.
- **Distraction-free lined notebook editor**:
  - Auto-focuses the Title field when creating a new note.
  - Full-width ruled notebook lines with no red margin line—tap anywhere on any empty line to jump your cursor directly there without hitting Enter repeatedly.
  - Live category tagging, color picker, and interactive checklist mode.
  - Saves automatically on every edit and when closing.
- **Search, Category bar & Archive toggle**: Filter instantly by note category chips, search title/body/category, and toggle `Archived: ON` / `Archived`.
- **Long-press actions**: Pin/Unpin, Archive/Restore, and Delete (soft-deletes to Archive first, with 4-second Undo).

### 4. Focus
Two focused tools kept strictly separate from Tasks:

- **Weekly Plan (Mon–Sun)**
  - Centered 7-day strip with exercise counts and custom color accents.
  - Customize each day's **label** (e.g., `Chest Day`, `Leg Day`, `Rest Day`, or custom), **due date** (with real calendar validation), and **color**.
  - **Exercise cards**: Name, type (`Strength`, `Cardio`, `Mobility`, `Core`, `Warm-up`), sets/reps, notes, photo count, and video count.
  - **Tap vs Hold**: Tap an exercise for the read-only **Workout Glance View**; long-press for **Edit**, **Photos**, **Demonstration Videos**, or **Delete**.
  - **Multi-select zero-copy media links**: Link multiple reference photos and **Demonstration Videos** directly from your phone via Android's system document picker (`copyToCacheDirectory: false`)—**0 MB duplicated** inside Tweaky. Media automatically adapts to Portrait, Landscape, or Square aspect ratios without cropping or filename clutter. Missing/deleted Gallery files show a clean unavailable state instead of crashing.
- **Continuous Interval Reminders**
  - Built for repeating habits like *Drink Water every 40 min*, *Stretch every 60 min*, or *Eye Rest* (up to 1,440 min / 24 hr).
  - Live ticking countdown timer, `Next at` clock time, progress bar, **Done · Reset** (automatically disabled as `Paused` when toggled off), **Test**, and **Delete**.
  - Delivers **high-priority Android heads-up notifications** (`tick_intervals_v2` channel) with sound and strong multi-pulse vibration by default.
  - Includes a live **Phone notifications are off** banner with **Enable Notifications** / **Open Settings** when Android permission is denied.

### 5. More
- **Appearance (Light / Dark / System)**: Three visual miniature phone-frame preview cards to switch themes live across every screen with haptic feedback. `app.json` uses `"userInterfaceStyle": "automatic"` so **System** mode follows Android's dark/light setting.
- **Your Insights (offline analytics, zero charting libraries)**:
  - Summary grid (`Active Tasks`, `Notes`, `Exercises`, `Active Intervals`).
  - Animated **7-Day Activity** bar chart tracking local task & note activity.
  - **Weekly Focus Plan** progress (`X / 7 days planned`) and **Task Color Mix** stacked bar.
- **Workspace tools**:
  - **Archive Manager**: Tabbed modal (`Tasks` | `Notes`) with one-tap **Restore**, **Delete**, and atomic **Empty**.
  - **Task Lists**: Create custom colored lists or delete lists (tasks inside safely move to `Inbox`).
  - **Phone Notifications**: Live `Allowed` / `Off` indicator that auto-refreshes when returning from Android Settings.
  - **Re-sync Schedules**: Re-registers notification channels and reschedules future alarms and active interval reminders.
- **Offline JSON Backup & Restore**:
  - **Save Snapshot**: Saves timestamped `.json` backups locally on-device.
  - **Share JSON**: Exports the full backup via Android's native share sheet (e.g., save to Downloads, Drive, email, or another device).
  - **Import File**: Picks a `.json` backup, enforces a `10 MB` safety cap, strips UTF-8 BOMs, deep-validates every record and local URI scheme, previews item counts, automatically saves a pre-restore safety snapshot, restores data, and re-syncs OS notification schedules.
  - **Automatic 7-day rolling auto-backup**: Saves daily `tweaky-auto-YYYY-MM-DD.json` snapshots in the background (never overwrites with an empty dataset).
- **Storage Limiter**:
  - Live readout of **Tasks, Notes, Lists & Backups** used vs **Remaining Phone Storage** (MB & GB) using native `Paths.availableDiskSpace` and `Paths.totalDiskSpace`.
  - Stacked bar comparing Tweaky data, other apps, and free device space.
  - Breakdown of `Tasks, Notes & Lists`, `Local Backups`, `Custom Alarm Audio`, and `Photos & Videos` (`Linked (0 MB copied)`). If legacy copied media files exist, offers a one-tap **Free Up** button to clear duplicate copies without touching your Gallery.
- **About & Danger Zone**: App version, offline summary, and double-confirmed **Reset All Local Data**.

### Full-Screen Alarm Ringing Experience
- Opens on scheduled or tested alarms with 3 staggered sonar waves, orbiting ring, breathing clock core, live ticking clock, **Snooze 10 min**, and a tactile **Slide to dismiss** handle (`PanResponder` + haptics).
- Android hardware Back button is disabled while an alarm is actively ringing.
- Generation-guarded audio engine prevents async races from leaving orphaned sounds running.

### Resilience & Safety
- **App Error Boundary**: Catches unexpected runtime render errors and offers a safe **Reload App** recovery screen without losing saved files.
- **Android Hardware Back Handling**: Navigates non-Home tabs back to `Home` before exiting the app; all 16 modals implement `onRequestClose`.
- **Haptic Feedback**: Safe wrappers throughout (`selection`, `light`, `medium`, `heavy`, `success`, `warning`).
- **Accessibility**: Proper `accessibilityRole`, `accessibilityState`, and `accessibilityLabel` attributes on tabs, calendar navigation, alarm controls, Focus weekday tabs, FABs, and recovery buttons.

---

## How to Use Tweaky

1. **Create a task with an alarm**: Go to **Tasks → + Add Task**, enter a title (try typing `Gym tomorrow 7am !high 45m`), pick a color, tap **Alarm**, drag the radial clock dial, pick a tune (or **Pick Local Audio**), optionally tap **Test Alarm Now**, then **Create Task**.
2. **Manage tasks**: **Tap** a task to edit its details or subtasks. **Hold** a task to pin, move up/down, duplicate, archive, or delete. Deleting moves active tasks to **Archive** first; deleting inside **Archive** removes them permanently.
3. **Write a notebook note**: Go to **Notes → + Add Note → Note**, type a title (cursor starts there automatically), pick a color/category, and tap any ruled line below to write straight on that line.
4. **Plan workouts without duplicating videos**: Go to **Focus → Weekly Plan**, select a day (`MON`–`SUN`), tap **Edit Day** to label/color it, then **+ Add Exercise** to link multiple Gallery photos and demonstration videos (**0 MB copied**). Tap an exercise card to view it; hold to edit or delete.
5. **Set repeating habit reminders**: Go to **Focus → Intervals → + Add Reminder**, pick an idea (or custom title) and interval (e.g., `40 min`), and enable notifications if prompted.
6. **Switch themes or back up your data**: Go to **More** to pick **Light / Dark / System**, inspect **Your Insights** and **Storage Limiter**, manage **Archive** / **Task Lists**, or tap **Save Snapshot** / **Share JSON**.

---

## Architecture & Storage Design

Tweaky uses a **document file store** (`src/storage/fileStore.ts` + `src/storage/storage.ts`) backed by `expo-file-system` (SDK 58 `Directory`, `File`, `Paths`):

1. **Scalable JSON file storage** (`Paths.document/tweaky_store/`): Each collection (`tasks`, `lists`, `notes`, `reminders`, `focus_days`, `interval_reminders`, `completion_history`, `settings`, etc.) is stored as its own JSON file, limited only by available phone storage.
2. **Atomic writes**: Every save writes to `<key>.json.tmp` first, then moves it atomically over `<key>.json`, eliminating torn/partial writes.
3. **Shadow recovery mirrors**: Every successful write is mirrored to `<key>.json.bak`. If a primary file is ever unreadable or fails JSON validation, Tweaky automatically recovers from `.bak` and quarantines the broken raw content to `<key>_corrupt_last.json`.
4. **Corruption lock**: If both primary and shadow files are unreadable, Tweaky locks that key so empty startup defaults can **never** silently overwrite recoverable raw data.
5. **Per-key write serialization**: Rapid typing (e.g., in Notes) is queued per key so older keystrokes can never finish late and overwrite newer text. Pending writes flush when the app backgrounds.
6. **Legacy migration**: On first launch, any existing data in `AsyncStorage` (`@tick_v2_*` or `@tick_tasks_v1`) is copied seamlessly into `tweaky_store/` while leaving the original `AsyncStorage` keys untouched as an extra safety copy.
7. **Rolling auto-backups**: Saves daily rotating `tweaky-auto-YYYY-MM-DD.json` snapshots (up to 7 days) inside `Paths.document/tick_backups/`, refusing to overwrite with empty datasets or while any key is corrupt-locked.

### On-Device Directories
| Directory | Purpose |
| --- | --- |
| `Paths.document/tweaky_store/` | Primary app collections (`.json`), `.bak` shadow copies, and quarantined corrupt dumps |
| `Paths.document/tick_backups/` | Manual snapshots (`tweaky-backup-*.json`) and 7-day rolling auto-backups (`tweaky-auto-*.json`) |
| `Paths.document/tick_audio/` | User-selected custom alarm audio files (persisted across restarts) |
| `Paths.document/tick_focus_media/` | Legacy directory only (new Focus photos/videos are zero-copy `content://` links) |

### Notification Channels (Android)
| Channel ID | Used For | Behavior |
| --- | --- | --- |
| `tick_alarms_v2` | Task alarms (`Test Alarm Now` & scheduled) | `MAX` importance, `delivery: 'alarmClock'`, vibration, lights, public lockscreen |
| `tick_intervals_v2` | Continuous interval reminders | `MAX` importance, strong multi-pulse vibration, lights, public lockscreen |
| `tick_reminders_v2` | Standard task reminders | `HIGH` importance, sound, vibration, public lockscreen |

---

## Tech Stack & Dependencies

- **Runtime**: Expo `~58.1.5`, React Native `0.88.2`, React `19.3.0`, TypeScript `~6.0.3`
- **Core Expo modules** (all installed via `npx expo install` for SDK 58 compatibility):
  - `expo-notifications` — local scheduled alarms, interval notifications, Android channels
  - `expo-audio` — looping alarm playback, gradual volume ramp, sound previews, interval chimes
  - `expo-video` — adaptive Portrait/Landscape/Square local demonstration video playback
  - `expo-file-system` — atomic document file storage, backups, and real disk space metrics
  - `expo-document-picker` — zero-copy photo/video linking, audio file picking, JSON backup import
  - `expo-haptics` — tactile feedback across interactions and gestures
  - `expo-asset` — bundled WAV tunes and icons
  - `expo-status-bar` & `react-native-safe-area-context` — safe areas and theme-synced status bar
  - `@react-native-async-storage/async-storage` — kept solely for seamless legacy migration reads
- **No heavy third-party UI, icon, charting, or animation libraries** (pure React Native `Animated`, `PanResponder`, `LayoutAnimation`, custom PNG icons, and bundled WAV tunes).

---

## Project Structure

```text
TickApp/
├── App.tsx                             # Root ErrorBoundary, SafeAreaProvider, 5-tab shell, Undo bar & interval banner
├── index.ts                            # Expo entry point
├── app.json                            # App name ("Tweaky"), Android package, permissions, plugins & EAS link
├── eas.json                            # EAS Build profiles (development, preview APK, production)
├── tsconfig.json                       # TypeScript strict configuration
├── package.json                        # Dependencies and npm scripts
├── AGENTS.md                           # Expo / RN agent guidelines
├── assets/
│   ├── icon.png                        # App launcher & adaptive foreground icon
│   ├── favicon.png / splash-icon.png   # Web favicon & splash assets
│   ├── icons/                          # Custom monochrome tab & UI PNG icons (tinted per theme)
│   │   ├── home.png, tasks.png, notes.png, focus.png, more.png, pin.png, plus.png
│   └── sounds/                         # Bundled offline alarm WAV tunes
│       ├── bell.wav, chime.wav, gentle.wav
├── src/
│   ├── components/
│   │   ├── AlarmConfigPanel.tsx        # Clock picker, tune selector, preview, vibrate/fade toggles, Test Alarm
│   │   ├── AlarmRingingModal.tsx       # Full-screen animated ringing alarm + snooze + Slide-to-Dismiss
│   │   ├── ClockTimePicker.tsx         # Pure RN radial analog clock dial (PanResponder tap + drag)
│   │   ├── ExerciseMedia.tsx           # Adaptive photo & video renderers with missing-file fallback
│   │   ├── ExerciseModal.tsx           # Add/Edit exercise modal (Overview, Photos, Demonstration Videos)
│   │   ├── ExerciseViewModal.tsx       # Read-only workout glance modal (shown on tap)
│   │   ├── QuickAddSheet.tsx           # Full task creation sheet with smart input parsing & alarm clock
│   │   ├── TaskDetailModal.tsx         # Task editor with subtasks, alarm hydration & floating Save footer
│   │   └── TaskRow.tsx                 # Color-coded task card with hold-for-actions sheet
│   ├── context/
│   │   └── AppContext.tsx              # Centralized state, CRUD, undo, alarms, intervals, backup & storage health
│   ├── screens/
│   │   ├── HomeScreen.tsx              # Summary cards, Daily Review reschedule modal & monthly calendar
│   │   ├── TasksScreen.tsx             # Stats strip, search/filter drawer, smart/custom lists & Add Task FAB
│   │   ├── NotesScreen.tsx             # Uniform color-coded cards, category filter & lined notebook editor
│   │   ├── FocusScreen.tsx             # Mon–Sun workout planner & continuous interval reminders
│   │   └── MoreScreen.tsx              # Theme previews, Insights, Archive/Lists, Backups & Storage Limiter
│   ├── storage/
│   │   ├── fileStore.ts                # Atomic document file store, disk usage metrics & legacy media cleanup
│   │   └── storage.ts                  # Serialized writer, shadow recovery, corruption lock & AsyncStorage migration
│   ├── theme/
│   │   └── theme.ts                    # Light/Dark palettes, spacing, radii & 7 task/note color options
│   ├── types/
│   │   ├── models.ts                   # All domain TypeScript types & backup schema
│   │   └── task.ts                     # Legacy task type
│   └── utils/
│       ├── alarmAudio.ts               # expo-audio engine with generation guards against async races
│       ├── backup.ts                   # Backup validation (10 MB cap, URI checks), snapshots, share & import
│       ├── focusMedia.ts               # Zero-copy multi-photo / multi-video DocumentPicker links
│       ├── haptics.ts                  # Safe haptic feedback wrappers
│       ├── intervalReminders.ts        # Repeating local interval notifications & permission helpers
│       ├── recurrence.ts               # Date-safe recurrence utilities (month boundaries & leap years)
│       ├── reminders.ts                # Notification handler, Android channels, alarm scheduling & audio picking
│       └── smartParser.ts              # Pure TypeScript natural-language task parser
└── tests/
    ├── phase2.test.mjs                 # Unit tests: smartParser, recurrence, migration & templates
    └── storage.test.mjs                # Unit tests: atomic file store, shadow recovery, locking & migration
```

---

## Getting Started (Local Development)

### Prerequisites
- **Node.js** (LTS recommended) and **npm**
- **Expo Go** installed on your Android phone (for quick testing) or an Android emulator
- **Git** (for version control)

### Setup
```bash
git clone <your-repo-url>
cd TickApp
npm install
npx expo start
```

Scan the QR code in Expo Go on your Android phone to launch Tweaky. If you edit `app.json` or native config, clear Metro cache:

```bash
npx expo start -c
```

---

## Scripts & Verification Commands

```bash
# Start dev server
npm start
npm run android
npm run ios
npm run web

# TypeScript strict typecheck
npx tsc --noEmit

# Expo SDK & config health check (expect 20/20 passed)
npx expo-doctor

# Verify Android Hermes production JS bundle
npx expo export --platform android --output-dir .expo-verify

# Run unit tests (compiles TS helpers to .test-dist temporarily, runs Node test runner)
npx tsc --ignoreConfig --outDir .test-dist --module commonjs --target es2022 --esModuleInterop --skipLibCheck src/storage/fileStore.ts src/storage/storage.ts src/utils/smartParser.ts src/utils/recurrence.ts
node --test tests/storage.test.mjs tests/phase2.test.mjs
```

Always install Expo/native packages with **`npx expo install <package>`** instead of bare `npm install` so versions remain aligned with SDK 58.

---

## Building the Standalone Android APK (EAS)

`eas.json` is pre-configured with a `preview` profile that generates an installable standalone Android APK (`buildType: "apk"`, `distribution: "internal"`).

1. **Authenticate with Expo** (one-time):
   ```bash
   npx eas-cli@latest login
   npx eas-cli@latest whoami
   ```
2. **Kick off the cloud APK build**:
   ```bash
   npx eas-cli@latest build --platform android --profile preview
   ```
3. Download and install the generated `.apk` directly on your Android phone—no Expo Go or dev server required.

### Identity & Compatibility (`app.json`)
| Field | Value | Notes |
| --- | --- | --- |
| Display Name | `Tweaky` | Visible name on Android launcher |
| Slug | `tick` | Keep unchanged to preserve the linked EAS project |
| Android Package | `com.swayam.tick` | Keep unchanged so APK updates preserve existing user data |
| Version / Code | `1.0.0` / `1` | Increment `versionCode` for future APK updates |
| `allowBackup` | `false` | Keeps app storage strictly local-only on Android |

---

## Developer Guide: Extending Tweaky

Because Tweaky is modular pure TypeScript + React Native, adding features is straightforward:

1. **Add a new field to Tasks or Notes**
   - Add the optional field to `Task` or `Note` in `src/types/models.ts` (keep it optional for backward compatibility with older backups).
   - Default/persist it in `addTask` / `addNote` inside `src/context/AppContext.tsx`.
   - Validate and sanitize it in `sanitizeTask` / `sanitizeNote` inside `src/utils/backup.ts`.
   - Render/edit it inside `QuickAddSheet.tsx`, `TaskDetailModal.tsx`, `TaskRow.tsx`, or `NotesScreen.tsx`.
2. **Add a new persisted collection**
   - Add a key to `STORAGE_KEYS` in `src/storage/storage.ts`.
   - Load it inside `loadAllAppData()` using `readJsonDetailed()` and persist changes via `persistIfChanged()` in `src/context/AppContext.tsx`.
   - Add it to `TickBackupData` (`src/types/models.ts`), `validateBackupData` (`src/utils/backup.ts`), `exportBackupData`, `restoreBackupData`, and `resetAllData` (`src/context/AppContext.tsx`).
3. **Add a new alarm tune**
   - Drop a small `.wav` file into `assets/sounds/`.
   - Register it in `app.json` under `plugins → expo-notifications → sounds`.
   - Map it in `TUNE_SOURCES` (`src/utils/alarmAudio.ts`) and `DEFAULT_TUNES` (`src/components/AlarmConfigPanel.tsx`).
4. **Add a new color or theme token**
   - Edit `lightColors`, `darkColors`, or `TASK_COLORS` in `src/theme/theme.ts`. Always use `blendHex()` for tinted cards on Android to avoid translucent elevation shadows.
5. **Add a new bottom tab**
   - Place a monochrome transparent PNG icon in `assets/icons/`.
   - Create your screen in `src/screens/`.
   - Add the tab entry to `TABS` and render it inside `MainShell` in `App.tsx`.
6. **Check before releasing**
   - Run `npx tsc --noEmit`, `npx expo-doctor`, the unit test suite in `tests/`, and `npx expo export --platform android`.

---

## Important Android Notes & Limitations

- **Expo Go vs Standalone APK**: Data saved while testing in Expo Go lives inside **Expo Go's** storage—not inside the standalone APK. Before switching, export via **More → Share JSON** and import it into the installed APK.
- **Bundled WAV sounds**: In Expo Go, notifications play the phone's `default` notification sound; bundled custom WAV sounds take effect in standalone EAS APK / dev builds.
- **Zero-copy media links**: Linked Focus photos/videos take `0 MB` inside Tweaky. Because Android's `expo-document-picker` does not call `takePersistableUriPermission()`, some Android versions may revoke access to a linked `content://` URI after a full app kill or reboot until re-picked (Tweaky displays a clean *Original photo/video unavailable* state when missing or revoked).
- **Uninstall / Clear Storage**: Uninstalling Tweaky or clearing app data in Android Settings wipes `tweaky_store/` and `tick_backups/`. Periodically save a **Share JSON** copy outside the app.
- **OEM Battery Killers**: On Samsung, Xiaomi/MIUI, OnePlus, or Oppo devices, set Battery Optimization for Tweaky to *Unrestricted* and allow *Notifications* + *Alarms & reminders* so background alarms fire reliably.
- **Do Not Disturb**: Android controls hardware vibration and audio overrides when Do Not Disturb or silent system policies are active.

---

## License

See [LICENSE](LICENSE) for details.
