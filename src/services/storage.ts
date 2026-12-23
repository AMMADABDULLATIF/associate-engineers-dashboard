import { STORAGE_KEYS } from '../constants/defaults';
import type {
  CompanySecurityMeta,
  CumulativeMaterialStat,
  DailyDraftPayload,
  DailyLogRecord,
  ExpenseRecord,
  MachineryRecord,
  MaterialEntry,
  MilestoneRecord,
  SiteRecord,
  StoredUserSession,
  ThemeMode,
} from '../types';

export function getLocalTodayDate(): string {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}

export function normalizeLoginText(value: string | undefined | null): string {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase();
}

export function makeSiteId(siteName: string): string {
  return 'site_' + siteName.toLowerCase().replace(/[^a-z0-9]/g, '_');
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    console.warn('localStorage write warning:', err);
    return false;
  }
}

export function getStoredTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME);
    return saved === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function setStoredTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(STORAGE_KEYS.THEME, theme);
  } catch {
    // ignore storage errors
  }
}

export function getSitesList(): SiteRecord[] {
  const list = readJson<SiteRecord[]>(STORAGE_KEYS.SITES, []);
  return Array.isArray(list) ? list : [];
}

export function saveSitesList(sites: SiteRecord[]): void {
  writeJson(STORAGE_KEYS.SITES, sites);
}

export function upsertStoredSite(site: SiteRecord): SiteRecord[] {
  const sites = getSitesList();
  const normName = normalizeLoginText(site.name);
  const idx = sites.findIndex(
    (s) =>
      (s.id && site.id && s.id === site.id) ||
      normalizeLoginText(s.name) === normName
  );
  if (idx >= 0) {
    sites[idx] = { ...sites[idx], ...site };
  } else {
    sites.push(site);
  }
  saveSitesList(sites);
  return sites;
}

export function getStoredSession(): StoredUserSession | null {
  const parsed = readJson<StoredUserSession | null>(STORAGE_KEYS.SESSION, null);
  if (parsed && parsed.site && parsed.user) return parsed;
  return null;
}

export function saveStoredSession(session: StoredUserSession): void {
  writeJson(STORAGE_KEYS.SESSION, session);
}

export function clearStoredSession(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.SESSION);
  } catch {
    // ignore
  }
}

export function getCachedSecurityMeta(): {
  configured: boolean;
  meta: CompanySecurityMeta | null;
} | null {
  const cached = readJson<{
    configured?: boolean;
    meta?: CompanySecurityMeta | null;
  } | null>(STORAGE_KEYS.SECURITY_META, null);
  if (!cached || typeof cached.configured !== 'boolean') return null;
  return {
    configured: cached.configured,
    meta: cached.meta || null,
  };
}

export function saveCachedSecurityMeta(
  configured: boolean,
  meta: CompanySecurityMeta | null
): void {
  writeJson(STORAGE_KEYS.SECURITY_META, {
    configured: Boolean(configured),
    meta: meta || null,
    cachedAt: new Date().toISOString(),
  });
}

export interface OfflineSiteAuthRecord {
  siteId: string;
  siteKeyHash?: string;
  supervisor?: string;
  updatedAt: string;
}

export interface OfflineAuthVault {
  masterKeyHash?: string;
  masterUpdatedAt?: string;
  sites: Record<string, OfflineSiteAuthRecord>;
}

const OFFLINE_AUTH_DB_NAME = 'AE_OFFLINE_AUTH_DB';
const OFFLINE_AUTH_DB_VERSION = 2;
const OFFLINE_AUTH_STORE = 'auth_vault';
const OFFLINE_SITE_DATA_STORE = 'site_collections';
const OFFLINE_PENDING_SYNC_STORE = 'pending_sync';
const OFFLINE_AUTH_RECORD_KEY = 'vault';

export type OfflineSyncCollection =
  | 'logs'
  | 'machinery'
  | 'milestones'
  | 'materials'
  | 'expenses';

