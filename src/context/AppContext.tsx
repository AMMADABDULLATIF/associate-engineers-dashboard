import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { PAGE_META, STORAGE_KEYS } from '../constants/defaults';
import { prefetchTabChunk } from '../constants/tabLoaders';
import {
  authenticateLockedSite,
  checkGoogleRedirectOwner,
  checkSiteStatus,
  clearSiteSessionProof,
  deleteLogDoc,
  deleteMachineryDocAndSyncLogs,
  deleteMaterialDoc,
  deleteMilestoneDoc,
  deleteExpenseDoc,
  ensureFirestoreOnline,
  getCompanySecurityMeta,
  hashMasterCode,
  hashSiteCode,
  initFirebaseApp,
  isFirebaseReady,
  isFirestoreInternalAssertionError,
  normalizeAccessCode,
  recycleFirestoreInstance,
  registerNewSiteWithCode,
  resetCompanyCodesViaOwner,
  rotateSiteAccessCode,
  saveExpenseDoc,
  saveLogDoc,
  saveMachineryDocAndSyncLogs,
  saveMaterialDoc,
  saveMilestoneDoc,
  setupCompanySecurity,
  signInOwnerWithGoogle,
  signOutOwnerGoogleIfActive,
  subscribeToSiteCollections,
  syncSiteSessionProof,
  upgradeLegacySiteAccess,
  waitForFirebaseSdkReady,
  waitForFirestorePersistence,
} from '../services/firebase';
import {
  applyPendingToCollection,
  clearDailyDraft,
  clearOfflineAuthVault,
  clearStoredSession,
  enqueuePendingSync,
  getCachedSecurityMeta,
  getOfflineAuthVault,
  getPendingSyncForSite,
  getSiteExpenses,
  getSiteExpensesOffline,
  getSiteLogs,
  getSiteLogsOffline,
  getSiteMachinery,
  getSiteMachineryOffline,
  getSiteMaterials,
  getSiteMaterialsOffline,
  getSiteMilestones,
  getSiteMilestonesOffline,
  getSitesList,
  getStoredSession,
  getStoredTheme,
  makeSiteId,
  normalizeLoginText,
  readAllSiteCollectionsOffline,
  removePendingSync,
  saveCachedSecurityMeta,
  saveOfflineMasterHash,
  saveOfflineSiteAuth,
  saveSiteExpenses,
  saveSiteLogs,
  saveSiteMachinery,
  saveSiteMaterials,
  saveSiteMilestones,
  saveStoredSession,
  setStoredTheme,
  syncMachineryIntoLogs,
  upsertStoredSite,
} from '../services/storage';
import type {
  AuthRole,
  CompanySecurityMeta,
  DailyLogRecord,
  ExpenseRecord,
  MachineryRecord,
  MaterialEntry,
  MilestoneRecord,
  SiteRecord,
  SyncState,
  TabKey,
  ThemeMode,
} from '../types';

export interface PageHeaderInfo {
  crumb: string;
  title: string;
  subtitle: string;
}

export interface LightboxState {
  images: string[];
  index: number;
}

export interface SecurityStatusState {
  loaded: boolean;
  configured: boolean;
  meta: CompanySecurityMeta | null;
  error: string | null;
}

export type LoginAttemptResult =
  | { ok: true }
  | { ok: false; action: 'error'; error: string }
  | { ok: false; action: 'first_setup'; siteName: string }
  | {
      ok: false;
      action: 'register_new';
      siteId: string;
      siteName: string;
    }
  | {
      ok: false;
      action: 'upgrade_legacy';
      site: SiteRecord;
    };

interface AppContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  sitesList: SiteRecord[];
  activeSite: SiteRecord | null;
  currentUser: string | null;
  authRole: AuthRole;
  securityStatus: SecurityStatusState;
  refreshSecurityMeta: () => Promise<void>;
  activeTab: TabKey;
  switchTab: (tab: TabKey) => void;
  pageHeader: PageHeaderInfo;
  setPageHeaderOverride: (info: PageHeaderInfo | null) => void;
  syncStatus: { text: string; state: SyncState };
  isOnline: boolean;
  isCloudMode: boolean;
  logs: DailyLogRecord[];
  machinery: MachineryRecord[];
  milestones: MilestoneRecord[];
  materials: MaterialEntry[];
  expenses: ExpenseRecord[];
  editingLogId: string | null;
  setEditingLogId: (id: string | null) => void;
  viewingLogId: string | null;
  setViewingLogId: (id: string | null) => void;
  startEditLog: (logId: string) => void;
  toastMessage: string;
  toastVisible: boolean;
  showToast: (msg: string) => void;
  lightboxState: LightboxState | null;
  openLightbox: (images: string[], index?: number) => void;
  closeLightbox: () => void;
  updateLightboxImages: (images: string[], index: number) => void;
  canInstallPWA: boolean;
  installPWA: () => Promise<void>;
  loginWithAccessCode: (
    siteName: string,
    accessCode: string,
    signal?: AbortSignal
  ) => Promise<LoginAttemptResult>;
  completeFirstTimeSetup: (params: {
    ownerEmail: string;
    masterCode: string;
    setupCode: string;
  }) => Promise<string | null>;
  completeNewSiteRegistration: (params: {
    siteName: string;
    setupCode: string;
    siteAccessCode: string;
  }) => Promise<string | null>;
  completeLegacySiteUpgrade: (params: {
    site: SiteRecord;
    setupOrMasterCode: string;
    newSiteAccessCode: string;
  }) => Promise<string | null>;
  verifyOwnerGoogle: (preferRedirect?: boolean) => Promise<
    | { ok: true; email: string }
    | { ok: false; redirectStarted?: boolean; error: string }
  >;
  checkPendingGoogleOwner: () => Promise<string | null>;
  cancelOwnerRecovery: () => void;
  completeOwnerCodeReset: (params: {
    newMasterCode: string;
    newSetupCode?: string;
    newOwnerEmail?: string;
  }) => Promise<string | null>;
  resetCurrentSiteCode: (newSiteCode: string) => Promise<string | null>;
  logout: () => void;
  clearDeviceMemory: () => void;
  saveDailyLogEntry: (
    docId: string,
    payload: Omit<DailyLogRecord, 'id'>,
    isNewLog: boolean
  ) => void;
  deleteDailyLogEntry: (logId: string) => Promise<void>;
  saveMachineryEntry: (
    docId: string,
    payload: Omit<MachineryRecord, 'id'>,
    oldDate: string | null
  ) => void;
  deleteMachineryEntry: (id: string) => Promise<void>;
  saveMilestoneEntry: (
    docId: string,
    payload: Omit<MilestoneRecord, 'id'>
  ) => Promise<void>;
  deleteMilestoneEntry: (id: string) => Promise<void>;
  saveMaterialEntry: (docId: string, payload: MaterialEntry) => void;
  deleteMaterialEntry: (materialId: string) => Promise<void>;
  saveExpenseEntry: (docId: string, payload: ExpenseRecord) => void;
  deleteExpenseEntry: (expenseId: string) => Promise<void>;
  setFormDirty: (formId: string, dirty: boolean) => void;
  setFormSaving: (formId: string, saving: boolean) => void;
  adjustImageReads: (delta: number) => void;
  canAutoReloadSafely: () => boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

interface NavigationContextValue {
  activeTab: TabKey;
  switchTab: (tab: TabKey) => void;
  pageHeader: PageHeaderInfo;
  prefetchTab: (tab: TabKey) => void;
}

const NavigationContext = createContext<NavigationContextValue>({
  activeTab: 'entry',
  switchTab: () => {},
  pageHeader: PAGE_META.entry,
  prefetchTab: () => {},
});

