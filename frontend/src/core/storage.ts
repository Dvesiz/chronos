import { CURRENT_SCHEMA_VERSION, normalizeState } from './migration';
import type { ChronosState, StateBackupEntry } from './types';

export const STORE = 'chronos.state.v1';
export const STATE_META_KEY = 'chronos.state.meta.v1';
export const LOCAL_REVISION_KEY = 'chronos.state.local-revision.v1';
export const BACKUPS_KEY = 'chronos.state.backups.v1';
export const MAX_BACKUPS = 5;
export const STATE_DB = 'chronos-state-v1';

let stateDbPromise: Promise<IDBDatabase | null> | null = null;
let stateWriteChain: Promise<unknown> = Promise.resolve();

export function resetStateDbCacheForTest(): void {
  stateDbPromise = null;
  stateWriteChain = Promise.resolve();
}

function indexedDbApi(): IDBFactory | null {
  try {
    return typeof window !== 'undefined' && window.indexedDB ? window.indexedDB : null;
  } catch {
    return null;
  }
}

export function openStateDb(): Promise<IDBDatabase | null> {
  const indexedDb = indexedDbApi();
  if (!indexedDb) return Promise.resolve(null);
  if (stateDbPromise) return stateDbPromise;
  stateDbPromise = new Promise((resolve) => {
    try {
      const req = indexedDb.open(STATE_DB, 1);
      req.onupgradeneeded = () => {
        const names = req.result.objectStoreNames;
        if (!names || typeof names.contains !== 'function' || !names.contains('state')) {
          req.result.createObjectStore('state', { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return stateDbPromise;
}

interface IndexedStateRecord {
  key: string;
  state: unknown;
  savedAt: number;
  localRevision: number;
  schemaVersion: number;
}

export function readStateIndexedDb(db: IDBDatabase | null): Promise<IndexedStateRecord | null> {
  if (!db) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = db.transaction('state', 'readonly').objectStore('state').get('current');
      req.onsuccess = () => resolve((req.result as IndexedStateRecord) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function saveStateIndexedDb(
  snapshot: ChronosState,
  savedAt: number,
  revision: number
): Promise<boolean> {
  let copy: ChronosState;
  try {
    copy = JSON.parse(JSON.stringify(snapshot)) as ChronosState;
  } catch {
    return Promise.resolve(false);
  }
  const run = stateWriteChain
    .catch(() => undefined)
    .then(() =>
      openStateDb().then((db) => {
        if (!db) return false;
        return new Promise<boolean>((resolve) => {
          try {
            const tx = db.transaction('state', 'readwrite');
            tx.objectStore('state').put({
              key: 'current',
              state: copy,
              savedAt: savedAt || Date.now(),
              localRevision: Number(revision || 0),
              schemaVersion: copy.schemaVersion || CURRENT_SCHEMA_VERSION,
            });
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
            tx.onabort = () => resolve(false);
          } catch {
            resolve(false);
          }
        });
      })
    );
  stateWriteChain = run;
  return run;
}

export function clearStateIndexedDb(): Promise<boolean> {
  const run = stateWriteChain
    .catch(() => undefined)
    .then(() =>
      openStateDb().then((db) => {
        if (!db) return false;
        return new Promise<boolean>((resolve) => {
          try {
            const tx = db.transaction('state', 'readwrite');
            tx.objectStore('state').delete('current');
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
            tx.onabort = () => resolve(false);
          } catch {
            resolve(false);
          }
        });
      })
    );
  stateWriteChain = run;
  return run;
}

export function storedStateMeta(): { savedAt?: number; localRevision?: number; schemaVersion?: number; fingerprint?: string } {
  try {
    return JSON.parse(localStorage.getItem(STATE_META_KEY) || 'null') || {};
  } catch {
    return {};
  }
}

export function stateFingerprint(value: unknown): string {
  let text = '';
  try {
    text = JSON.stringify(value) || '';
  } catch {
    return '';
  }
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

export function localRevision(): number {
  try {
    return Number(localStorage.getItem(LOCAL_REVISION_KEY) || 0);
  } catch {
    return 0;
  }
}

export function loadStateSync(): ChronosState {
  let s: unknown = null;
  try {
    s = JSON.parse(localStorage.getItem(STORE) || 'null');
  } catch {
    s = null;
  }
  return normalizeState(s);
}

async function resolveStateFromDb(): Promise<ChronosState> {
  const db = await openStateDb();
  const record = await readStateIndexedDb(db);
  const fallback = loadStateSync();
  let rawLocal: unknown = null;
  try {
    rawLocal = JSON.parse(localStorage.getItem(STORE) || 'null');
  } catch {
    rawLocal = null;
  }
  const meta = storedStateMeta();
  const localSavedAt = Number(meta.savedAt || 0);
  const indexedSavedAt = Number(record?.savedAt || 0);
  const localChangedOutsideSave = !!(
    rawLocal &&
    meta.fingerprint &&
    stateFingerprint(rawLocal) !== meta.fingerprint
  );

  if (record && record.state && !localChangedOutsideSave && (!rawLocal || indexedSavedAt >= localSavedAt)) {
    return normalizeState(record.state);
  }

  const savedAt = Date.now();
  saveStateIndexedDb(fallback, savedAt, localRevision()).catch(() => undefined);
  try {
    localStorage.setItem(
      STATE_META_KEY,
      JSON.stringify({
        savedAt,
        localRevision: localRevision(),
        schemaVersion: fallback.schemaVersion,
        fingerprint: stateFingerprint(fallback),
      })
    );
  } catch {
    // ignore quota error
  }
  return normalizeState(fallback);
}

export async function loadStateAsync(): Promise<ChronosState> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (locks && typeof locks.request === 'function') {
    return locks.request('chronos-state-load', { mode: 'shared', ifAvailable: false }, async (lock) => {
      if (!lock) return loadStateSync();
      return resolveStateFromDb();
    });
  }
  return resolveStateFromDb();
}

export function persistStateNow(
  nextState: ChronosState,
  onFailure?: (err: unknown) => void
): number {
  const savedAt = Date.now();
  const nextLocalRevision = localRevision() + 1;
  try {
    localStorage.setItem(STORE, JSON.stringify(nextState));
    localStorage.setItem(
      STATE_META_KEY,
      JSON.stringify({
        savedAt,
        localRevision: nextLocalRevision,
        schemaVersion: nextState.schemaVersion,
        fingerprint: stateFingerprint(nextState),
      })
    );
    localStorage.setItem(LOCAL_REVISION_KEY, String(nextLocalRevision));
  } catch (e) {
    onFailure?.(e);
    if (typeof window !== 'undefined' && window.ChronosReport) {
      window.ChronosReport.report('local_storage', e, { where: 'save' });
    }
  }
  saveStateIndexedDb(nextState, savedAt, nextLocalRevision).catch(() => undefined);
  if (typeof window !== 'undefined' && window.Native?.saveState) {
    try {
      window.Native.saveState(JSON.stringify(nextState));
    } catch {
      // ignore native backup errors
    }
  }
  return nextLocalRevision;
}

export function withExclusiveStateSaveLock(work: () => void): void {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (locks && typeof locks.request === 'function') {
    locks
      .request('chronos-state-save', { mode: 'exclusive', ifAvailable: false }, () => {
        work();
      })
      .catch(() => work());
  } else {
    work();
  }
}

export function saveBackupSnapshot(snapshot: ChronosState, reason: string): boolean {
  try {
    const current = JSON.parse(localStorage.getItem(BACKUPS_KEY) || '[]') as StateBackupEntry[];
    const next = [
      { at: Date.now(), reason: reason || 'manual', state: JSON.parse(JSON.stringify(snapshot)) as ChronosState },
      ...(Array.isArray(current) ? current : []),
    ].filter((item, index) => item && item.state && index < MAX_BACKUPS);
    localStorage.setItem(BACKUPS_KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export function readCloudBackups(): StateBackupEntry[] {
  try {
    const list = JSON.parse(localStorage.getItem(BACKUPS_KEY) || '[]');
    if (Array.isArray(list)) return list.filter((item): item is StateBackupEntry => !!item && !!item.state);
    if (list && (list as StateBackupEntry).state) return [list as StateBackupEntry];
    return [];
  } catch {
    return [];
  }
}

export function backupReasonLabel(reason: string): string {
  const map: Record<string, string> = {
    login: '登录同步前',
    boot: '启动同步前',
    poll: '云端更新前',
    rebase: '合并云端冲突前',
    upload: '上传回写前',
    cloud_overwrite: '云端同步前',
    import: '导入数据前',
    restore: '恢复备份前',
    manual: '手动备份',
  };
  return map[reason] || '同步前留存';
}

export function validateImportPayload(raw: unknown): Record<string, unknown> {
  let obj = raw as Record<string, unknown>;
  if (obj && typeof obj === 'object' && obj.app === 'Chronos' && obj.state) {
    obj = obj.state as Record<string, unknown>;
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new Error('文件内容不是有效的 JSON 数据');
  }
  if (!obj.days && !Array.isArray(obj.template)) {
    throw new Error('缺少计划或学习记录');
  }
  return obj;
}

export function buildExportFilename(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `chronos-data-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}.json`;
}
