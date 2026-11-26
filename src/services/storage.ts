import { STORAGE_KEYS } from '../constants/defaults';
import type {
  CompanySecurityMeta,
  CumulativeMaterialStat,
  DailyDraftPayload,
  DailyLogRecord,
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

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn('localStorage write warning:', err);
  }
}

export function getStoredTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME);
    return saved === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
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
const OFFLINE_AUTH_STORE = 'auth_vault';
const OFFLINE_AUTH_RECORD_KEY = 'vault';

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

function openOfflineAuthDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, 1200);

    try {
      const req = window.indexedDB.open(OFFLINE_AUTH_DB_NAME, 1);
      req.onupgradeneeded = () => {
        try {
          const db = req.result;
          if (!db.objectStoreNames.contains(OFFLINE_AUTH_STORE)) {
            db.createObjectStore(OFFLINE_AUTH_STORE);
          }
        } catch {
          // ignore upgrade errors
        }
      };
      req.onsuccess = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(req.result);
        } else {
          try {
            req.result.close();
          } catch {
            // ignore
          }
        }
      };
      req.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(null);
        }
      };
      req.onblocked = () => {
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
    }, 1000);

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
      tx.oncomplete = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
      };
      tx.onabort = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(null);
        }
        try {
          db.close();
        } catch {
          // ignore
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
    }, 1000);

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
        try {
          db.close();
        } catch {
          // ignore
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
    const timer = window.setTimeout(resolve, 1000);
    try {
      const tx = db.transaction(OFFLINE_AUTH_STORE, 'readwrite');
      tx.objectStore(OFFLINE_AUTH_STORE).clear();
      tx.oncomplete = () => {
        window.clearTimeout(timer);
        try {
          db.close();
        } catch {
          // ignore
        }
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

export function getSiteLogs(siteId: string): DailyLogRecord[] {
  const list = readJson<DailyLogRecord[]>(STORAGE_KEYS.LOGS_PREFIX + siteId, []);
  return Array.isArray(list) ? list : [];
}

export function saveSiteLogs(siteId: string, logs: DailyLogRecord[]): void {
  writeJson(STORAGE_KEYS.LOGS_PREFIX + siteId, logs);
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
  writeJson(STORAGE_KEYS.MACHINERY_PREFIX + siteId, machinery);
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
  writeJson(STORAGE_KEYS.MILESTONES_PREFIX + siteId, milestones);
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
  writeJson(STORAGE_KEYS.MATERIALS_PREFIX + siteId, materials);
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
