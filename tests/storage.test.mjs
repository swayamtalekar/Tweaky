import assert from 'node:assert/strict';
import Module from 'node:module';
import test from 'node:test';

// In-memory AsyncStorage and expo-file-system mocks
const asyncStore = new Map();
const fileStore = new Map();
let failNextFileWrite = false;
let delayMs = 0;

function joinUri(...parts) {
  return parts
    .map((p) => (typeof p === 'string' ? p : p.uri))
    .join('/')
    .replace(/\/+/g, '/');
}

class MockDirectory {
  constructor(...parts) {
    this.uri = joinUri(...parts);
  }
  get exists() {
    return true;
  }
  create() {}
  list() {
    return [];
  }
}

class MockFile {
  constructor(...parts) {
    this.uri = joinUri(...parts);
    this.name = this.uri.split('/').pop() || '';
  }
  get exists() {
    return fileStore.has(this.uri);
  }
  get size() {
    return fileStore.has(this.uri) ? Buffer.byteLength(fileStore.get(this.uri), 'utf8') : 0;
  }
  create() {}
  async write(content) {
    if (failNextFileWrite) {
      failNextFileWrite = false;
      throw new Error('Disk full');
    }
    if (delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
    fileStore.set(this.uri, content);
  }
  async text() {
    if (!fileStore.has(this.uri)) throw new Error('ENOENT');
    return fileStore.get(this.uri);
  }
  async move(dest) {
    if (!fileStore.has(this.uri)) throw new Error('ENOENT');
    const data = fileStore.get(this.uri);
    fileStore.set(dest.uri, data);
    fileStore.delete(this.uri);
  }
  delete() {
    fileStore.delete(this.uri);
  }
}

const mockAsyncStorage = {
  async getItem(key) {
    return asyncStore.has(key) ? asyncStore.get(key) : null;
  },
  async setItem(key, value) {
    asyncStore.set(key, value);
  },
};

const origLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === '@react-native-async-storage/async-storage') {
    return { default: mockAsyncStorage, __esModule: true };
  }
  if (request === 'expo-file-system') {
    return {
      Directory: MockDirectory,
      File: MockFile,
      Paths: {
        document: new MockDirectory('file:///docs'),
        availableDiskSpace: 50 * 1024 * 1024 * 1024,
        totalDiskSpace: 128 * 1024 * 1024 * 1024,
      },
      __esModule: true,
    };
  }
  return origLoad.call(this, request, parent, isMain);
};

const {
  STORAGE_KEYS,
  readJsonDetailed,
  writeJson,
  flushAllPendingWrites,
  getLockedCorruptKeys,
  unlockAllCorruptKeys,
  setStorageWriteErrorListener,
} = await import('../.test-dist/storage/storage.js');

const fileUriFor = (key) =>
  `file:/docs/tweaky_store/${key.replace(/[^a-zA-Z0-9._-]/g, '_')}.json`;

test('writeJson stores atomically in document file store and mirrors .bak shadow', async () => {
  asyncStore.clear();
  fileStore.clear();
  unlockAllCorruptKeys();
  await writeJson(STORAGE_KEYS.TASKS, [{ id: '1', title: 'Keep me' }]);
  assert.equal(
    fileStore.get(fileUriFor(STORAGE_KEYS.TASKS)),
    JSON.stringify([{ id: '1', title: 'Keep me' }])
  );
  assert.equal(
    fileStore.get(fileUriFor(`${STORAGE_KEYS.TASKS}_bak`)),
    JSON.stringify([{ id: '1', title: 'Keep me' }])
  );
});

test('seamless migration moves legacy AsyncStorage data into file store without deleting legacy copy', async () => {
  asyncStore.clear();
  fileStore.clear();
  unlockAllCorruptKeys();
  const legacyTasks = [{ id: 'legacy-1', title: 'Old task' }];
  asyncStore.set(STORAGE_KEYS.TASKS, JSON.stringify(legacyTasks));

  const res = await readJsonDetailed(STORAGE_KEYS.TASKS, []);
  assert.deepEqual(res.value, legacyTasks);
  assert.equal(fileStore.get(fileUriFor(STORAGE_KEYS.TASKS)), JSON.stringify(legacyTasks));
  assert.equal(fileStore.get(fileUriFor(`${STORAGE_KEYS.TASKS}_bak`)), JSON.stringify(legacyTasks));
  assert.equal(asyncStore.get(STORAGE_KEYS.TASKS), JSON.stringify(legacyTasks));
});