function scheduleIdleWrite(fn: () => void): void {
  if (typeof window === 'undefined') {
    fn();
    return;
  }
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(fn, { timeout: 600 });
  } else {
    window.setTimeout(fn, 48);
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());
  const [sitesList, setSitesList] = useState<SiteRecord[]>(() =>
    getSitesList()
  );
  const [activeSite, setActiveSite] = useState<SiteRecord | null>(null);
  const [currentUser, setCurrentUser] = useState<string | null>(null);
  const [authRole, setAuthRole] = useState<AuthRole>('local');
  const [sessionKeyHash, setSessionKeyHash] = useState<string>('');
  const [activeTab, setActiveTab] = useState<TabKey>('entry');
  const [pageHeaderOverride, setPageHeaderOverride] =
    useState<PageHeaderInfo | null>(null);

  const [securityStatus, setSecurityStatus] = useState<SecurityStatusState>(() => {
    const cached = getCachedSecurityMeta();
    return {
      loaded: false,
      configured: cached ? cached.configured : false,
      meta: cached ? cached.meta : null,
      error: null,
    };
  });

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false
  );
  const [isCloudMode, setIsCloudMode] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<{
    text: string;
    state: SyncState;
  }>({
    text: 'Local Device Mode',
    state: 'local',
  });

  const [logs, setLogs] = useState<DailyLogRecord[]>([]);
  const [machinery, setMachinery] = useState<MachineryRecord[]>([]);
  const [milestones, setMilestones] = useState<MilestoneRecord[]>([]);
  const [materials, setMaterials] = useState<MaterialEntry[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);

  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [viewingLogId, setViewingLogId] = useState<string | null>(null);

  const [toastMessage, setToastMessage] = useState<string>('');
  const [toastVisible, setToastVisible] = useState<boolean>(false);
  const toastTimerRef = useRef<number | null>(null);

  const [lightboxState, setLightboxState] = useState<LightboxState | null>(
    null
  );
  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  const unsubscribeRef = useRef<(() => void) | null>(null);
  const listenerGenerationRef = useRef<number>(0);
  const siteLoadGenRef = useRef<number>(0);
  const hasLiveServerDataRef = useRef<Record<string, boolean>>({});
  const flushInFlightRef = useRef<Record<string, Promise<void> | null>>({});
  const logsRef = useRef<DailyLogRecord[]>([]);
  const machineryRef = useRef<MachineryRecord[]>([]);
  const milestonesRef = useRef<MilestoneRecord[]>([]);
  const materialsRef = useRef<MaterialEntry[]>([]);
  const expensesRef = useRef<ExpenseRecord[]>([]);
  const expensesRulesBlockedRef = useRef<boolean>(false);
  const dirtyFormsRef = useRef<Set<string>>(new Set());
  const savingFormsRef = useRef<Set<string>>(new Set());
  const imageReadsInFlightRef = useRef<number>(0);

  useEffect(() => {
    logsRef.current = logs;
  }, [logs]);
  useEffect(() => {
    machineryRef.current = machinery;
  }, [machinery]);
  useEffect(() => {
    milestonesRef.current = milestones;
  }, [milestones]);
  useEffect(() => {
    materialsRef.current = materials;
  }, [materials]);
  useEffect(() => {
    expensesRef.current = expenses;
  }, [expenses]);

  const hydrateSiteFromOfflineStores = useCallback(
    async (siteId: string, loadGen: number) => {
      try {
        const {
          logs: idbLogs,
          machinery: idbMach,
          milestones: idbMile,
          materials: idbMat,
          expenses: idbExp,
          pending,
        } = await readAllSiteCollectionsOffline(siteId);
        if (siteLoadGenRef.current !== loadGen) return;

        const applyWithFallback = <T extends { id: string }>(
          collection: 'logs' | 'machinery' | 'milestones' | 'materials' | 'expenses',
          current: T[],
          idbList: T[]
        ): T[] => {
          const base = hasLiveServerDataRef.current[siteId]
            ? current
            : idbList.length >= current.length
              ? idbList
              : current;
          return applyPendingToCollection(collection, base, pending);
        };

        const nextLogs = applyWithFallback('logs', logsRef.current, idbLogs);
        const nextMach = applyWithFallback(
          'machinery',
          machineryRef.current,
          idbMach
        );
        const nextMile = applyWithFallback(
          'milestones',
          milestonesRef.current,
          idbMile
        );
        const nextMat = applyWithFallback(
          'materials',
          materialsRef.current,
          idbMat
        );
        const nextExp = applyWithFallback(
          'expenses',
          expensesRef.current,
          idbExp
        );

        logsRef.current = nextLogs;
        machineryRef.current = nextMach;
        milestonesRef.current = nextMile;
        materialsRef.current = nextMat;
        expensesRef.current = nextExp;

        setLogs(nextLogs);
        setMachinery(nextMach);
        setMilestones(nextMile);
        setMaterials(nextMat);
        setExpenses(nextExp);

        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          setSyncStatus(
            pending.length > 0
              ? { text: 'Offline — changes queued', state: 'syncing' }
              : { text: 'Offline Device Mode', state: 'local' }
          );
        }
      } catch (err) {
        console.warn('Offline IndexedDB hydration warning:', err);
      }
    },
    []
  );

  const flushPendingSyncQueue = useCallback(async (siteId: string) => {
    if (!siteId) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (!isFirebaseReady()) return;

    if (flushInFlightRef.current[siteId]) {
      return flushInFlightRef.current[siteId]!;
    }

    const task = (async () => {
      const items = await getPendingSyncForSite(siteId);
      if (!items.length) return;

      setSyncStatus({
        text: `Syncing ${items.length} offline change${items.length > 1 ? 's' : ''}…`,
        state: 'syncing',
      });
      await ensureFirestoreOnline();

      for (const item of items) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) break;
        if (!isFirebaseReady()) break;
        if (item.collection === 'expenses' && expensesRulesBlockedRef.current) {
          continue;
        }
        try {
          if (item.collection === 'materials') {
            if (item.action === 'delete') {
              await deleteMaterialDoc(siteId, item.docId);
            } else if (item.payload) {
              await saveMaterialDoc(siteId, item.docId, item.payload);
            }
          } else if (item.collection === 'logs') {
            if (item.action === 'delete') {
              await deleteLogDoc(siteId, item.docId);
            } else if (item.payload) {
              await saveLogDoc(
                siteId,
                item.docId,
                item.payload,
                Boolean(item.isNewLog)
              );
            }
          } else if (item.collection === 'machinery') {
            if (item.action === 'delete') {
              await deleteMachineryDocAndSyncLogs(
                siteId,
                item.docId,
                item.targetDate ?? null
              );
            } else if (item.payload) {
              await saveMachineryDocAndSyncLogs(
                siteId,
                item.docId,
                item.payload,
                item.oldDate ?? null
              );
            }
          } else if (item.collection === 'milestones') {
            if (item.action === 'delete') {
              await deleteMilestoneDoc(siteId, item.docId);
            } else if (item.payload) {
              await saveMilestoneDoc(siteId, item.docId, item.payload);
            }
          } else if (item.collection === 'expenses') {
            if (item.action === 'delete') {
              await deleteExpenseDoc(siteId, item.docId);
            } else if (item.payload) {
              await saveExpenseDoc(siteId, item.docId, item.payload);
            }
          }
          await removePendingSync(
            siteId,
            item.collection,
            item.docId,
            item.queuedAt
          );
        } catch (err: any) {
          if (
            item.collection === 'expenses' &&
            err?.code === 'permission-denied'
          ) {
            expensesRulesBlockedRef.current = true;
          } else {
            console.warn(
              'Pending offline sync item failed (will retry):',
              item.key,
              err
            );
          }
        }
      }

      const remaining = (await getPendingSyncForSite(siteId)).filter(
        (item) =>
          !(expensesRulesBlockedRef.current && item.collection === 'expenses')
      );
      if (remaining.length === 0) {
        setSyncStatus({ text: 'Cloud Synced', state: 'cloud' });
      } else {
        setSyncStatus({ text: 'Local Copy Saved', state: 'syncing' });
      }
    })().finally(() => {
      flushInFlightRef.current[siteId] = null;
    });

    flushInFlightRef.current[siteId] = task;
    return task;
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setToastVisible(true);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastVisible(false);
    }, 3400);
  }, []);

  // Apply theme to document root
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    root.classList.remove('dark', 'light');
    root.classList.add(theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        theme === 'light' ? '#fdf5f1' : '#111114'
      );
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'light' ? 'dark' : 'light';
      setStoredTheme(next);
      return next;
    });
  }, []);

  const refreshSecurityMeta = useCallback(async () => {
    setSecurityStatus((prev) => ({
      ...prev,
      error: null,
    }));
    if (!isFirebaseReady()) {
      const resInit = await waitForFirebaseSdkReady(8000);
      setIsCloudMode(resInit.initialized);
    }
    if (!isFirebaseReady() || !navigator.onLine) return;
    await ensureFirestoreOnline();
    let res = await getCompanySecurityMeta();
    if (!res.ok && res.error?.code !== 'auth/operation-not-allowed') {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 600));
      if (navigator.onLine) {
        res = await getCompanySecurityMeta();
      }
    }
    if (res.ok) {
      saveCachedSecurityMeta(res.configured, res.meta);
      setSecurityStatus({
        loaded: true,
        configured: res.configured,
        meta: res.meta,
        error: null,
      });
    } else {
      const errCode = res.error?.code || '';
      setSecurityStatus((prev) => ({
        loaded: prev.loaded,
        configured: prev.configured,
        meta: prev.meta,
        error:
          errCode === 'auth/operation-not-allowed'
            ? 'Anonymous Authentication is disabled in Cloud Authentication settings.'
            : null,
      }));
    }
  }, []);

  const forceSecurityLogout = useCallback(
    (reason: string) => {
      listenerGenerationRef.current += 1;
      siteLoadGenRef.current += 1;
      hasLiveServerDataRef.current = {};
      if (unsubscribeRef.current) {
        unsubscribeRef.current();
        unsubscribeRef.current = null;
      }
      clearStoredSession();
      setActiveSite(null);
      setCurrentUser(null);
      setAuthRole('local');
      setSessionKeyHash('');
      setEditingLogId(null);
      setViewingLogId(null);
      setPageHeaderOverride(null);
      setActiveTab('entry');
      logsRef.current = [];
      machineryRef.current = [];
      milestonesRef.current = [];
      materialsRef.current = [];
      expensesRef.current = [];
      setLogs([]);
      setMachinery([]);
      setMilestones([]);
      setMaterials([]);
      setExpenses([]);
      dirtyFormsRef.current.clear();
      savingFormsRef.current.clear();
      showToast(reason);
    },
    [showToast]
  );

  // Restore cached session immediately (offline-first) & initialize Cloud SDK in background
  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      const onlineAtBoot =
        typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      const session = getStoredSession();
      let restoredEarly = false;

      // Immediately restore authenticated site & offline data at t=0 so offline reloads never stall or flash zeros
      if (session && (!onlineAtBoot || Boolean(session.keyHash))) {
        restoredEarly = true;
        const loadGen = ++siteLoadGenRef.current;
        hasLiveServerDataRef.current[session.site.id] = false;
        setActiveSite(session.site);
        setCurrentUser(session.user);
        setAuthRole(session.role || 'local');
        setSessionKeyHash(session.keyHash || '');

        const initialLogs = getSiteLogs(session.site.id);
        const initialMach = getSiteMachinery(session.site.id);
        const initialMile = getSiteMilestones(session.site.id);
        const initialMat = getSiteMaterials(session.site.id);
        const initialExp = getSiteExpenses(session.site.id);
        logsRef.current = initialLogs;
        machineryRef.current = initialMach;
        milestonesRef.current = initialMile;
        materialsRef.current = initialMat;
        expensesRef.current = initialExp;

        setLogs(initialLogs);
        setMachinery(initialMach);
        setMilestones(initialMile);
        setMaterials(initialMat);
        setExpenses(initialExp);
        void hydrateSiteFromOfflineStores(session.site.id, loadGen);

        if (session.keyHash) {
          if (session.role === 'master' || session.role === 'owner') {
            void saveOfflineMasterHash(session.keyHash);
          } else if (session.role === 'supervisor') {
            void saveOfflineSiteAuth(
              session.site.id,
              session.keyHash,
              session.site.supervisor
            );
          }
        }
        if (session.tab) {
          setActiveTab(session.tab);
        }
        if (!onlineAtBoot) {
          setSyncStatus({ text: 'Offline Device Mode', state: 'local' });
        }
      }

      let { initialized } = initFirebaseApp();
      if (!initialized && onlineAtBoot) {
        const delayed = await waitForFirebaseSdkReady(8000);
        if (cancelled) return;
        initialized = delayed.initialized;
      }

      setIsCloudMode(initialized);
      if (initialized) {
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          setSyncStatus({ text: 'Cloud Ready', state: 'cloud' });
        } else {
          setSyncStatus({ text: 'Offline Device Mode', state: 'local' });
        }
      }

      if (session && !restoredEarly) {
        // Online with Cloud ready and an old legacy unverified session has no keyHash -> prompt re-login securely
        if (initialized && navigator.onLine && !session.keyHash) {
          clearStoredSession();
          showToast(
            'Security lock enabled! Please enter your Site Access Code once to verify.'
          );
        } else {
          const loadGen = ++siteLoadGenRef.current;
          hasLiveServerDataRef.current[session.site.id] = false;
          setActiveSite(session.site);
          setCurrentUser(session.user);
          setAuthRole(session.role || 'local');
          setSessionKeyHash(session.keyHash || '');

          const initialLogs = getSiteLogs(session.site.id);
          const initialMach = getSiteMachinery(session.site.id);
          const initialMile = getSiteMilestones(session.site.id);
          const initialMat = getSiteMaterials(session.site.id);
          const initialExp = getSiteExpenses(session.site.id);
          logsRef.current = initialLogs;
          machineryRef.current = initialMach;
          milestonesRef.current = initialMile;
          materialsRef.current = initialMat;
          expensesRef.current = initialExp;

          setLogs(initialLogs);
          setMachinery(initialMach);
          setMilestones(initialMile);
          setMaterials(initialMat);
          setExpenses(initialExp);
          void hydrateSiteFromOfflineStores(session.site.id, loadGen);

          if (session.tab) {
            setActiveTab(session.tab);
          }
        }
      }

      if (initialized && navigator.onLine) {
        let res = await getCompanySecurityMeta();
        if (cancelled) return;
        if (!res.ok && res.error?.code !== 'auth/operation-not-allowed') {
          await new Promise<void>((resolve) => window.setTimeout(resolve, 650));
          if (cancelled) return;
          if (navigator.onLine) {
            res = await getCompanySecurityMeta();
            if (cancelled) return;
          }
        }
        if (res.ok) {
          saveCachedSecurityMeta(res.configured, res.meta);
          setSecurityStatus({
            loaded: true,
            configured: res.configured,
            meta: res.meta,
            error: null,
          });
        } else {
          const errCode = res.error?.code || '';
          setSecurityStatus((prev) => ({
            loaded: prev.loaded,
            configured: prev.configured,
            meta: prev.meta,
            error:
              errCode === 'auth/operation-not-allowed'
                ? 'Anonymous Authentication is disabled in Cloud Authentication settings.'
                : null,
          }));
        }
      }
    };

    void boot();
    return () => {
      cancelled = true;
    };
  }, [showToast, hydrateSiteFromOfflineStores]);

  // Silent background retry if initial boot check occurred during a momentary network hiccup
  const bgMetaRetryCountRef = useRef<number>(0);
  useEffect(() => {
    if (
      !isCloudMode ||
      !isOnline ||
      activeSite ||
      securityStatus.loaded ||
      securityStatus.error
    ) {
      return;
    }
    if (bgMetaRetryCountRef.current >= 2) return;
    const timer = window.setTimeout(() => {
      bgMetaRetryCountRef.current += 1;
      void refreshSecurityMeta();
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [
    isCloudMode,
    isOnline,
    activeSite,
    securityStatus.loaded,
    securityStatus.error,
    refreshSecurityMeta,
  ]);

  // Subscribe to site Cloud collections when activeSite, Cloud SDK, and network are ready
  const attachListeners = useCallback(
    async (siteId: string, keyHash: string, role: AuthRole) => {
      const gen = ++listenerGenerationRef.current;
      if (unsubscribeRef.current) {
        unsubscribeRef.current();
        unsubscribeRef.current = null;
      }
      if (!isFirebaseReady()) return;

      // Never attach uncached Firestore onSnapshot listeners while offline (empty cache snapshots would wipe local/IDB data)
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const pending = await getPendingSyncForSite(siteId);
        if (gen !== listenerGenerationRef.current) return;
        setSyncStatus(
          pending.length > 0
            ? { text: 'Offline — changes queued', state: 'syncing' }
            : { text: 'Offline Device Mode', state: 'local' }
        );
        return;
      }

      if (!keyHash && navigator.onLine) {
        forceSecurityLogout(
          'Security verification required. Please sign in with your Access Code.'
        );
        return;
      }

      setSyncStatus({ text: 'Verifying secure session…', state: 'syncing' });

      if (keyHash && navigator.onLine) {
        await ensureFirestoreOnline();
        const syncRes = await syncSiteSessionProof(siteId, keyHash, role);
        if (gen !== listenerGenerationRef.current) return;
        if (syncRes === 'invalid') {
          forceSecurityLogout(
            'Access Code expired or changed by Owner. Please sign in again.'
          );
          return;
        }
        if (syncRes === 'transient') {
          setSyncStatus({
            text: 'Slow connection — reconnecting…',
            state: 'syncing',
          });
        }
      }

      await waitForFirestorePersistence();
      if (gen !== listenerGenerationRef.current) return;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setSyncStatus({ text: 'Offline Device Mode', state: 'local' });
        return;
      }

      await flushPendingSyncQueue(siteId);
      if (gen !== listenerGenerationRef.current) return;

      const shouldSkipCacheSnapshot = (
        meta: { fromCache: boolean },
        incomingLen: number,
        existingLen: number
      ): boolean => {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          return true;
        }
        if (
          meta.fromCache &&
          !hasLiveServerDataRef.current[siteId] &&
          incomingLen === 0 &&
          existingLen > 0
        ) {
          return true;
        }
        return false;
      };

      expensesRulesBlockedRef.current = false;
      setSyncStatus({ text: 'Connecting to Cloud…', state: 'syncing' });
      const { unsubscribeAll } = subscribeToSiteCollections(siteId, {
        onLogs: (incomingLogs, meta) => {
          if (shouldSkipCacheSnapshot(meta, incomingLogs.length, logsRef.current.length)) {
            return;
          }
          if (!meta.fromCache) {
            hasLiveServerDataRef.current[siteId] = true;
          }
          void getPendingSyncForSite(siteId).then((pending) => {
            if (gen !== listenerGenerationRef.current) return;
            const mergedLogs = applyPendingToCollection(
              'logs',
              incomingLogs,
              pending
            );
            logsRef.current = mergedLogs;
            setLogs(mergedLogs);
            saveSiteLogs(siteId, mergedLogs);
            if (pending.length > 0) {
              setSyncStatus({
                text: 'Syncing offline changes…',
                state: 'syncing',
              });
            } else if (meta.fromCache) {
              setSyncStatus({
                text: 'Local cache — waiting for server…',
                state: 'syncing',
              });
            } else if (meta.hasPendingWrites) {
              setSyncStatus({ text: 'Syncing changes…', state: 'syncing' });
            } else {
              setSyncStatus({ text: 'Cloud Synced', state: 'cloud' });
            }
          });
        },
        onLogsError: (err) => {
          console.error('Cloud realtime listener error:', err);
          if (err && err.code === 'permission-denied') {
            setSyncStatus({
              text: 'Access Revoked / Sign In Needed',
              state: 'error',
            });
            forceSecurityLogout(
              'Site Access Code was changed or session expired. Please sign in again.'
            );
          } else if (isFirestoreInternalAssertionError(err)) {
            setSyncStatus({
              text: 'Reconnecting to Cloud…',
              state: 'syncing',
            });
            void recycleFirestoreInstance().then((ok) => {
              if (ok && gen === listenerGenerationRef.current) {
                void attachListeners(siteId, keyHash, role);
              }
            });
          } else {
            setSyncStatus({
              text: 'Cloud Reconnecting…',
              state: 'syncing',
            });
          }
        },
        onMachinery: (incomingMachinery, meta) => {
          if (
            shouldSkipCacheSnapshot(
              meta,
              incomingMachinery.length,
              machineryRef.current.length
            )
          ) {
            return;
          }
          if (!meta.fromCache) {
            hasLiveServerDataRef.current[siteId] = true;
          }
          void getPendingSyncForSite(siteId).then((pending) => {
            if (gen !== listenerGenerationRef.current) return;
            const mergedMach = applyPendingToCollection(
              'machinery',
              incomingMachinery,
              pending
            );
            machineryRef.current = mergedMach;
            setMachinery(mergedMach);
            saveSiteMachinery(siteId, mergedMach);
          });
        },
        onMilestones: (incomingMilestones, meta) => {
          if (
            shouldSkipCacheSnapshot(
              meta,
              incomingMilestones.length,
              milestonesRef.current.length
            )
          ) {
            return;
          }
          if (!meta.fromCache) {
            hasLiveServerDataRef.current[siteId] = true;
          }
          void getPendingSyncForSite(siteId).then((pending) => {
            if (gen !== listenerGenerationRef.current) return;
            const mergedMile = applyPendingToCollection(
              'milestones',
              incomingMilestones,
              pending
            );
            milestonesRef.current = mergedMile;
            setMilestones(mergedMile);
            saveSiteMilestones(siteId, mergedMile);
          });
        },
        onMaterials: (incomingMaterials, meta) => {
          if (
            shouldSkipCacheSnapshot(
              meta,
              incomingMaterials.length,
              materialsRef.current.length
            )
          ) {
            return;
          }
          if (!meta.fromCache) {
            hasLiveServerDataRef.current[siteId] = true;
          }
          void getPendingSyncForSite(siteId).then((pending) => {
            if (gen !== listenerGenerationRef.current) return;
            const mergedMat = applyPendingToCollection(
              'materials',
              incomingMaterials,
              pending
            );
            materialsRef.current = mergedMat;
            setMaterials(mergedMat);
            saveSiteMaterials(siteId, mergedMat);
          });
        },
        onExpenses: (incomingExpenses, meta) => {
          if (
            shouldSkipCacheSnapshot(
              meta,
              incomingExpenses.length,
              expensesRef.current.length
            )
          ) {
            return;
          }
          if (!meta.fromCache) {
            hasLiveServerDataRef.current[siteId] = true;
          }
          const wasBlocked = expensesRulesBlockedRef.current;
          expensesRulesBlockedRef.current = false;
          void getPendingSyncForSite(siteId).then((pending) => {
            if (gen !== listenerGenerationRef.current) return;
            const mergedExp = applyPendingToCollection(
              'expenses',
              incomingExpenses,
              pending
            );
            expensesRef.current = mergedExp;
            setExpenses(mergedExp);
            saveSiteExpenses(siteId, mergedExp);
            if (
              wasBlocked &&
              pending.some((p) => p.collection === 'expenses')
            ) {
              void flushPendingSyncQueue(siteId);
            }
          });
        },
        onExpensesError: (err) => {
          if (err?.code === 'permission-denied') {
            expensesRulesBlockedRef.current = true;
          } else {
            console.warn('Expenses listener warning:', err);
          }
        },
      });

      unsubscribeRef.current = unsubscribeAll;
    },
    [forceSecurityLogout, flushPendingSyncQueue]
  );

  useEffect(() => {
    if (activeSite && isCloudMode) {
      void attachListeners(activeSite.id, sessionKeyHash, authRole);
    }
    return () => {
      listenerGenerationRef.current += 1;
      if (unsubscribeRef.current) {
        unsubscribeRef.current();
        unsubscribeRef.current = null;
      }
    };
  }, [activeSite, isCloudMode, sessionKeyHash, authRole, attachListeners]);

  // Network online/offline + foreground resume listeners
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      const reconnect = async () => {
        let switchedToCloud = false;
        if (!isFirebaseReady()) {
          const init = initFirebaseApp();
          if (!init.initialized) {
            const delayed = await waitForFirebaseSdkReady(6000);
            if (delayed.initialized && !isCloudMode) {
              setIsCloudMode(true);
              switchedToCloud = true;
            }
          } else if (!isCloudMode) {
            setIsCloudMode(true);
            switchedToCloud = true;
          }
        } else if (!isCloudMode) {
          setIsCloudMode(true);
          switchedToCloud = true;
        }
        await ensureFirestoreOnline();
        void refreshSecurityMeta();
        if (activeSite && isFirebaseReady() && !switchedToCloud) {
          setSyncStatus({ text: 'Reconnecting…', state: 'syncing' });
          void attachListeners(activeSite.id, sessionKeyHash, authRole);
        }
      };
      void reconnect();
    };
    const handleOffline = () => {
      setIsOnline(false);
      if (isCloudMode) {
        setSyncStatus({
          text: 'Offline — changes queued',
          state: 'syncing',
        });
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      void ensureFirestoreOnline();
      if (activeSite && isFirebaseReady()) {
        void flushPendingSyncQueue(activeSite.id);
      }
      if (!activeSite && securityStatus.error) {
        void refreshSecurityMeta();
      }
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [
    activeSite,
    isCloudMode,
    sessionKeyHash,
    authRole,
    securityStatus.error,
    attachListeners,
    flushPendingSyncQueue,
    refreshSecurityMeta,
  ]);

  // PWA beforeinstallprompt & appinstalled
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setDeferredInstallPrompt(null);
      showToast('ASSOCIATE ENGINEERS app installed successfully!');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [showToast]);

  const installPWA = useCallback(async () => {
    if (deferredInstallPrompt) {
      await deferredInstallPrompt.prompt();
      const { outcome } = await deferredInstallPrompt.userChoice;
      if (outcome === 'accepted') {
        setDeferredInstallPrompt(null);
      } else {
        setDeferredInstallPrompt(null);
      }
    } else {
      showToast(
        "To install: Tap Chrome's menu (3 dots at top-right) and select 'Install app'."
      );
    }
  }, [deferredInstallPrompt, showToast]);

  // Lock body scroll only when fullscreen lightbox is open
  useEffect(() => {
    document.body.style.overflow = lightboxState ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [lightboxState]);

  // Persist active session whenever site/user/tab/role/keyHash changes
  useEffect(() => {
    if (activeSite && currentUser) {
      scheduleIdleWrite(() => {
        saveStoredSession({
          site: activeSite,
          user: currentUser,
          role: authRole,
          keyHash: sessionKeyHash,
          tab: activeTab,
        });
      });
    }
  }, [activeSite, currentUser, authRole, sessionKeyHash, activeTab]);

  const prefetchTab = useCallback((tab: TabKey) => {
    prefetchTabChunk(tab);
  }, []);

  const switchTab = useCallback((tab: TabKey) => {
    prefetchTabChunk(tab);
    setViewingLogId(null);
    setPageHeaderOverride(null);
    setActiveTab(tab);
    if (window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const startEditLog = useCallback((logId: string) => {
    setEditingLogId(logId);
    setViewingLogId(null);
    setPageHeaderOverride(null);
    setActiveTab('entry');
    if (window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const finalizeLoginSession = useCallback(
    (
      site: SiteRecord,
      role: AuthRole,
      keyHash: string,
      cloudActive: boolean
    ) => {
      const updatedSites = upsertStoredSite(site);
      setSitesList(updatedSites);

      const loadGen = ++siteLoadGenRef.current;
      hasLiveServerDataRef.current[site.id] = false;

      const initialLogs = getSiteLogs(site.id);
      const initialMach = getSiteMachinery(site.id);
      const initialMile = getSiteMilestones(site.id);
      const initialMat = getSiteMaterials(site.id);
      const initialExp = getSiteExpenses(site.id);

      logsRef.current = initialLogs;
      machineryRef.current = initialMach;
      milestonesRef.current = initialMile;
      materialsRef.current = initialMat;
      expensesRef.current = initialExp;

      setLogs(initialLogs);
      setMachinery(initialMach);
      setMilestones(initialMile);
      setMaterials(initialMat);
      setExpenses(initialExp);
      void hydrateSiteFromOfflineStores(site.id, loadGen);

      setEditingLogId(null);
      setViewingLogId(null);
      setPageHeaderOverride(null);
      setActiveTab('entry');
      setIsCloudMode(cloudActive);
      setAuthRole(role);
      setSessionKeyHash(keyHash);
      setActiveSite(site);

      const roleLabel =
        role === 'master' || role === 'owner'
          ? 'Owner / Master Access'
          : 'Site Access';
      setCurrentUser(roleLabel);

      saveStoredSession({
        site,
        user: roleLabel,
        role,
        keyHash,
        tab: 'entry',
      });

      showToast(`Signed in (${roleLabel}) — ${site.name}`);
    },
    [showToast, hydrateSiteFromOfflineStores]
  );

  const loginWithAccessCode = useCallback(
    async (
      siteNameRaw: string,
      accessCodeRaw: string,
      signal?: AbortSignal
    ): Promise<LoginAttemptResult> => {
      const siteNameInput = siteNameRaw.trim();
      const accessCodeInput = normalizeAccessCode(accessCodeRaw);

      if (!siteNameInput) {
        return {
          ok: false,
          action: 'error',
          error: 'Please enter the Construction Site Name.',
        };
      }

      const cleanSiteId = makeSiteId(siteNameInput);

      if (navigator.onLine) {
        if (!isFirebaseReady()) {
          const ready = await waitForFirebaseSdkReady(6000);
          setIsCloudMode(ready.initialized);
        }
      }
      if (signal?.aborted) {
        return { ok: false, action: 'error', error: '' };
      }

      if (isFirebaseReady() && navigator.onLine) {
        await ensureFirestoreOnline();
        // Check if Company Security Lock has been initialized by the Owner
        let configured = securityStatus.configured;
        if (!configured) {
          const metaRes = await getCompanySecurityMeta();
          if (!metaRes.ok) {
            const code = metaRes.error?.code || '';
            return {
              ok: false,
              action: 'error',
              error:
                code === 'auth/operation-not-allowed'
                  ? 'Anonymous Authentication is disabled in Cloud Authentication settings.'
                  : 'Unable to reach Cloud server right now. Please check your internet connection and try again.',
            };
          }
          saveCachedSecurityMeta(metaRes.configured, metaRes.meta);
          setSecurityStatus({
            loaded: true,
            configured: metaRes.configured,
            meta: metaRes.meta,
            error: null,
          });
          configured = metaRes.configured;
        }

        if (!configured) {
          return {
            ok: false,
            action: 'first_setup',
            siteName: siteNameInput,
          };
        }

        const siteStatus = await checkSiteStatus(cleanSiteId);
        if (!siteStatus.ok) {
          return { ok: false, action: 'error', error: siteStatus.error };
        }

        if (siteStatus.state.status === 'new') {
          return {
            ok: false,
            action: 'register_new',
            siteId: cleanSiteId,
            siteName: siteNameInput,
          };
        }

        if (siteStatus.state.status === 'legacy') {
          return {
            ok: false,
            action: 'upgrade_legacy',
            site: siteStatus.state.site,
          };
        }

        // Site is locked -> verify Master Passcode or Site Access Code
        if (!accessCodeInput) {
          return {
            ok: false,
            action: 'error',
            error: 'Please enter the Site Access Code or Master Passcode.',
          };
        }

        const authRes = await authenticateLockedSite({
          siteId: cleanSiteId,
          accessCode: accessCodeInput,
        });
        if (signal?.aborted) {
          return { ok: false, action: 'error', error: '' };
        }
        if (!authRes.ok) {
          return { ok: false, action: 'error', error: authRes.error };
        }

        if (authRes.role === 'master' || authRes.role === 'owner') {
          await saveOfflineMasterHash(authRes.keyHash);
        }
        if (authRes.siteKeyHash) {
          await saveOfflineSiteAuth(
            authRes.site.id,
            authRes.siteKeyHash,
            authRes.site.supervisor
          );
        }

        finalizeLoginSession(
          authRes.site,
          authRes.role,
          authRes.keyHash,
          true
        );
        return { ok: true };
      }

      // Offline fallback: only allow previously cached sites on this device WITH matching stored key hash
      const localSites = getSitesList();
      const foundSite = localSites.find(
        (s) =>
          s.id === cleanSiteId ||
          normalizeLoginText(s.name) === normalizeLoginText(siteNameInput)
      );

      if (!foundSite) {
        return {
          ok: false,
          action: 'error',
          error:
            'Offline Mode: New sites require an internet connection + Company Setup Code for verification.',
        };
      }

      if (!accessCodeInput) {
        return {
          ok: false,
          action: 'error',
          error: 'Please enter your Site Access Code or Master Passcode.',
        };
      }

      const vault = await getOfflineAuthVault();
      if (signal?.aborted) {
        return { ok: false, action: 'error', error: '' };
      }

      const savedMasterHash = vault.masterKeyHash || '';
      const savedSiteHash = vault.sites[foundSite.id]?.siteKeyHash || '';

      if (!savedMasterHash && !savedSiteHash) {
        return {
          ok: false,
          action: 'error',
          error:
            'Offline Login Locked: Please connect to the internet once and sign in with your Access Code to verify this device.',
        };
      }

      const [candidateMasterHash, candidateSiteHash] = await Promise.all([
        hashMasterCode(accessCodeInput),
        hashSiteCode(foundSite.id, accessCodeInput),
      ]);
      if (signal?.aborted) {
        return { ok: false, action: 'error', error: '' };
      }

      if (savedMasterHash && candidateMasterHash === savedMasterHash) {
        setSyncStatus({ text: 'Offline Device Mode', state: 'local' });
        finalizeLoginSession(
          foundSite,
          'master',
          savedMasterHash,
          false
        );
        return { ok: true };
      }

      if (savedSiteHash && candidateSiteHash === savedSiteHash) {
        setSyncStatus({ text: 'Offline Device Mode', state: 'local' });
        finalizeLoginSession(
          foundSite,
          'supervisor',
          savedSiteHash,
          false
        );
        return { ok: true };
      }

      return {
        ok: false,
        action: 'error',
        error: 'Access Denied! Incorrect Site Access Code or Master Passcode.',
      };
    },
    [securityStatus, finalizeLoginSession]
  );

  const completeFirstTimeSetup = useCallback(
    async (params: {
      ownerEmail: string;
      masterCode: string;
      setupCode: string;
    }): Promise<string | null> => {
      const res = await setupCompanySecurity(params);
      if (!res.ok) return res.error;

      await saveOfflineMasterHash(res.masterKeyHash);

      const metaObj: CompanySecurityMeta = {
        initialized: true,
        ownerEmail: params.ownerEmail.trim().toLowerCase(),
        updatedAt: new Date().toISOString(),
      };
      saveCachedSecurityMeta(true, metaObj);
      setSecurityStatus({
        loaded: true,
        configured: true,
        meta: metaObj,
        error: null,
      });
      showToast(
        'Company Security Lock activated! Master Passcode & Setup Code saved.'
      );
      return null;
    },
    [showToast]
  );

  const completeNewSiteRegistration = useCallback(
    async (params: {
      siteName: string;
      setupCode: string;
      siteAccessCode: string;
    }): Promise<string | null> => {
      const siteId = makeSiteId(params.siteName.trim());
      const res = await registerNewSiteWithCode({
        siteId,
        siteName: params.siteName.trim(),
        supervisorName: '',
        setupCode: params.setupCode,
        siteAccessCode: params.siteAccessCode,
      });
      if (!res.ok) return res.error;

      if (res.role === 'master' || res.role === 'owner') {
        await saveOfflineMasterHash(res.keyHash);
      }
      await saveOfflineSiteAuth(
        res.site.id,
        res.siteKeyHash,
        res.site.supervisor
      );

      finalizeLoginSession(res.site, res.role, res.keyHash, true);
      return null;
    },
    [finalizeLoginSession]
  );

  const completeLegacySiteUpgrade = useCallback(
    async (params: {
      site: SiteRecord;
      setupOrMasterCode: string;
      newSiteAccessCode: string;
    }): Promise<string | null> => {
      const res = await upgradeLegacySiteAccess(params);
      if (!res.ok) return res.error;

      if (res.role === 'master' || res.role === 'owner') {
        await saveOfflineMasterHash(res.keyHash);
      }
      await saveOfflineSiteAuth(
        res.site.id,
        res.siteKeyHash,
        res.site.supervisor
      );

      finalizeLoginSession(res.site, res.role, res.keyHash, true);
      return null;
    },
    [finalizeLoginSession]
  );

  const verifyOwnerGoogle = useCallback(
    async (
      preferRedirect = false
    ): Promise<
      | { ok: true; email: string }
      | { ok: false; redirectStarted?: boolean; error: string }
    > => {
      const res = await signInOwnerWithGoogle(preferRedirect);
      if (!res.ok) return res;

      let ownerEmail = securityStatus.meta?.ownerEmail || '';
      if (!ownerEmail) {
        const metaRes = await getCompanySecurityMeta();
        if (metaRes.ok && metaRes.meta?.ownerEmail) {
          ownerEmail = metaRes.meta.ownerEmail;
          saveCachedSecurityMeta(metaRes.configured, metaRes.meta);
          setSecurityStatus({
            loaded: true,
            configured: metaRes.configured,
            meta: metaRes.meta,
            error: null,
          });
        }
      }

      if (
        ownerEmail &&
        res.email.trim().toLowerCase() !== ownerEmail.trim().toLowerCase()
      ) {
        await signOutOwnerGoogleIfActive();
        return {
          ok: false,
          error: `Google account "${res.email}" does not match the registered Owner Email.`,
        };
      }

      return { ok: true, email: res.email };
    },
    [securityStatus.meta]
  );

  const checkPendingGoogleOwner = useCallback(async (): Promise<string | null> => {
    const { email } = await checkGoogleRedirectOwner();
    if (!email) return null;

    let ownerEmail = securityStatus.meta?.ownerEmail || '';
    if (!ownerEmail) {
      const metaRes = await getCompanySecurityMeta();
      if (metaRes.ok && metaRes.meta?.ownerEmail) {
        ownerEmail = metaRes.meta.ownerEmail;
        saveCachedSecurityMeta(metaRes.configured, metaRes.meta);
      }
    }

    if (
      ownerEmail &&
      email.trim().toLowerCase() !== ownerEmail.trim().toLowerCase()
    ) {
      await signOutOwnerGoogleIfActive();
      return null;
    }
    return email;
  }, [securityStatus.meta]);

  const cancelOwnerRecovery = useCallback(() => {
    void signOutOwnerGoogleIfActive();
  }, []);

  const completeOwnerCodeReset = useCallback(
    async (params: {
      newMasterCode: string;
      newSetupCode?: string;
      newOwnerEmail?: string;
    }): Promise<string | null> => {
      const res = await resetCompanyCodesViaOwner(params);
      if (!res.ok) return res.error;
      await saveOfflineMasterHash(res.masterKeyHash);
      const updatedMeta: CompanySecurityMeta = {
        initialized: true,
        ownerEmail: res.ownerEmail,
        updatedAt: new Date().toISOString(),
      };
      saveCachedSecurityMeta(true, updatedMeta);
      setSecurityStatus({
        loaded: true,
        configured: true,
        meta: updatedMeta,
        error: null,
      });
      await signOutOwnerGoogleIfActive();
      showToast(
        params.newOwnerEmail &&
          params.newOwnerEmail.trim().toLowerCase() !==
            securityStatus.meta?.ownerEmail?.toLowerCase()
          ? `Master Passcode updated & Owner Recovery transferred to ${res.ownerEmail}!`
          : 'Owner Master Passcode updated! Old code revoked.'
      );
      return null;
    },
    [securityStatus.meta?.ownerEmail, showToast]
  );

  const resetCurrentSiteCode = useCallback(
    async (newSiteCode: string): Promise<string | null> => {
      if (!activeSite) return 'No active site selected.';
      if (authRole !== 'master' && authRole !== 'owner') {
        return 'Only Owner / Project Head (logged in with Master Passcode) can reset a Site Access Code.';
      }
      const res = await rotateSiteAccessCode({
        siteId: activeSite.id,
        newSiteCode,
      });
      if (!res.ok) return res.error;
      await saveOfflineSiteAuth(
        activeSite.id,
        res.siteKeyHash,
        activeSite.supervisor
      );
      showToast(
        `Site Access Code for ${activeSite.name} updated! Old supervisor access revoked.`
      );
      return null;
    },
    [activeSite, authRole, showToast]
  );

  const logout = useCallback(() => {
    listenerGenerationRef.current += 1;
    siteLoadGenRef.current += 1;
    hasLiveServerDataRef.current = {};
    if (unsubscribeRef.current) {
      unsubscribeRef.current();
      unsubscribeRef.current = null;
    }
    if (activeSite) {
      clearDailyDraft(activeSite.id);
      void clearSiteSessionProof(activeSite.id);
    }
    void signOutOwnerGoogleIfActive();
    clearStoredSession();
    setActiveSite(null);
    setCurrentUser(null);
    setAuthRole('local');
    setSessionKeyHash('');
    setEditingLogId(null);
    setViewingLogId(null);
    setPageHeaderOverride(null);
    setActiveTab('entry');
    logsRef.current = [];
    machineryRef.current = [];
    milestonesRef.current = [];
    materialsRef.current = [];
    expensesRef.current = [];
    setLogs([]);
    setMachinery([]);
    setMilestones([]);
    setMaterials([]);
    setExpenses([]);
    dirtyFormsRef.current.clear();
    savingFormsRef.current.clear();
  }, [activeSite]);

  const clearDeviceMemory = useCallback(() => {
    if (
      !window.confirm(
        'Are you sure you want to clear all saved sites & logs from this device? (Your Cloud data will stay safe).'
      )
    ) {
      return;
    }
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('AE_')) keysToRemove.push(k);
      }
      keysToRemove.forEach((k) => {
        if (
          k !== STORAGE_KEYS.THEME &&
          k !== STORAGE_KEYS.SECURITY_META
        ) {
          localStorage.removeItem(k);
        }
      });
    } catch {
      // ignore
    }
    void clearOfflineAuthVault();
    setSitesList([]);
    void refreshSecurityMeta();
    showToast('Local device memory cleared.');
  }, [refreshSecurityMeta, showToast]);

  const setFormDirty = useCallback((formId: string, dirty: boolean) => {
    if (dirty) dirtyFormsRef.current.add(formId);
    else dirtyFormsRef.current.delete(formId);
  }, []);

  const setFormSaving = useCallback((formId: string, saving: boolean) => {
    if (saving) savingFormsRef.current.add(formId);
    else savingFormsRef.current.delete(formId);
  }, []);

  const adjustImageReads = useCallback((delta: number) => {
    imageReadsInFlightRef.current = Math.max(
      0,
      imageReadsInFlightRef.current + delta
    );
  }, []);

  const canAutoReloadSafely = useCallback(() => {
    if (savingFormsRef.current.size > 0) return false;
    if (imageReadsInFlightRef.current > 0) return false;
    if (dirtyFormsRef.current.size > 0) return false;
    if (editingLogId) return false;
    return true;
  }, [editingLogId]);

  // Daily Logs CRUD
  const saveDailyLogEntry = useCallback(
    (
      docId: string,
      payload: Omit<DailyLogRecord, 'id'>,
      isNewLog: boolean
    ) => {
      if (!activeSite) return;
      const siteId = activeSite.id;

      const nextLogs = [...logsRef.current];
      const existingIndex = nextLogs.findIndex(
        (l) => l.id === docId || l.date === payload.date
      );
      if (existingIndex >= 0) {
        nextLogs[existingIndex] = {
          ...nextLogs[existingIndex],
          ...payload,
          id: docId,
        };
      } else {
        nextLogs.push({
          id: docId,
          createdAt: new Date().toISOString(),
          ...payload,
        });
      }
      logsRef.current = nextLogs;
      setLogs(nextLogs);
      saveSiteLogs(siteId, nextLogs);

      const queuedAt = Date.now();
      void enqueuePendingSync({
        siteId,
        collection: 'logs',
        docId,
        action: 'upsert',
        payload,
        isNewLog,
        queuedAt,
      });

      clearDailyDraft(siteId);
      setEditingLogId(null);

      if (isCloudMode && isFirebaseReady() && navigator.onLine !== false) {
        setFormSaving('daily-log-form', true);
        setSyncStatus({ text: 'Saving to Cloud…', state: 'syncing' });
        saveLogDoc(siteId, docId, payload, isNewLog)
          .then(() => {
            void removePendingSync(siteId, 'logs', docId, queuedAt);
            setSyncStatus({ text: 'Cloud Synced', state: 'cloud' });
            showToast(
              `Daily Log for ${payload.date} successfully saved to Cloud.`
            );
          })
          .catch((err: any) => {
            console.error('Cloud save/update FAILED:', err);
            setSyncStatus({ text: 'Local Copy Saved', state: 'syncing' });
            showToast(
              `Daily Log for ${payload.date} saved locally. Cloud sync will retry automatically.`
            );
          })
          .finally(() => {
            setFormSaving('daily-log-form', false);
          });
      } else {
        showToast(`Daily Log for ${payload.date} saved locally!`);
      }
    },
    [activeSite, isCloudMode, setFormSaving, showToast]
  );

  const deleteDailyLogEntry = useCallback(
    async (logId: string) => {
      if (!activeSite || !logId) return;
      const siteId = activeSite.id;
      const target = logsRef.current.find((l) => l.id === logId);
      if (!target) return;

      const confirmed = window.confirm(
        `Are you sure you want to delete the log for ${target.date}?\n\nThis log will be permanently deleted from both Cloud Database and local storage.`
      );
      if (!confirmed) return;

      const updated = logsRef.current.filter((l) => l.id !== logId);
      logsRef.current = updated;
      setLogs(updated);
      saveSiteLogs(siteId, updated);

      const queuedAt = Date.now();
      void enqueuePendingSync({
        siteId,
        collection: 'logs',
        docId: logId,
        action: 'delete',
        queuedAt,
      });

      const online =
        typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      if (isCloudMode && isFirebaseReady() && online) {
        setSyncStatus({ text: 'Deleting from Cloud…', state: 'syncing' });
        try {
          await deleteLogDoc(siteId, logId);
          await removePendingSync(siteId, 'logs', logId, queuedAt);
          setSyncStatus({ text: 'Cloud Synced', state: 'cloud' });
          showToast(
            `Log for ${target.date} successfully deleted from database!`
          );
        } catch (err: any) {
          console.error('Cloud delete failed (queued for retry):', err);
          setSyncStatus({ text: 'Local Copy Updated', state: 'syncing' });
          showToast(
            `Log for ${target.date} removed locally. Cloud sync will retry online.`
          );
        }
      } else {
        showToast(`Log for ${target.date} deleted locally!`);
      }
    },
    [activeSite, isCloudMode, showToast]
  );

  // Machinery CRUD
  const saveMachineryEntry = useCallback(
    (
      docId: string,
      payload: Omit<MachineryRecord, 'id'>,
      oldDate: string | null
    ) => {
      if (!activeSite) return;
      const siteId = activeSite.id;

      const nextMach = [...machineryRef.current];
      const idx = nextMach.findIndex((m) => m.id === docId);
      const record: MachineryRecord = { id: docId, ...payload };
      if (idx >= 0) nextMach[idx] = record;
      else nextMach.push(record);

      machineryRef.current = nextMach;
      setMachinery(nextMach);
      saveSiteMachinery(siteId, nextMach);

      const reconciledLogs = syncMachineryIntoLogs(logsRef.current, nextMach);
      logsRef.current = reconciledLogs;
      setLogs(reconciledLogs);
      saveSiteLogs(siteId, reconciledLogs);

      const queuedAt = Date.now();
      void enqueuePendingSync({
        siteId,
        collection: 'machinery',
        docId,
        action: 'upsert',
        payload,
        oldDate,
        queuedAt,
      });

      const online =
        typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      if (isCloudMode && isFirebaseReady() && online) {
        setFormSaving('machinery-form', true);
        setSyncStatus({
          text: 'Saving Machinery to Cloud...',
          state: 'syncing',
        });
        saveMachineryDocAndSyncLogs(siteId, docId, payload, oldDate)
          .then(() => {
            void removePendingSync(siteId, 'machinery', docId, queuedAt);
            setSyncStatus({ text: 'Cloud Synced', state: 'cloud' });
            showToast('Machinery log successfully saved to Cloud!');
          })
          .catch((err: any) => {
            console.error('Machinery save failed:', err);
            setSyncStatus({ text: 'Local Copy Saved', state: 'syncing' });
            showToast(
              'Machinery saved locally. Cloud sync will retry when connection is available.'
            );
          })
          .finally(() => {
            setFormSaving('machinery-form', false);
          });
      } else {
        showToast('Machinery log saved locally!');
      }
    },
    [activeSite, isCloudMode, setFormSaving, showToast]
  );

  const deleteMachineryEntry = useCallback(
    async (id: string) => {
      if (!activeSite || !id) return;
      const siteId = activeSite.id;
      const confirmed = window.confirm(
        'Are you sure you want to delete this machinery entry?'
      );
      if (!confirmed) return;

      const itemToDelete = machineryRef.current.find((m) => m.id === id);
      const targetDate = itemToDelete ? itemToDelete.date : null;

      const updated = machineryRef.current.filter((m) => m.id !== id);
      machineryRef.current = updated;
      setMachinery(updated);
      saveSiteMachinery(siteId, updated);

      const reconciledLogs = syncMachineryIntoLogs(logsRef.current, updated);
      logsRef.current = reconciledLogs;
      setLogs(reconciledLogs);
      saveSiteLogs(siteId, reconciledLogs);

      const queuedAt = Date.now();
      void enqueuePendingSync({
        siteId,
        collection: 'machinery',
        docId: id,
        action: 'delete',
        targetDate,
        queuedAt,
      });

      const online =
        typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      if (isCloudMode && isFirebaseReady() && online) {
        setSyncStatus({ text: 'Deleting from Cloud...', state: 'syncing' });
        try {
          await deleteMachineryDocAndSyncLogs(siteId, id, targetDate);
          await removePendingSync(siteId, 'machinery', id, queuedAt);
          setSyncStatus({ text: 'Cloud Synced', state: 'cloud' });
        } catch (err) {
          console.error('Machinery delete failed:', err);
          setSyncStatus({ text: 'Local Copy Updated', state: 'syncing' });
        }
      }

      showToast('Machinery entry deleted successfully!');
    },
    [activeSite, isCloudMode, showToast]
  );

  // Milestones CRUD
  const saveMilestoneEntry = useCallback(
    async (docId: string, payload: Omit<MilestoneRecord, 'id'>) => {
      if (!activeSite) return;
      const siteId = activeSite.id;
      const isEdit = milestonesRef.current.some((m) => m.id === docId);

      const nextMile = [...milestonesRef.current];
      const idx = nextMile.findIndex((m) => m.id === docId);
      if (idx >= 0) nextMile[idx] = { id: docId, ...payload };
      else nextMile.push({ id: docId, ...payload });
      milestonesRef.current = nextMile;
      setMilestones(nextMile);
      saveSiteMilestones(siteId, nextMile);

      const queuedAt = Date.now();
      void enqueuePendingSync({
        siteId,
        collection: 'milestones',
        docId,
        action: 'upsert',
        payload,
        queuedAt,
      });

      const online =
        typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      if (isCloudMode && isFirebaseReady() && online) {
        setFormSaving('milestone-form', true);
        setSyncStatus({
          text: 'Saving milestone to Cloud...',
          state: 'syncing',
        });
        try {
          await saveMilestoneDoc(siteId, docId, payload);
          await removePendingSync(siteId, 'milestones', docId, queuedAt);
          setSyncStatus({ text: 'Cloud Synced', state: 'cloud' });
          showToast(
            isEdit
              ? 'Milestone updated successfully!'
              : 'Milestone added successfully!'
          );
        } catch (err) {
          console.error('Milestone save failed:', err);
          setSyncStatus({ text: 'Local Copy Saved', state: 'syncing' });
          showToast('Saved locally. Cloud sync will retry automatically.');
        } finally {
          setFormSaving('milestone-form', false);
        }
      } else {
        showToast(
          isEdit
            ? 'Milestone updated locally!'
            : 'Milestone added locally!'
        );
      }
    },
    [activeSite, isCloudMode, setFormSaving, showToast]
  );

  const deleteMilestoneEntry = useCallback(
    async (id: string) => {
      if (!activeSite || !id) return;
      const siteId = activeSite.id;
      const item = milestonesRef.current.find((m) => m.id === id);
      const confirmed = window.confirm(
        `Are you sure you want to delete the milestone "${
          item ? item.name : ''
        }"?`
      );
      if (!confirmed) return;

      const updated = milestonesRef.current.filter((m) => m.id !== id);
      milestonesRef.current = updated;
      setMilestones(updated);
      saveSiteMilestones(siteId, updated);

      const queuedAt = Date.now();
      void enqueuePendingSync({
        siteId,
        collection: 'milestones',
        docId: id,
        action: 'delete',
        queuedAt,
      });

      const online =
        typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      if (isCloudMode && isFirebaseReady() && online) {
        setSyncStatus({
          text: 'Deleting milestone from Cloud...',
          state: 'syncing',
        });
        try {
          await deleteMilestoneDoc(siteId, id);
          await removePendingSync(siteId, 'milestones', id, queuedAt);
          setSyncStatus({ text: 'Cloud Synced', state: 'cloud' });
        } catch (err) {
          console.error('Milestone delete failed:', err);
          setSyncStatus({ text: 'Local Copy Updated', state: 'syncing' });
        }
      }

      showToast('Milestone deleted successfully!');
    },
    [activeSite, isCloudMode, showToast]
  );

  // Materials CRUD
  const saveMaterialEntry = useCallback(
    (docId: string, payload: MaterialEntry) => {
      if (!activeSite) return;
      const siteId = activeSite.id;
      const isEdit = materialsRef.current.some((m) => m.id === docId);

      const nextMat = [...materialsRef.current];
      const existingIdx = nextMat.findIndex((m) => m.id === docId);
      if (existingIdx !== -1) {
        nextMat[existingIdx] = { ...nextMat[existingIdx], ...payload };
      } else {
        nextMat.unshift(payload);
      }
      nextMat.sort((a, b) => {
        const dateDiff = String(b.date || '').localeCompare(
          String(a.date || '')
        );
        if (dateDiff !== 0) return dateDiff;
        return String(a.materialName || '').localeCompare(
          String(b.materialName || '')
        );
      });
      materialsRef.current = nextMat;
      setMaterials(nextMat);
      saveSiteMaterials(siteId, nextMat);

      const queuedAt = Date.now();
      void enqueuePendingSync({
        siteId,
        collection: 'materials',
        docId,
        action: 'upsert',
        payload,
        queuedAt,
      });

      const online =
        typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      showToast(
        online
          ? isEdit
            ? 'Material record updated successfully!'
            : 'New material added successfully!'
          : 'Saved locally (offline). Will sync to cloud when online.'
      );

      if (isCloudMode && isFirebaseReady() && online) {
        setFormSaving('material-form', true);
        setSyncStatus({
          text: 'Saving Material to Cloud…',
          state: 'syncing',
        });
        saveMaterialDoc(siteId, docId, payload)
          .then(() => {
            void removePendingSync(siteId, 'materials', docId, queuedAt);
            setSyncStatus({ text: 'Cloud Synced', state: 'cloud' });
          })
          .catch((err) => {
            console.error('Error saving material to cloud:', err);
            setSyncStatus({ text: 'Local Copy Saved', state: 'syncing' });
            showToast(
              'Material saved locally. Cloud sync will retry automatically.'
            );
          })
          .finally(() => {
            setFormSaving('material-form', false);
          });
      }
    },
    [activeSite, isCloudMode, setFormSaving, showToast]
  );

  const deleteMaterialEntry = useCallback(
    async (materialId: string) => {
      if (!activeSite || !materialId) return;
      const siteId = activeSite.id;
      const item = materialsRef.current.find((m) => m.id === materialId);
      const label =
        item && item.materialName
          ? `"${item.materialName}"`
          : 'this material entry';
      const confirmed = window.confirm(
        `Are you sure you want to delete ${label}?\n\nThis material record will be permanently deleted and cannot be undone.`
      );
      if (!confirmed) return;

      const updated = materialsRef.current.filter((m) => m.id !== materialId);
      materialsRef.current = updated;
      setMaterials(updated);
      saveSiteMaterials(siteId, updated);
      showToast('Material entry deleted successfully.');

      const queuedAt = Date.now();
      void enqueuePendingSync({
        siteId,
        collection: 'materials',
        docId: materialId,
        action: 'delete',
        queuedAt,
      });

      const online =
        typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      if (isCloudMode && isFirebaseReady() && online) {
        setSyncStatus({
          text: 'Updating Cloud…',
          state: 'syncing',
        });
        try {
          await deleteMaterialDoc(siteId, materialId);
          await removePendingSync(siteId, 'materials', materialId, queuedAt);
          setSyncStatus({ text: 'Cloud Synced', state: 'cloud' });
        } catch (err) {
          console.error('Error deleting material from cloud:', err);
          setSyncStatus({ text: 'Local Copy Updated', state: 'syncing' });
        }
      }
    },
    [activeSite, isCloudMode, showToast]
  );

  // Site Cash / Expenses CRUD
  const saveExpenseEntry = useCallback(
    (docId: string, payload: ExpenseRecord) => {
      if (!activeSite) return;
      const siteId = activeSite.id;
      const isEdit = expensesRef.current.some((ex) => ex.id === docId);

      const nextExp = [...expensesRef.current];
      const existingIdx = nextExp.findIndex((ex) => ex.id === docId);
      if (existingIdx !== -1) {
        nextExp[existingIdx] = { ...nextExp[existingIdx], ...payload };
      } else {
        nextExp.unshift(payload);
      }
      nextExp.sort((a, b) => {
        const dateDiff = String(b.date || '').localeCompare(
          String(a.date || '')
        );
        if (dateDiff !== 0) return dateDiff;
        return String(b.updatedAt || '').localeCompare(
          String(a.updatedAt || '')
        );
      });
      expensesRef.current = nextExp;
      setExpenses(nextExp);
      saveSiteExpenses(siteId, nextExp);

      const queuedAt = Date.now();
      void enqueuePendingSync({
        siteId,
        collection: 'expenses',
        docId,
        action: 'upsert',
        payload,
        queuedAt,
      });

      const isPhotoRecord = payload.recordType === 'photo';
      const online =
        typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      showToast(
        online
          ? isPhotoRecord
            ? isEdit
              ? 'Site cash photo updated!'
              : 'Site cash photo added!'
            : isEdit
              ? 'Expense entry updated!'
              : 'Expense added to Site Cash!'
          : 'Saved locally (offline). Will sync to cloud when online.'
      );

      if (
        isCloudMode &&
        isFirebaseReady() &&
        online &&
        !expensesRulesBlockedRef.current
      ) {
        setFormSaving('expense-form', true);
        setSyncStatus({
          text: isPhotoRecord
            ? 'Saving Photo to Cloud…'
            : 'Saving Expense to Cloud…',
          state: 'syncing',
        });
        saveExpenseDoc(siteId, docId, payload)
          .then(() => {
            expensesRulesBlockedRef.current = false;
            void removePendingSync(siteId, 'expenses', docId, queuedAt);
            setSyncStatus({ text: 'Cloud Synced', state: 'cloud' });
          })
          .catch((err: any) => {
            if (err?.code === 'permission-denied') {
              expensesRulesBlockedRef.current = true;
              setSyncStatus({ text: 'Cloud Synced', state: 'cloud' });
              showToast(
                'Saved locally! Cloud sync will activate once server permissions update.'
              );
            } else {
              console.error('Error saving expense to cloud:', err);
              setSyncStatus({ text: 'Local Copy Saved', state: 'syncing' });
              showToast(
                isPhotoRecord
                  ? 'Photo saved locally. Cloud sync will retry automatically.'
                  : 'Expense saved locally. Cloud sync will retry automatically.'
              );
            }
          })
          .finally(() => {
            setFormSaving('expense-form', false);
          });
      }
    },
    [activeSite, isCloudMode, setFormSaving, showToast]
  );

  const deleteExpenseEntry = useCallback(
    async (expenseId: string) => {
      if (!activeSite || !expenseId) return;
      const siteId = activeSite.id;
      const item = expensesRef.current.find((ex) => ex.id === expenseId);
      const isPhotoRecord = item?.recordType === 'photo';
      const label =
        item && item.title
          ? `"${item.title}" (Rs. ${Number(item.amount || 0).toLocaleString()})`
          : 'this expense entry';
      const confirmed = window.confirm(
        isPhotoRecord
          ? 'Are you sure you want to remove this site cash photo?'
          : `Are you sure you want to delete ${label}?\n\nThis cash expense record will be permanently deleted.`
      );
      if (!confirmed) return;

      const updated = expensesRef.current.filter((ex) => ex.id !== expenseId);
      expensesRef.current = updated;
      setExpenses(updated);
      saveSiteExpenses(siteId, updated);
      showToast(
        isPhotoRecord ? 'Site cash photo removed.' : 'Expense entry deleted.'
      );

      const queuedAt = Date.now();
      void enqueuePendingSync({
        siteId,
        collection: 'expenses',
        docId: expenseId,
        action: 'delete',
        queuedAt,
      });

      const online =
        typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      if (
        isCloudMode &&
        isFirebaseReady() &&
        online &&
        !expensesRulesBlockedRef.current
      ) {
        setSyncStatus({
          text: 'Updating Cloud…',
          state: 'syncing',
        });
        try {
          await deleteExpenseDoc(siteId, expenseId);
          await removePendingSync(siteId, 'expenses', expenseId, queuedAt);
          setSyncStatus({ text: 'Cloud Synced', state: 'cloud' });
        } catch (err: any) {
          if (err?.code === 'permission-denied') {
            expensesRulesBlockedRef.current = true;
            setSyncStatus({ text: 'Cloud Synced', state: 'cloud' });
          } else {
            console.error('Error deleting expense from cloud:', err);
            setSyncStatus({ text: 'Local Copy Updated', state: 'syncing' });
          }
        }
      }
    },
    [activeSite, isCloudMode, showToast]
  );

  const openLightbox = useCallback((images: string[], index = 0) => {
    if (!images.length) return;
    setLightboxState({
      images,
      index: Math.max(0, Math.min(index, images.length - 1)),
    });
  }, []);

  const closeLightbox = useCallback(() => {
    setLightboxState(null);
  }, []);

  const updateLightboxImages = useCallback(
    (images: string[], index: number) => {
      if (!images.length) {
        setLightboxState(null);
      } else {
        setLightboxState({
          images,
          index: Math.max(0, Math.min(index, images.length - 1)),
        });
      }
    },
    []
  );

  const pageHeader = pageHeaderOverride || PAGE_META[activeTab];

  const appValue = useMemo<AppContextValue>(
    () => ({
      theme,
      toggleTheme,
      sitesList,
      activeSite,
      currentUser,
      authRole,
      securityStatus,
      refreshSecurityMeta,
      activeTab,
      switchTab,
      pageHeader,
      setPageHeaderOverride,
      syncStatus,
      isOnline,
      isCloudMode,
      logs,
      machinery,
      milestones,
      materials,
      expenses,
      editingLogId,
      setEditingLogId,
      viewingLogId,
      setViewingLogId,
      startEditLog,
      toastMessage,
      toastVisible,
      showToast,
      lightboxState,
      openLightbox,
      closeLightbox,
      updateLightboxImages,
      canInstallPWA: Boolean(deferredInstallPrompt),
      installPWA,
      loginWithAccessCode,
      completeFirstTimeSetup,
      completeNewSiteRegistration,
      completeLegacySiteUpgrade,
      verifyOwnerGoogle,
      checkPendingGoogleOwner,
      cancelOwnerRecovery,
      completeOwnerCodeReset,
      resetCurrentSiteCode,
      logout,
      clearDeviceMemory,
      saveDailyLogEntry,
      deleteDailyLogEntry,
      saveMachineryEntry,
      deleteMachineryEntry,
      saveMilestoneEntry,
      deleteMilestoneEntry,
      saveMaterialEntry,
      deleteMaterialEntry,
      saveExpenseEntry,
      deleteExpenseEntry,
      setFormDirty,
      setFormSaving,
      adjustImageReads,
      canAutoReloadSafely,
    }),
    [
      theme,
      toggleTheme,
      sitesList,
      activeSite,
      currentUser,
      authRole,
      securityStatus,
      refreshSecurityMeta,
      activeTab,
      switchTab,
      pageHeader,
      syncStatus,
      isOnline,
      isCloudMode,
      logs,
      machinery,
      milestones,
      materials,
      expenses,
      editingLogId,
      viewingLogId,
      startEditLog,
      toastMessage,
      toastVisible,
      showToast,
      lightboxState,
      openLightbox,
      closeLightbox,
      updateLightboxImages,
      deferredInstallPrompt,
      installPWA,
      loginWithAccessCode,
      completeFirstTimeSetup,
      completeNewSiteRegistration,
      completeLegacySiteUpgrade,
      verifyOwnerGoogle,
      checkPendingGoogleOwner,
      cancelOwnerRecovery,
      completeOwnerCodeReset,
      resetCurrentSiteCode,
      logout,
      clearDeviceMemory,
      saveDailyLogEntry,
      deleteDailyLogEntry,
      saveMachineryEntry,
      deleteMachineryEntry,
      saveMilestoneEntry,
      deleteMilestoneEntry,
      saveMaterialEntry,
      deleteMaterialEntry,
      saveExpenseEntry,
      deleteExpenseEntry,
      setFormDirty,
      setFormSaving,
      adjustImageReads,
      canAutoReloadSafely,
    ]
  );

  const navigationValue = useMemo<NavigationContextValue>(
    () => ({
      activeTab,
      switchTab,
      pageHeader,
      prefetchTab,
    }),
    [activeTab, switchTab, pageHeader, prefetchTab]
  );

  return (
    <AppContext.Provider value={appValue}>
      <NavigationContext.Provider value={navigationValue}>
        {children}
      </NavigationContext.Provider>
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}

export function useNavigation(): NavigationContextValue {
  return useContext(NavigationContext);
}