export interface PendingSyncItem {
  key: string;
  siteId: string;
  collection: OfflineSyncCollection;
  docId: string;
  action: 'upsert' | 'delete';
  payload?: any;
  isNewLog?: boolean;
  oldDate?: string | null;
  targetDate?: string | null;
  queuedAt: number;
}

function normalizeOfflineVault(raw: unknown): OfflineAuthVault {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Partial<OfflineAuthVault>;
  const sitesInput =
    data.sites && typeof data.sites === 'object' ? data.sites : {};
  const cleanSites: Record<string, OfflineSiteAuthRecord> = {};
  Object.entries(sitesInput).forEach(([siteId, rec]) => {
    if (rec && typeof rec === 'object' && siteId) {
      cleanSites[siteId] = {
        siteId,
        siteKeyHash:
          typeof rec.siteKeyHash === 'string' ? rec.siteKeyHash : undefined,
        supervisor:
          typeof rec.supervisor === 'string' ? rec.supervisor : undefined,
        updatedAt:
          typeof rec.updatedAt === 'string' ? rec.updatedAt : '',
      };
    }
  });
  return {
    masterKeyHash:
      typeof data.masterKeyHash === 'string' ? data.masterKeyHash : undefined,
    masterUpdatedAt:
      typeof data.masterUpdatedAt === 'string'
        ? data.masterUpdatedAt
        : undefined,
    sites: cleanSites,
  };
}

function mergeOfflineVaults(
  a: OfflineAuthVault,
  b: OfflineAuthVault
): OfflineAuthVault {
  const pickMaster =
    (b.masterUpdatedAt || '') > (a.masterUpdatedAt || '') || !a.masterKeyHash
      ? b.masterKeyHash
        ? { hash: b.masterKeyHash, updatedAt: b.masterUpdatedAt }
        : { hash: a.masterKeyHash, updatedAt: a.masterUpdatedAt }
      : { hash: a.masterKeyHash, updatedAt: a.masterUpdatedAt };

  const mergedSites: Record<string, OfflineSiteAuthRecord> = { ...a.sites };
  Object.entries(b.sites).forEach(([siteId, recB]) => {
    const recA = mergedSites[siteId];
    if (!recA || (recB.updatedAt || '') > (recA.updatedAt || '')) {
      mergedSites[siteId] = recB;
    }
  });

  return {
    masterKeyHash: pickMaster.hash,
    masterUpdatedAt: pickMaster.updatedAt,
    sites: mergedSites,
  };
}

let cachedOfflineDbPromise: Promise<IDBDatabase | null> | null = null;

function openOfflineAuthDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }
  if (cachedOfflineDbPromise) {
    return cachedOfflineDbPromise;
  }

  cachedOfflineDbPromise = new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cachedOfflineDbPromise = null;
        resolve(null);
      }
    }, 2800);

    try {
      const req = window.indexedDB.open(
        OFFLINE_AUTH_DB_NAME,
        OFFLINE_AUTH_DB_VERSION
      );
      req.onupgradeneeded = () => {
        try {
          const db = req.result;
          if (!db.objectStoreNames.contains(OFFLINE_AUTH_STORE)) {
            db.createObjectStore(OFFLINE_AUTH_STORE);
          }
          if (!db.objectStoreNames.contains(OFFLINE_SITE_DATA_STORE)) {
            db.createObjectStore(OFFLINE_SITE_DATA_STORE);
          }
          if (!db.objectStoreNames.contains(OFFLINE_PENDING_SYNC_STORE)) {
            db.createObjectStore(OFFLINE_PENDING_SYNC_STORE);
          }
        } catch {
          // ignore upgrade errors
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          cachedOfflineDbPromise = null;
        };
        db.onversionchange = () => {
          cachedOfflineDbPromise = null;
          try {
            db.close();
          } catch {
            // ignore
          }
        };
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(db);
        }
      };
      req.onerror = () => {
        cachedOfflineDbPromise = null;
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(null);
        }
      };
      req.onblocked = () => {
        cachedOfflineDbPromise = null;
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(null);
        }
      };
    } catch {
      cachedOfflineDbPromise = null;
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(null);
      }
    }
  });

  return cachedOfflineDbPromise;
}