test('rapid serialized writes always persist the latest payload', async () => {
  asyncStore.clear();
  fileStore.clear();
  unlockAllCorruptKeys();
  delayMs = 5;
  const p1 = writeJson(STORAGE_KEYS.NOTES, [{ id: 'n1', body: 'a' }]);
  const p2 = writeJson(STORAGE_KEYS.NOTES, [{ id: 'n1', body: 'ab' }]);
  const p3 = writeJson(STORAGE_KEYS.NOTES, [{ id: 'n1', body: 'abc' }]);
  await Promise.all([p1, p2, p3]);
  await flushAllPendingWrites();
  delayMs = 0;

  const saved = JSON.parse(fileStore.get(fileUriFor(STORAGE_KEYS.NOTES)));
  assert.equal(saved[0].body, 'abc');
  assert.equal(
    fileStore.get(fileUriFor(STORAGE_KEYS.NOTES)),
    fileStore.get(fileUriFor(`${STORAGE_KEYS.NOTES}_bak`))
  );
});

test('corrupted primary file recovers automatically from shadow backup and quarantines raw string', async () => {
  asyncStore.clear();
  fileStore.clear();
  unlockAllCorruptKeys();
  const good = [{ id: '1', title: 'Important note' }];
  fileStore.set(fileUriFor(STORAGE_KEYS.NOTES), '{broken-json');
  fileStore.set(fileUriFor(`${STORAGE_KEYS.NOTES}_bak`), JSON.stringify(good));

  const res = await readJsonDetailed(STORAGE_KEYS.NOTES, []);
  assert.deepEqual(res.value, good);
  assert.equal(res.issue?.status, 'recovered_shadow');
  assert.equal(fileStore.get(fileUriFor(`${STORAGE_KEYS.NOTES}_corrupt_last`)), '{broken-json');
  assert.equal(fileStore.get(fileUriFor(STORAGE_KEYS.NOTES)), JSON.stringify(good));
  assert.deepEqual(getLockedCorruptKeys(), []);
});

test('double corruption locks key so writeJson cannot overwrite raw data with empty fallback', async () => {
  asyncStore.clear();
  fileStore.clear();
  unlockAllCorruptKeys();
  fileStore.set(fileUriFor(STORAGE_KEYS.TASKS), '{bad-primary');
  fileStore.set(fileUriFor(`${STORAGE_KEYS.TASKS}_bak`), '{bad-shadow');

  const res = await readJsonDetailed(STORAGE_KEYS.TASKS, []);
  assert.deepEqual(res.value, []);
  assert.equal(res.issue?.status, 'corrupted_locked');
  assert.ok(getLockedCorruptKeys().includes(STORAGE_KEYS.TASKS));

  await writeJson(STORAGE_KEYS.TASKS, []);
  assert.equal(fileStore.get(fileUriFor(STORAGE_KEYS.TASKS)), '{bad-primary');

  await writeJson(STORAGE_KEYS.TASKS, [{ id: 'restored' }], { force: true });
  assert.equal(fileStore.get(fileUriFor(STORAGE_KEYS.TASKS)), JSON.stringify([{ id: 'restored' }]));
  assert.deepEqual(getLockedCorruptKeys(), []);
});

test('write failures notify the error listener instead of failing silently', async () => {
  asyncStore.clear();
  fileStore.clear();
  unlockAllCorruptKeys();
  let capturedKey = null;
  setStorageWriteErrorListener((key) => {
    capturedKey = key;
  });
  failNextFileWrite = true;
  await writeJson(STORAGE_KEYS.LISTS, [{ id: 'inbox', name: 'Inbox' }]);
  setStorageWriteErrorListener(null);
  assert.equal(capturedKey, STORAGE_KEYS.LISTS);
});
