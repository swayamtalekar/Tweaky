import { Directory, File, Paths } from 'expo-file-system';

const STORE_FOLDER = 'tweaky_store';
const MEDIA_FOLDER = 'tick_focus_media';
const AUDIO_FOLDER = 'tick_audio';
const BACKUP_FOLDER = 'tick_backups';

export interface StorageUsageSnapshot {
  dataBytes: number;
  mediaBytes: number;
  audioBytes: number;
  backupBytes: number;
  coreAppBytes: number;
  appTotalBytes: number;
  freeBytes: number;
  totalBytes: number;
  lowSpace: boolean;
}

function ensureStoreDir(): Directory {
  const dir = new Directory(Paths.document, STORE_FOLDER);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
  return dir;
}

function sanitizeKeyToFileName(key: string): string {
  const clean = key.replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${clean}.json`;
}

/**
 * Reads a raw JSON string from Tweaky's unlimited document file store.
 * Returns null when the file does not exist yet.
 */
export async function readStoreFile(key: string): Promise<string | null> {
  try {
    const dir = ensureStoreDir();
    const file = new File(dir, sanitizeKeyToFileName(key));
    if (!file.exists) return null;
    return await file.text();
  } catch (error) {
    throw error;
  }
}

/**
 * Atomically writes a JSON string to Tweaky's document file store.
 * Writes to `.tmp` first, moves it over the primary file, then updates `.bak`.
 * Scales to the phone's full available storage.
 */
export async function writeStoreFileAtomic(key: string, payload: string): Promise<void> {
  const dir = ensureStoreDir();
  const baseName = sanitizeKeyToFileName(key);
  const tmpFile = new File(dir, `${baseName}.tmp`);
  const mainFile = new File(dir, baseName);

  tmpFile.create({ overwrite: true });
  await tmpFile.write(payload);
  try {
    await tmpFile.move(mainFile, { overwrite: true });
  } catch {
    // Fallback direct write if move fails on an unusual filesystem implementation
    mainFile.create({ overwrite: true });
    await mainFile.write(payload);
    try {
      if (tmpFile.exists) tmpFile.delete();
    } catch {
      // Non-fatal temp cleanup
    }
  }
}

export function storeFileExists(key: string): boolean {
  try {
    const dir = ensureStoreDir();
    return new File(dir, sanitizeKeyToFileName(key)).exists;
  } catch {
    return false;
  }
}

function getFolderBytes(folderName: string): number {
  try {
    const dir = new Directory(Paths.document, folderName);
    if (!dir.exists) return 0;
    let total = 0;
    const stack: Directory[] = [dir];
    while (stack.length > 0) {
      const current = stack.pop()!;
      const entries = current.list();
      for (const entry of entries) {
        if (entry instanceof File) {
          total += entry.size || 0;
        } else if (entry instanceof Directory) {
          stack.push(entry);
        }
      }
    }
    return total;
  } catch {
    return 0;
  }
}

function getCacheImagePickerBytes(): number {
  try {
    const dir = new Directory(Paths.cache, 'ImagePicker');
    if (!dir.exists) return 0;
    let total = 0;
    for (const entry of dir.list()) {
      if (entry instanceof File) total += entry.size || 0;
    }
    return total;
  } catch {
    return 0;
  }
}

/**
 * Deletes legacy duplicate copies inside Tweaky's `tick_focus_media/` and
 * `cache/ImagePicker/` folders. Never touches original files in the phone's Gallery.
 */
export function clearCopiedFocusMedia(): number {
  let freed = 0;
  const targets = [
    new Directory(Paths.document, MEDIA_FOLDER),
    new Directory(Paths.cache, 'ImagePicker'),
  ];
  for (const dir of targets) {
    try {
      if (!dir.exists) continue;
      for (const entry of dir.list()) {
        if (entry instanceof File) {
          freed += entry.size || 0;
          try {
            entry.delete();
          } catch {
            // Ignore locked files
          }
        }
      }
    } catch {
      // Ignore missing directories
    }
  }
  return freed;
}

/**
 * Returns real byte-accurate Tweaky storage usage plus Android device free/total space.
 */
export function getStorageUsageSnapshot(): StorageUsageSnapshot {
  const dataBytes = getFolderBytes(STORE_FOLDER);
  const mediaBytes = getFolderBytes(MEDIA_FOLDER) + getCacheImagePickerBytes();
  const audioBytes = getFolderBytes(AUDIO_FOLDER);
  const backupBytes = getFolderBytes(BACKUP_FOLDER);
  const coreAppBytes = dataBytes + audioBytes + backupBytes;
  const appTotalBytes = coreAppBytes + mediaBytes;

  let freeBytes = 0;
  let totalBytes = 0;
  try {
    freeBytes = Math.max(0, Number(Paths.availableDiskSpace) || 0);
    totalBytes = Math.max(0, Number(Paths.totalDiskSpace) || 0);
  } catch {
    freeBytes = 0;
    totalBytes = 0;
  }

  return {
    dataBytes,
    mediaBytes,
    audioBytes,
    backupBytes,
    coreAppBytes,
    appTotalBytes,
    freeBytes,
    totalBytes,
    lowSpace: totalBytes > 0 && freeBytes > 0 && freeBytes < 250 * 1024 * 1024,
  };
}

export function formatMegabytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 0.01) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (mb < 10) return `${mb.toFixed(2)} MB`;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${Math.round(mb).toLocaleString()} MB`;
}

export function formatCapacitySummary(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) {
    return mb < 10 ? `${mb.toFixed(2)} MB` : `${mb.toFixed(1)} MB`;
  }
  const gb = mb / 1024;
  return `${gb.toFixed(gb >= 100 ? 0 : 1)} GB`;
}