async function readVaultFromIndexedDb(): Promise<OfflineAuthVault | null> {
  const db = await openOfflineAuthDb();
  if (!db) return null;
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, 2000);

    try {
      const tx = db.transaction(OFFLINE_AUTH_STORE, 'readonly');
      const store = tx.objectStore(OFFLINE_AUTH_STORE);
      const req = store.get(OFFLINE_AUTH_RECORD_KEY);
      req.onsuccess = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(req.result ? normalizeOfflineVault(req.result) : null);
        }
      };
      req.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(null);
        }
      };
      tx.onabort = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(null);
        }
      };
    } catch {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(null);
      }
    }
  });
}

async function writeVaultToIndexedDb(vault: OfflineAuthVault): Promise<void> {
  const db = await openOfflineAuthDb();
  if (!db) return;
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve();
      }
    }, 2000);

    try {
      const tx = db.transaction(OFFLINE_AUTH_STORE, 'readwrite');
      const store = tx.objectStore(OFFLINE_AUTH_STORE);
      store.put(vault, OFFLINE_AUTH_RECORD_KEY);
      tx.oncomplete = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve();
        }
      };
      tx.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve();
        }
      };
      tx.onabort = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve();
        }
      };
    } catch {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve();
      }
    }
  });
}

export async function getOfflineAuthVault(): Promise<OfflineAuthVault> {
  const lsVault = normalizeOfflineVault(
    readJson<OfflineAuthVault | null>(STORAGE_KEYS.OFFLINE_AUTH, null)
  );
  const idbVault = await readVaultFromIndexedDb();
  if (!idbVault) return lsVault;
  const merged = mergeOfflineVaults(lsVault, idbVault);
  writeJson(STORAGE_KEYS.OFFLINE_AUTH, merged);
  return merged;
}

export async function saveOfflineMasterHash(
  masterKeyHash: string
): Promise<void> {
  const cleanHash = String(masterKeyHash || '').trim();
  if (!cleanHash) return;
  const current = await getOfflineAuthVault();
  const next: OfflineAuthVault = {
    ...current,
    masterKeyHash: cleanHash,
    masterUpdatedAt: new Date().toISOString(),
  };
  writeJson(STORAGE_KEYS.OFFLINE_AUTH, next);
  await writeVaultToIndexedDb(next);
}

export async function saveOfflineSiteAuth(
  siteId: string,
  siteKeyHash: string,
  supervisor?: string
): Promise<void> {
  const cleanSiteId = String(siteId || '').trim();
  const cleanHash = String(siteKeyHash || '').trim();
  if (!cleanSiteId || !cleanHash) return;
  const current = await getOfflineAuthVault();
  const prevSite = current.sites[cleanSiteId];
  const next: OfflineAuthVault = {
    ...current,
    sites: {
      ...current.sites,
      [cleanSiteId]: {
        siteId: cleanSiteId,
        siteKeyHash: cleanHash,
        supervisor:
          typeof supervisor === 'string' && supervisor.trim()
            ? supervisor.trim()
            : prevSite?.supervisor,
        updatedAt: new Date().toISOString(),
      },
    },
  };
  writeJson(STORAGE_KEYS.OFFLINE_AUTH, next);
  await writeVaultToIndexedDb(next);
}

export async function clearOfflineAuthVault(): Promise<void> {
  try {
    localStorage.removeItem(STORAGE_KEYS.OFFLINE_AUTH);
  } catch {
    // ignore
  }
  const db = await openOfflineAuthDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const timer = window.setTimeout(resolve, 1200);
    try {
      const stores = [
        OFFLINE_AUTH_STORE,
        OFFLINE_SITE_DATA_STORE,
        OFFLINE_PENDING_SYNC_STORE,
      ].filter((name) => db.objectStoreNames.contains(name));
      if (!stores.length) {
        window.clearTimeout(timer);
        resolve();
        return;
      }
      const tx = db.transaction(stores, 'readwrite');
      stores.forEach((name) => {
        tx.objectStore(name).clear();
      });
      tx.oncomplete = () => {
        window.clearTimeout(timer);
        resolve();
      };
      tx.onerror = () => {
        window.clearTimeout(timer);
        resolve();
      };
      tx.onabort = () => {
        window.clearTimeout(timer);
        resolve();
      };
    } catch {
      window.clearTimeout(timer);
      resolve();
    }
  });
}

async function readIdbStoreValue<T>(
  storeName: string,
  key: string
): Promise<T | null> {
  const db = await openOfflineAuthDb();
  if (!db || !db.objectStoreNames.contains(storeName)) {
    return null;
  }
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, 2400);
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve((req.result as T) ?? null);
        }
      };
      req.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(null);
        }
      };
      tx.onabort = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(null);
        }
      };
    } catch {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(null);
      }
    }
  });
}

async function writeIdbStoreValue(
  storeName: string,
  key: string,
  value: unknown
): Promise<void> {
  const db = await openOfflineAuthDb();
  if (!db || !db.objectStoreNames.contains(storeName)) {
    return;
  }
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve();
      }
    }, 2400);
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value, key);
      tx.oncomplete = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve();
        }
      };
      tx.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve();
        }
      };
      tx.onabort = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve();
        }
      };
    } catch {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve();
      }
    }
  });
}

async function deleteIdbStoreKey(storeName: string, key: string): Promise<void> {
  const db = await openOfflineAuthDb();
  if (!db || !db.objectStoreNames.contains(storeName)) {
    return;
  }
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve();
      }
    }, 2000);
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve();
        }
      };
      tx.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve();
        }
      };
      tx.onabort = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve();
        }
      };
    } catch {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve();
      }
    }
  });
}

async function readAllPendingIdb(): Promise<PendingSyncItem[]> {
  const db = await openOfflineAuthDb();
  if (!db || !db.objectStoreNames.contains(OFFLINE_PENDING_SYNC_STORE)) {
    return [];
  }
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve([]);
      }
    }, 2400);
    try {
      const tx = db.transaction(OFFLINE_PENDING_SYNC_STORE, 'readonly');
      const req = tx.objectStore(OFFLINE_PENDING_SYNC_STORE).getAll();
      req.onsuccess = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(Array.isArray(req.result) ? req.result : []);
        }
      };
      req.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve([]);
        }
      };
      tx.onabort = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve([]);
        }
      };
    } catch {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve([]);
      }
    }
  });
}

const PENDING_SYNC_LS_KEY = 'AE_PENDING_SYNC_QUEUE_V1';

function readPendingSyncLs(): PendingSyncItem[] {
  const arr = readJson<PendingSyncItem[]>(PENDING_SYNC_LS_KEY, []);
  return Array.isArray(arr) ? arr : [];
}

function writePendingSyncLs(items: PendingSyncItem[]): void {
  writeJson(PENDING_SYNC_LS_KEY, items);
}

export function makePendingSyncKey(
  siteId: string,
  collection: OfflineSyncCollection,
  docId: string
): string {
  return `${siteId}::${collection}::${docId}`;
}

export async function enqueuePendingSync(
  item: Omit<PendingSyncItem, 'key'>
): Promise<void> {
  const key = makePendingSyncKey(item.siteId, item.collection, item.docId);
  const fullItem: PendingSyncItem = { ...item, key };

  const currentLs = readPendingSyncLs().filter((x) => x.key !== key);
  currentLs.push(fullItem);
  writePendingSyncLs(currentLs);

  await writeIdbStoreValue(OFFLINE_PENDING_SYNC_STORE, key, fullItem);
}

export async function removePendingSync(
  siteId: string,
  collection: OfflineSyncCollection,
  docId: string,
  expectedQueuedAt?: number
): Promise<void> {
  const key = makePendingSyncKey(siteId, collection, docId);
  const currentLs = readPendingSyncLs();
  const targetLs = currentLs.find((x) => x.key === key);
  if (
    expectedQueuedAt !== undefined &&
    targetLs &&
    targetLs.queuedAt > expectedQueuedAt
  ) {
    // A newer offline edit replaced this queued item while the earlier upload was in flight
    return;
  }

  writePendingSyncLs(currentLs.filter((x) => x.key !== key));

  if (expectedQueuedAt !== undefined) {
    const existingIdb = await readIdbStoreValue<PendingSyncItem>(
      OFFLINE_PENDING_SYNC_STORE,
      key
    );
    if (existingIdb && existingIdb.queuedAt > expectedQueuedAt) {
      return;
    }
  }
  await deleteIdbStoreKey(OFFLINE_PENDING_SYNC_STORE, key);
}

export async function getPendingSyncForSite(
  siteId: string
): Promise<PendingSyncItem[]> {
  const lsItems = readPendingSyncLs().filter((x) => x.siteId === siteId);
  const idbItems = (await readAllPendingIdb()).filter(
    (x) => x.siteId === siteId
  );
  const byKey = new Map<string, PendingSyncItem>();
  lsItems.forEach((item) => byKey.set(item.key, item));
  idbItems.forEach((item) => {
    const prev = byKey.get(item.key);
    if (!prev || item.queuedAt >= prev.queuedAt) {
      byKey.set(item.key, item);
    }
  });
  return Array.from(byKey.values()).sort((a, b) => a.queuedAt - b.queuedAt);
}

export function applyPendingToCollection<T extends { id: string }>(
  collection: OfflineSyncCollection,
  items: T[],
  pendingItems: PendingSyncItem[]
): T[] {
  const relevant = pendingItems.filter((p) => p.collection === collection);
  if (!relevant.length) return items;

  const next = [...items];
  relevant.forEach((p) => {
    const idx = next.findIndex((entry) => entry.id === p.docId);
    if (p.action === 'delete') {
      if (idx >= 0) next.splice(idx, 1);
    } else if (p.action === 'upsert' && p.payload) {
      const mergedItem = { id: p.docId, ...p.payload } as T;
      if (idx >= 0) {
        next[idx] = { ...next[idx], ...mergedItem };
      } else {
        next.unshift(mergedItem);
      }
    }
  });

  if (collection === 'materials') {
    next.sort((a: any, b: any) => {
      const dateDiff = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateDiff !== 0) return dateDiff;
      return String(a.materialName || '').localeCompare(
        String(b.materialName || '')
      );
    });
  } else if (collection === 'expenses') {
    next.sort((a: any, b: any) => {
      const dateDiff = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateDiff !== 0) return dateDiff;
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });
  }

  return next;
}

export function getSiteLogs(siteId: string): DailyLogRecord[] {
  const list = readJson<DailyLogRecord[]>(STORAGE_KEYS.LOGS_PREFIX + siteId, []);
  return Array.isArray(list) ? list : [];
}

export function saveSiteLogs(siteId: string, logs: DailyLogRecord[]): void {
  const key = STORAGE_KEYS.LOGS_PREFIX + siteId;
  const saved = writeJson(key, logs);
  if (!saved && Array.isArray(logs)) {
    // If embedded base64 photos exceed ~5MB localStorage quota, keep full logs in IndexedDB
    // and store slim metadata copy in localStorage so Materials/Machinery/Milestones never fail quota
    const slimLogs = logs.map((l) => ({ ...l, images: [] }));
    writeJson(key, slimLogs);
  }
  void writeIdbStoreValue(OFFLINE_SITE_DATA_STORE, key, logs);
}

export async function getSiteLogsOffline(
  siteId: string
): Promise<DailyLogRecord[]> {
  const key = STORAGE_KEYS.LOGS_PREFIX + siteId;
  const idbList = await readIdbStoreValue<DailyLogRecord[]>(
    OFFLINE_SITE_DATA_STORE,
    key
  );
  if (Array.isArray(idbList) && idbList.length > 0) {
    return idbList;
  }
  return getSiteLogs(siteId);
}

export function getSiteMachinery(siteId: string): MachineryRecord[] {
  const list = readJson<MachineryRecord[]>(
    STORAGE_KEYS.MACHINERY_PREFIX + siteId,
    []
  );
  return Array.isArray(list) ? list : [];
}

export function saveSiteMachinery(
  siteId: string,
  machinery: MachineryRecord[]
): void {
  const key = STORAGE_KEYS.MACHINERY_PREFIX + siteId;
  writeJson(key, machinery);
  void writeIdbStoreValue(OFFLINE_SITE_DATA_STORE, key, machinery);
}

export async function getSiteMachineryOffline(
  siteId: string
): Promise<MachineryRecord[]> {
  const key = STORAGE_KEYS.MACHINERY_PREFIX + siteId;
  const idbList = await readIdbStoreValue<MachineryRecord[]>(
    OFFLINE_SITE_DATA_STORE,
    key
  );
  if (Array.isArray(idbList) && idbList.length > 0) {
    return idbList;
  }
  return getSiteMachinery(siteId);
}

export function getSiteMilestones(siteId: string): MilestoneRecord[] {
  const list = readJson<MilestoneRecord[]>(
    STORAGE_KEYS.MILESTONES_PREFIX + siteId,
    []
  );
  return Array.isArray(list) ? list : [];
}

export function saveSiteMilestones(
  siteId: string,
  milestones: MilestoneRecord[]
): void {
  const key = STORAGE_KEYS.MILESTONES_PREFIX + siteId;
  writeJson(key, milestones);
  void writeIdbStoreValue(OFFLINE_SITE_DATA_STORE, key, milestones);
}

export async function getSiteMilestonesOffline(
  siteId: string
): Promise<MilestoneRecord[]> {
  const key = STORAGE_KEYS.MILESTONES_PREFIX + siteId;
  const idbList = await readIdbStoreValue<MilestoneRecord[]>(
    OFFLINE_SITE_DATA_STORE,
    key
  );
  if (Array.isArray(idbList) && idbList.length > 0) {
    return idbList;
  }
  return getSiteMilestones(siteId);
}

export function getSiteMaterials(siteId: string): MaterialEntry[] {
  const list = readJson<MaterialEntry[]>(
    STORAGE_KEYS.MATERIALS_PREFIX + siteId,
    []
  );
  return Array.isArray(list) ? list : [];
}

export function saveSiteMaterials(
  siteId: string,
  materials: MaterialEntry[]
): void {
  const key = STORAGE_KEYS.MATERIALS_PREFIX + siteId;
  writeJson(key, materials);
  void writeIdbStoreValue(OFFLINE_SITE_DATA_STORE, key, materials);
}

export async function getSiteMaterialsOffline(
  siteId: string
): Promise<MaterialEntry[]> {
  const key = STORAGE_KEYS.MATERIALS_PREFIX + siteId;
  const idbList = await readIdbStoreValue<MaterialEntry[]>(
    OFFLINE_SITE_DATA_STORE,
    key
  );
  if (Array.isArray(idbList) && idbList.length > 0) {
    return idbList;
  }
  return getSiteMaterials(siteId);
}

export function getSiteExpenses(siteId: string): ExpenseRecord[] {
  const list = readJson<ExpenseRecord[]>(
    STORAGE_KEYS.EXPENSES_PREFIX + siteId,
    []
  );
  return Array.isArray(list) ? list : [];
}

export function saveSiteExpenses(
  siteId: string,
  expenses: ExpenseRecord[]
): void {
  const key = STORAGE_KEYS.EXPENSES_PREFIX + siteId;
  const saved = writeJson(key, expenses);
  if (!saved && Array.isArray(expenses)) {
    const slimExpenses = expenses.map((ex) => ({
      ...ex,
      ...(ex.image ? { image: '' } : {}),
      ...(ex.images ? { images: [] } : {}),
    }));
    writeJson(key, slimExpenses);
  }
  void writeIdbStoreValue(OFFLINE_SITE_DATA_STORE, key, expenses);
}

export async function getSiteExpensesOffline(
  siteId: string
): Promise<ExpenseRecord[]> {
  const key = STORAGE_KEYS.EXPENSES_PREFIX + siteId;
  const idbList = await readIdbStoreValue<ExpenseRecord[]>(
    OFFLINE_SITE_DATA_STORE,
    key
  );
  if (Array.isArray(idbList) && idbList.length > 0) {
    return idbList;
  }
  return getSiteExpenses(siteId);
}

export async function readAllSiteCollectionsOffline(siteId: string): Promise<{
  logs: DailyLogRecord[];
  machinery: MachineryRecord[];
  milestones: MilestoneRecord[];
  materials: MaterialEntry[];
  expenses: ExpenseRecord[];
  pending: PendingSyncItem[];
}> {
  const lsLogs = getSiteLogs(siteId);
  const lsMach = getSiteMachinery(siteId);
  const lsMile = getSiteMilestones(siteId);
  const lsMat = getSiteMaterials(siteId);
  const lsExp = getSiteExpenses(siteId);
  const lsPending = readPendingSyncLs().filter((x) => x.siteId === siteId);

  const db = await openOfflineAuthDb();
  if (
    !db ||
    !db.objectStoreNames.contains(OFFLINE_SITE_DATA_STORE) ||
    !db.objectStoreNames.contains(OFFLINE_PENDING_SYNC_STORE)
  ) {
    return {
      logs: lsLogs,
      machinery: lsMach,
      milestones: lsMile,
      materials: lsMat,
      expenses: lsExp,
      pending: lsPending.sort((a, b) => a.queuedAt - b.queuedAt),
    };
  }

  return new Promise((resolve) => {
    let settled = false;
    const finishFallback = () => {
      if (settled) return;
      settled = true;
      resolve({
        logs: lsLogs,
        machinery: lsMach,
        milestones: lsMile,
        materials: lsMat,
        expenses: lsExp,
        pending: lsPending.sort((a, b) => a.queuedAt - b.queuedAt),
      });
    };

    const timer = window.setTimeout(finishFallback, 2800);

    try {
      const tx = db.transaction(
        [OFFLINE_SITE_DATA_STORE, OFFLINE_PENDING_SYNC_STORE],
        'readonly'
      );
      const dataStore = tx.objectStore(OFFLINE_SITE_DATA_STORE);
      const pendingStore = tx.objectStore(OFFLINE_PENDING_SYNC_STORE);

      const reqLogs = dataStore.get(STORAGE_KEYS.LOGS_PREFIX + siteId);
      const reqMach = dataStore.get(STORAGE_KEYS.MACHINERY_PREFIX + siteId);
      const reqMile = dataStore.get(STORAGE_KEYS.MILESTONES_PREFIX + siteId);
      const reqMat = dataStore.get(STORAGE_KEYS.MATERIALS_PREFIX + siteId);
      const reqExp = dataStore.get(STORAGE_KEYS.EXPENSES_PREFIX + siteId);
      const reqPending = pendingStore.getAll();

      tx.oncomplete = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);

        const pickList = <T,>(idbRes: unknown, lsRes: T[]): T[] => {
          if (Array.isArray(idbRes) && idbRes.length >= lsRes.length) {
            return idbRes as T[];
          }
          return lsRes;
        };

        const idbPending: PendingSyncItem[] = Array.isArray(reqPending.result)
          ? reqPending.result.filter((x: PendingSyncItem) => x.siteId === siteId)
          : [];
        const byKey = new Map<string, PendingSyncItem>();
        lsPending.forEach((item) => byKey.set(item.key, item));
        idbPending.forEach((item) => {
          const prev = byKey.get(item.key);
          if (!prev || item.queuedAt >= prev.queuedAt) {
            byKey.set(item.key, item);
          }
        });

        resolve({
          logs: pickList<DailyLogRecord>(reqLogs.result, lsLogs),
          machinery: pickList<MachineryRecord>(reqMach.result, lsMach),
          milestones: pickList<MilestoneRecord>(reqMile.result, lsMile),
          materials: pickList<MaterialEntry>(reqMat.result, lsMat),
          expenses: pickList<ExpenseRecord>(reqExp.result, lsExp),
          pending: Array.from(byKey.values()).sort(
            (a, b) => a.queuedAt - b.queuedAt
          ),
        });
      };

      tx.onerror = () => {
        window.clearTimeout(timer);
        finishFallback();
      };
      tx.onabort = () => {
        window.clearTimeout(timer);
        finishFallback();
      };
    } catch {
      window.clearTimeout(timer);
      finishFallback();
    }
  });
}

export function getDailyDraft(siteId: string): DailyDraftPayload | null {
  const draft = readJson<DailyDraftPayload | null>(
    STORAGE_KEYS.DRAFT_PREFIX + siteId,
    null
  );
  if (draft && draft.date) return draft;
  return null;
}

export function saveDailyDraft(
  siteId: string,
  draft: DailyDraftPayload
): void {
  writeJson(STORAGE_KEYS.DRAFT_PREFIX + siteId, draft);
}

export function clearDailyDraft(siteId: string): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.DRAFT_PREFIX + siteId);
  } catch {
    // ignore
  }
}

export function syncMachineryIntoLogs(
  logs: DailyLogRecord[],
  machinery: MachineryRecord[]
): DailyLogRecord[] {
  return logs.map((log) => ({
    ...log,
    machineryLogs: machinery
      .filter((item) => item.date === log.date)
      .map((item) => ({ ...item })),
  }));
}

export function getCumulativeMaterialStats(
  materials: MaterialEntry[]
): CumulativeMaterialStat[] {
  const groups: Record<string, CumulativeMaterialStat> = {};

  materials.forEach((m) => {
    const name = (m.materialName || '').trim();
    if (!name) return;
    const key = name.toLowerCase();
    if (!groups[key]) {
      groups[key] = {
        key,
        materialName: name,
        category: m.category || 'General',
        unit: m.unit || 'Units',
        initialOpening: Number(m.openingStock) || 0,
        totalReceived: 0,
        totalUsed: 0,
        currentBalance: 0,
        minAlertLimit: Number(m.minAlertLimit) || 0,
        latestDate: m.date || '',
        recordsCount: 0,
        isLowStock: false,
      };
    }
    const g = groups[key];
    g.totalReceived += Number(m.receivedQty) || 0;
    g.totalUsed += Number(m.usedQty) || 0;
    g.recordsCount += 1;
    const minVal = Number(m.minAlertLimit) || 0;
    if (minVal > g.minAlertLimit) {
      g.minAlertLimit = minVal;
    }
    if (m.date && (!g.latestDate || m.date > g.latestDate)) {
      g.latestDate = m.date;
    }
  });

  Object.values(groups).forEach((g) => {
    g.currentBalance =
      Math.round((g.initialOpening + g.totalReceived - g.totalUsed) * 100) / 100;
    g.totalReceived = Math.round(g.totalReceived * 100) / 100;
    g.totalUsed = Math.round(g.totalUsed * 100) / 100;
    g.isLowStock = g.minAlertLimit > 0 && g.currentBalance < g.minAlertLimit;
  });

  return Object.values(groups).sort((a, b) =>
    a.materialName.localeCompare(b.materialName)
  );
}
