import {
  BUILT_IN_FIREBASE_CONFIG,
  FIREBASE_APP_CHECK_SITE_KEY,
} from '../constants/defaults';
import type {
  AuthRole,
  CompanySecurityMeta,
  DailyLogRecord,
  ExpenseRecord,
  MachineryRecord,
  MaterialEntry,
  MilestoneRecord,
  SiteRecord,
} from '../types';

let dbInstance: any = null;
let authInstance: any = null;
let appCheckActivated = false;
let firebaseInitialized = false;
let initAttempted = false;
let persistenceSettled = true;
let abortGuardInstalled = false;
let authHydrated = false;
let authHydrationPromise: Promise<void> | null = null;
let authTransitionPromise: Promise<void> | null = null;
let authRecoveryPromise: Promise<boolean> | null = null;
let recyclePromise: Promise<boolean> | null = null;
let lastFreshSignInAt = 0;
let authInFlightPromise: Promise<
  | { ok: true; uid: string; email: string | null; isAnonymous: boolean }
  | { ok: false; error: any }
> | null = null;
let redirectResultPromise: Promise<{
  email: string | null;
  uid: string | null;
}> | null = null;

export function isIndexedDbAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { name?: string; code?: string; message?: string };
  const msg = String(anyErr.message || '');
  return (
    anyErr.name === 'AbortError' ||
    anyErr.code === 'aborted' ||
    /transaction was aborted/i.test(msg)
  );
}

export function isFirestoreInternalAssertionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { code?: string; message?: string };
  const code = String(anyErr.code || '').toLowerCase();
  const msg = String(anyErr.message || '');
  return (
    code === 'internal' ||
    /INTERNAL ASSERTION FAILED|unexpected state/i.test(msg)
  );
}

function installIndexedDbAbortGuard(): void {
  if (abortGuardInstalled || typeof window === 'undefined') return;
  abortGuardInstalled = true;
  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    if (isIndexedDbAbortError(event.reason)) {
      event.preventDefault();
      console.warn(
        'Recovered from transient browser IndexedDB transaction abort:',
        event.reason?.message || event.reason
      );
      return;
    }
    if (isFirestoreInternalAssertionError(event.reason)) {
      event.preventDefault();
      console.warn(
        'Recovering Cloud client after transient internal state error:',
        event.reason?.message || event.reason
      );
      void recycleFirestoreInstance();
    }
  });
}

export async function waitForFirestorePersistence(): Promise<void> {
  persistenceSettled = true;
}

export async function recycleFirestoreInstance(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.firebase) return false;
  if (recyclePromise) return recyclePromise;

  recyclePromise = (async () => {
    try {
      const oldDb = dbInstance;
      firebaseInitialized = false;
      dbInstance = null;
      if (oldDb && typeof oldDb.terminate === 'function') {
        await withOperationTimeout(oldDb.terminate(), 2000).catch(() => {});
      }
      if (Array.isArray(window.firebase.apps) && window.firebase.apps.length > 0) {
        const defaultApp = window.firebase.app();
        if (defaultApp && typeof defaultApp.delete === 'function') {
          await withOperationTimeout(defaultApp.delete(), 2500).catch(() => {});
        }
      }
      authInstance = null;
      authHydrated = false;
      authHydrationPromise = null;
      initAttempted = false;
      const reinit = initFirebaseApp();
      return reinit.initialized;
    } catch {
      return initFirebaseApp().initialized;
    }
  })().finally(() => {
    recyclePromise = null;
  });

  return recyclePromise;
}

export async function resetFirestoreNetwork(): Promise<void> {
  // Intentionally do not toggle disableNetwork()/enableNetwork() on Firestore 10.8.0
  // as mid-flight network toggles trigger INTERNAL ASSERTION FAILED: Unexpected state.
  // Slow or wedged SDK calls fall back automatically to HTTPS Firestore REST API.
}

export async function ensureFirestoreOnline(): Promise<void> {
  if (!isFirebaseReady() && initAttempted === false) {
    initFirebaseApp();
  }
}

function isTransientFirestoreError(err: any): boolean {
  if (!err || typeof err !== 'object') return false;
  if (isIndexedDbAbortError(err) || isFirestoreInternalAssertionError(err)) {
    return true;
  }
  const code = String(err.code || '').toLowerCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'timeout' ||
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'aborted' ||
    code === 'resource-exhausted' ||
    code === 'auth/network-request-failed' ||
    msg.includes('network') ||
    msg.includes('offline') ||
    msg.includes('client is offline')
  );
}

function withOperationTimeout<T>(
  promise: Promise<T>,
  ms: number,
  timeoutMessage = 'Connection is slow — switching to fast fallback.'
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      const err: any = new Error(timeoutMessage);
      err.code = 'timeout';
      reject(err);
    }, ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function encodeDocPath(docPath: string): string {
  return docPath
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

function fromFirestoreRestValue(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('stringValue' in val) return String(val.stringValue);
  if ('arrayValue' in val) {
    const values = Array.isArray(val.arrayValue?.values)
      ? val.arrayValue.values
      : [];
    return values.map((v: any) => fromFirestoreRestValue(v));
  }
  if ('mapValue' in val) {
    return fromFirestoreRestFields(val.mapValue?.fields || {});
  }
  return undefined;
}

function fromFirestoreRestFields(
  fields: Record<string, any> | undefined
): Record<string, any> {
  const out: Record<string, any> = {};
  if (!fields || typeof fields !== 'object') return out;
  for (const [key, rawVal] of Object.entries(fields)) {
    out[key] = fromFirestoreRestValue(rawVal);
  }
  return out;
}

function toFirestoreRestValue(val: any): any {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val)
      ? { integerValue: String(val) }
      : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val
          .filter((item) => item !== undefined)
          .map((item) => toFirestoreRestValue(item)),
      },
    };
  }
  if (typeof val === 'object') {
    return {
      mapValue: {
        fields: toFirestoreRestFields(val),
      },
    };
  }
  return { stringValue: String(val) };
}

function toFirestoreRestFields(obj: Record<string, any>): Record<string, any> {
  const fields: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v === undefined) continue;
    fields[k] = toFirestoreRestValue(v);
  }
  return fields;
}

async function getCurrentIdTokenSafe(forceRefresh = false): Promise<string | null> {
  const user = authInstance?.currentUser;
  if (!user || typeof user.getIdToken !== 'function') return null;
  try {
    return await withOperationTimeout(user.getIdToken(forceRefresh), 4500);
  } catch {
    return null;
  }
}

async function firestoreGetDocRest(
  docPath: string,
  timeoutMs = 6500
): Promise<{ exists: boolean; id: string; data: () => any }> {
  const docId = docPath.split('/').filter(Boolean).pop() || '';
  const url = `https://firestore.googleapis.com/v1/projects/${BUILT_IN_FIREBASE_CONFIG.projectId}/databases/(default)/documents/${encodeDocPath(
    docPath
  )}`;

  const attempt = async (forceTokenRefresh: boolean) => {
    const token = await getCurrentIdTokenSafe(forceTokenRefresh);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers: Record<string, string> = {};
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch(url, {
        method: 'GET',
        headers,
        signal: controller.signal,
        cache: 'no-store',
      });
      return res;
    } finally {
      window.clearTimeout(timer);
    }
  };

  let res: Response;
  try {
    res = await attempt(false);
    if (res.status === 401) {
      res = await attempt(true);
    }
  } catch (fetchErr: any) {
    const err: any = new Error(
      fetchErr?.name === 'AbortError'
        ? 'Cloud request timed out. Please check your internet connection.'
        : 'Unable to reach cloud server. Please check your internet connection.'
    );
    err.code = fetchErr?.name === 'AbortError' ? 'timeout' : 'unavailable';
    throw err;
  }

  if (res.status === 404) {
    return {
      exists: false,
      id: docId,
      data: () => undefined,
    };
  }

  if (res.status === 403 || res.status === 401) {
    const err: any = new Error('Missing or insufficient permissions.');
    err.code = 'permission-denied';
    throw err;
  }

  if (!res.ok) {
    const err: any = new Error('Unable to reach cloud server.');
    err.code = 'unavailable';
    throw err;
  }

  const json = await res.json();
  const parsedData = fromFirestoreRestFields(json?.fields || {});
  return {
    exists: true,
    id: docId,
    data: () => parsedData,
  };
}

async function firestoreWriteDocRest(
  docPath: string,
  data: Record<string, any>,
  opts?: { updateMaskFields?: string[]; mustExist?: boolean },
  timeoutMs = 7000
): Promise<void> {
  const params = new URLSearchParams();
  if (opts?.updateMaskFields?.length) {
    opts.updateMaskFields.forEach((f) => params.append('updateMask.fieldPaths', f));
  }
  if (opts?.mustExist) {
    params.append('currentDocument.exists', 'true');
  }
  const qs = params.toString();
  const url = `https://firestore.googleapis.com/v1/projects/${BUILT_IN_FIREBASE_CONFIG.projectId}/databases/(default)/documents/${encodeDocPath(
    docPath
  )}${qs ? '?' + qs : ''}`;

  const attempt = async (forceTokenRefresh: boolean) => {
    const token = await getCurrentIdTokenSafe(forceTokenRefresh);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      return await fetch(url, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ fields: toFirestoreRestFields(data) }),
        signal: controller.signal,
        cache: 'no-store',
      });
    } finally {
      window.clearTimeout(timer);
    }
  };

  let res: Response;
  try {
    res = await attempt(false);
    if (res.status === 401) {
      res = await attempt(true);
    }
  } catch (fetchErr: any) {
    const err: any = new Error(
      fetchErr?.name === 'AbortError'
        ? 'Cloud request timed out. Please check your internet connection.'
        : 'Unable to reach cloud server. Please check your internet connection.'
    );
    err.code = fetchErr?.name === 'AbortError' ? 'timeout' : 'unavailable';
    throw err;
  }

  if (res.status === 403 || res.status === 401) {
    const err: any = new Error('Missing or insufficient permissions.');
    err.code = 'permission-denied';
    throw err;
  }

  if (!res.ok) {
    const err: any = new Error('Unable to save changes to cloud server.');
    err.code = 'unavailable';
    throw err;
  }
}

async function withFirestoreRetry<T = any>(
  operation: () => Promise<any>,
  timeoutMs = 5500
): Promise<T> {
  try {
    return (await withOperationTimeout(operation(), timeoutMs)) as T;
  } catch (err: any) {
    if (isFirestoreInternalAssertionError(err)) {
      await recycleFirestoreInstance();
      throw err;
    }
    if (!isTransientFirestoreError(err)) {
      throw err;
    }
    const isOnlineNow =
      typeof navigator === 'undefined' || navigator.onLine !== false;
    if (!isOnlineNow) {
      throw err;
    }
    await new Promise<void>((resolve) => window.setTimeout(resolve, 180));
    return (await withOperationTimeout(operation(), timeoutMs)) as T;
  }
}

export function isFirebaseReady(): boolean {
  return Boolean(firebaseInitialized && dbInstance);
}

export function normalizeAccessCode(code: string | undefined | null): string {
  return String(code || '').trim();
}

// Pure-JS SHA-256 fallback so hashing works even on non-HTTPS LAN testing where crypto.subtle is undefined
function sha256FallbackHex(ascii: string): string {
  const bytes = new TextEncoder().encode(ascii);
  const rightRotate = (value: number, amount: number) =>
    (value >>> amount) | (value << (32 - amount));

  const maxWord = Math.pow(2, 32);
  const words: number[] = [];
  const asciiBitLength = bytes.length * 8;

  let hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;

  const isComposite: Record<number, boolean> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = true;
      }
      hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  const padded = Array.from(bytes);
  padded.push(0x80);
  while (padded.length % 64 !== 56) padded.push(0);

  for (let i = 0; i < padded.length; i++) {
    words[i >> 2] |= padded[i] << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength | 0;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0, 8);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash = [(temp1 + temp2) | 0].concat(hash);
      hash[4] = (hash[4] + temp1) | 0;
    }

    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  let result = '';
  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

export async function sha256Hex(input: string): Promise<string> {
  if (
    typeof crypto !== 'undefined' &&
    crypto.subtle &&
    typeof crypto.subtle.digest === 'function'
  ) {
    try {
      const data = new TextEncoder().encode(input);
      const buf = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      return sha256FallbackHex(input);
    }
  }
  return sha256FallbackHex(input);
}

export async function hashMasterCode(code: string): Promise<string> {
  return sha256Hex('AE_MASTER_V1:' + normalizeAccessCode(code));
}

export async function hashSetupCode(code: string): Promise<string> {
  return sha256Hex('AE_SETUP_V1:' + normalizeAccessCode(code));
}

export async function hashSiteCode(
  siteId: string,
  code: string
): Promise<string> {
  return sha256Hex(`AE_SITE_V1:${siteId}:${normalizeAccessCode(code)}`);
}

export function initFirebaseApp(): { initialized: boolean; db: any } {
  installIndexedDbAbortGuard();

  if (firebaseInitialized && dbInstance) {
    return { initialized: true, db: dbInstance };
  }
  initAttempted = true;

  try {
    if (!window.firebase) {
      initAttempted = false;
      return { initialized: false, db: null };
    }

    if (!window.firebase.apps || !window.firebase.apps.length) {
      window.firebase.initializeApp(BUILT_IN_FIREBASE_CONFIG);
    }

    if (
      !appCheckActivated &&
      FIREBASE_APP_CHECK_SITE_KEY &&
      typeof window.firebase.appCheck === 'function'
    ) {
      try {
        window.firebase
          .appCheck()
          .activate(FIREBASE_APP_CHECK_SITE_KEY, true);
        appCheckActivated = true;
      } catch (acErr) {
        console.warn('App Check activation skipped:', acErr);
      }
    }

    if (
      typeof window.firebase.auth !== 'function' ||
      typeof window.firebase.firestore !== 'function'
    ) {
      initAttempted = false;
      return { initialized: false, db: null };
    }

    authInstance = window.firebase.auth();
    const alreadyHadDb = Boolean(dbInstance);
    dbInstance = window.firebase.firestore();
    firebaseInitialized = true;

    if (!alreadyHadDb) {
      try {
        if (typeof dbInstance.settings === 'function') {
          // Force long-polling to eliminate 10s+ WebChannel auto-detect stalls in iframes/mobile proxies
          // and ignoreUndefinedProperties so optional undefined fields never reject a document save
          dbInstance.settings({
            experimentalForceLongPolling: true,
            ignoreUndefinedProperties: true,
            merge: true,
          });
        }
      } catch {
        // ignore if settings already locked
      }
      // Offline records and auth vault are managed cleanly in localStorage + AE_OFFLINE_AUTH_DB,
      // so we intentionally avoid Firestore multi-tab IndexedDB persistence which triggers
      // v10.8.0 INTERNAL ASSERTION FAILED: Unexpected state in iframes and PWA reloads.
      persistenceSettled = true;
    }

    return { initialized: true, db: dbInstance };
  } catch (err) {
    console.warn('Cloud initialization warning:', err);
    firebaseInitialized = false;
    dbInstance = null;
    initAttempted = false;
    return { initialized: false, db: null };
  }
}

export async function waitForFirebaseSdkReady(
  timeoutMs = 8000
): Promise<{ initialized: boolean; db: any }> {
  const immediate = initFirebaseApp();
  if (immediate.initialized) return immediate;
  if (typeof window === 'undefined') return immediate;

  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, 120));
    const check = initFirebaseApp();
    if (check.initialized) return check;
  }
  return initFirebaseApp();
}

const FIREBASE_AUTH_SCRIPT_URL =
  'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth-compat.js';
let authSdkLoadPromise: Promise<boolean> | null = null;

function ensureFirebaseAuthSdkLoaded(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (typeof window.firebase?.auth === 'function') {
    return Promise.resolve(true);
  }
  if (authSdkLoadPromise) {
    return authSdkLoadPromise;
  }

  authSdkLoadPromise = new Promise<boolean>((resolve) => {
    const finish = (ok: boolean) => {
      if (!ok) authSdkLoadPromise = null;
      resolve(ok);
    };

    const existingScript = Array.from(
      document.querySelectorAll('script')
    ).find((s) => s.src && s.src.includes('firebase-auth-compat.js'));

    // If an existing script tag hasn't populated window.firebase.auth yet, inject a fresh tag with onload
    const injectScript = () => {
      const script = document.createElement('script');
      script.src = FIREBASE_AUTH_SCRIPT_URL;
      script.async = true;
      const timer = window.setTimeout(() => {
        finish(typeof window.firebase?.auth === 'function');
      }, 6000);
      script.onload = () => {
        window.clearTimeout(timer);
        finish(typeof window.firebase?.auth === 'function');
      };
      script.onerror = () => {
        window.clearTimeout(timer);
        finish(false);
      };
      document.head.appendChild(script);
    };

    if (existingScript) {
      // Wait briefly in case deferred script is still executing
      window.setTimeout(() => {
        if (typeof window.firebase?.auth === 'function') {
          finish(true);
        } else {
          injectScript();
        }
      }, 250);
    } else {
      injectScript();
    }
  });

  return authSdkLoadPromise;
}

async function waitForAuthHydration(auth: any): Promise<void> {
  if (!auth || authHydrated || auth.currentUser) {
    authHydrated = true;
    return;
  }
  if (typeof auth.authStateReady === 'function') {
    try {
      await Promise.race([
        auth.authStateReady(),
        new Promise<void>((resolve) => window.setTimeout(resolve, 1400)),
      ]);
      authHydrated = true;
      return;
    } catch {
      // fall through to onAuthStateChanged
    }
  }
  if (!authHydrationPromise) {
    authHydrationPromise = new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        authHydrated = true;
        resolve();
      };
      const timer = window.setTimeout(done, 1400);
      try {
        const unsub = auth.onAuthStateChanged(
          () => {
            window.clearTimeout(timer);
            try {
              if (typeof unsub === 'function') unsub();
            } catch {
              // ignore
            }
            done();
          },
          () => {
            window.clearTimeout(timer);
            done();
          }
        );
      } catch {
        window.clearTimeout(timer);
        done();
      }
    });
  }
  await authHydrationPromise;
}

async function fallbackAuthPersistenceIfAborted(
  auth: any,
  level: 'session' | 'none' = 'session'
): Promise<void> {
  const Persistence = window.firebase?.auth?.Auth?.Persistence;
  if (!auth || typeof auth.setPersistence !== 'function' || !Persistence) {
    return;
  }
  if (level === 'none') {
    try {
      await withOperationTimeout(auth.setPersistence(Persistence.NONE), 2000);
    } catch {
      // ignore
    }
    return;
  }
  try {
    await withOperationTimeout(auth.setPersistence(Persistence.SESSION), 2000);
  } catch {
    try {
      await withOperationTimeout(auth.setPersistence(Persistence.NONE), 2000);
    } catch {
      // ignore
    }
  }
}

async function ensureAuthInstanceReady(): Promise<any | null> {
  if (!isFirebaseReady()) {
    await waitForFirebaseSdkReady(6000);
  }
  if (!isFirebaseReady()) return null;

  if (typeof window.firebase?.auth !== 'function') {
    await ensureFirebaseAuthSdkLoaded();
  }
  if (!authInstance && typeof window.firebase?.auth === 'function') {
    authInstance = window.firebase.auth();
  }
  return authInstance || null;
}

async function trackedSignOut(auth: any): Promise<void> {
  if (!auth || typeof auth.signOut !== 'function') return;
  const run = (async () => {
    try {
      await withOperationTimeout(auth.signOut(), 3000);
    } catch {
      // ignore
    }
  })().finally(() => {
    if (authTransitionPromise === run) {
      authTransitionPromise = null;
    }
  });
  authTransitionPromise = run;
  await run;
}

export async function ensureFirebaseAuth(
  forceTokenRefresh = false
): Promise<
  { ok: true; uid: string; email: string | null; isAnonymous: boolean } | { ok: false; error: any }
> {
  if (authInFlightPromise && !forceTokenRefresh) {
    return authInFlightPromise;
  }

  const runAuth = (async () => {
    const auth = await ensureAuthInstanceReady();
    if (!isFirebaseReady()) {
      return { ok: false as const, error: new Error('Cloud service unavailable') };
    }
    if (!auth) {
      return {
        ok: false as const,
        error: new Error(
          'Authentication service could not load. Refresh the app once while online.'
        ),
      };
    }

    try {
      if (authTransitionPromise) {
        await authTransitionPromise;
      }
      await waitForAuthHydration(auth);
      await checkGoogleRedirectOwner();
      if (authTransitionPromise) {
        await authTransitionPromise;
      }

      if (auth.currentUser) {
        try {
          let shouldForceRefresh = forceTokenRefresh;
          if (
            !shouldForceRefresh &&
            typeof auth.currentUser.getIdTokenResult === 'function'
          ) {
            try {
              const tokenRes = await withOperationTimeout<any>(
                auth.currentUser.getIdTokenResult(false),
                3500
              );
              const expMs = tokenRes?.expirationTime
                ? Date.parse(tokenRes.expirationTime)
                : 0;
              if (!expMs || expMs - Date.now() < 3 * 60 * 1000) {
                shouldForceRefresh = true;
              }
            } catch {
              // fallback to direct getIdToken
            }
          }
          await withOperationTimeout(
            auth.currentUser.getIdToken(shouldForceRefresh),
            8000,
            'Connection is slow — retrying cloud session.'
          );
          if (shouldForceRefresh) {
            await new Promise<void>((resolve) => window.setTimeout(resolve, 260));
          }
          return {
            ok: true as const,
            uid: auth.currentUser.uid,
            email: auth.currentUser.email || null,
            isAnonymous: Boolean(auth.currentUser.isAnonymous),
          };
        } catch (tokenErr: any) {
          const tCode = String(tokenErr?.code || '').toLowerCase();
          const recoverableTokenErr =
            tCode === 'auth/user-token-expired' ||
            tCode === 'auth/user-disabled' ||
            tCode === 'auth/user-not-found' ||
            tCode === 'auth/invalid-user-token' ||
            tCode === 'auth/token-expired' ||
            isIndexedDbAbortError(tokenErr) ||
            forceTokenRefresh;
          if (!recoverableTokenErr) {
            throw tokenErr;
          }
          await trackedSignOut(auth);
        }
      }

      const signInAnonAndWaitToken = async () => {
        const cred = await withOperationTimeout<any>(
          auth.signInAnonymously(),
          8000,
          'Cloud authentication timed out.'
        );
        lastFreshSignInAt = Date.now();
        if (cred?.user && typeof cred.user.getIdToken === 'function') {
          await withOperationTimeout(
            cred.user.getIdToken(true),
            7000
          ).catch(() => {});
        }
        // Yield briefly so Firestore's internal credential listener attaches the fresh JWT before first query
        await new Promise<void>((resolve) => window.setTimeout(resolve, 280));
        return cred;
      };

      const shouldFallbackAuthStorage = (e: any) =>
        isIndexedDbAbortError(e) ||
        isFirestoreInternalAssertionError(e) ||
        e?.code === 'timeout';

      try {
        const cred = await signInAnonAndWaitToken();
        return {
          ok: true as const,
          uid: cred.user.uid,
          email: cred.user.email || null,
          isAnonymous: Boolean(cred.user.isAnonymous),
        };
      } catch (anonErr: any) {
        if (shouldFallbackAuthStorage(anonErr)) {
          await fallbackAuthPersistenceIfAborted(auth, 'session');
          try {
            const cred = await signInAnonAndWaitToken();
            return {
              ok: true as const,
              uid: cred.user.uid,
              email: cred.user.email || null,
              isAnonymous: Boolean(cred.user.isAnonymous),
            };
          } catch (sessionErr: any) {
            if (shouldFallbackAuthStorage(sessionErr)) {
              await fallbackAuthPersistenceIfAborted(auth, 'none');
              const cred = await signInAnonAndWaitToken();
              return {
                ok: true as const,
                uid: cred.user.uid,
                email: cred.user.email || null,
                isAnonymous: Boolean(cred.user.isAnonymous),
              };
            }
            throw sessionErr;
          }
        }
        throw anonErr;
      }
    } catch (err: any) {
      return { ok: false as const, error: err };
    }
  })();

  if (!forceTokenRefresh) {
    authInFlightPromise = runAuth.finally(() => {
      if (authInFlightPromise === runAuth) {
        authInFlightPromise = null;
      }
    });
    return authInFlightPromise;
  }

  return runAuth;
}

async function recoverFirebaseAuthSession(hardReset = false): Promise<boolean> {
  if (authRecoveryPromise) {
    return authRecoveryPromise;
  }
  const run = (async () => {
    if (authInFlightPromise) {
      await authInFlightPromise.catch(() => {});
    }
    if (!hardReset || Date.now() - lastFreshSignInAt < 5000) {
      const refreshed = await ensureFirebaseAuth(true);
      if (refreshed.ok) {
        return true;
      }
    }
    const auth = await ensureAuthInstanceReady();
    if (!auth) return false;
    await trackedSignOut(auth);
    const fresh = await ensureFirebaseAuth(true);
    return fresh.ok;
  })().finally(() => {
    if (authRecoveryPromise === run) {
      authRecoveryPromise = null;
    }
  });
  authRecoveryPromise = run;
  return run;
}

async function getDocWithAuthRecovery(docRef: any): Promise<any> {
  const docPath = String(docRef?.path || '');
  try {
    return await withOperationTimeout(docRef.get(), 4500);
  } catch (err: any) {
    if (isFirestoreInternalAssertionError(err)) {
      void recycleFirestoreInstance();
      if (docPath) {
        return await firestoreGetDocRest(docPath);
      }
    }

    if (err?.code === 'permission-denied') {
      const softOk = await recoverFirebaseAuthSession(false);
      if (softOk && docPath) {
        try {
          return await firestoreGetDocRest(docPath);
        } catch (restErr: any) {
          if (restErr?.code !== 'permission-denied') throw restErr;
        }
      }
      const hardOk = await recoverFirebaseAuthSession(true);
      if (!hardOk) throw err;
      if (docPath) {
        return await firestoreGetDocRest(docPath);
      }
      return await withFirestoreRetry(() => docRef.get({ source: 'server' }));
    }

    if (isTransientFirestoreError(err) && docPath) {
      return await firestoreGetDocRest(docPath);
    }
    throw err;
  }
}

async function setDocSmart(
  docPath: string,
  data: Record<string, any>,
  sdkWrite: () => Promise<any>,
  opts?: { updateMaskFields?: string[]; mustExist?: boolean }
): Promise<void> {
  try {
    await withOperationTimeout(sdkWrite(), 5500);
  } catch (err: any) {
    if (isFirestoreInternalAssertionError(err)) {
      void recycleFirestoreInstance();
      await firestoreWriteDocRest(docPath, data, opts);
      return;
    }
    if (isTransientFirestoreError(err)) {
      await firestoreWriteDocRest(docPath, data, opts);
      return;
    }
    throw err;
  }
}

export function getCurrentAuthUserInfo(): {
  uid: string | null;
  email: string | null;
  isAnonymous: boolean;
} {
  const user = authInstance?.currentUser;
  if (!user) {
    return { uid: null, email: null, isAnonymous: true };
  }
  return {
    uid: user.uid || null,
    email: user.email || null,
    isAnonymous: Boolean(user.isAnonymous),
  };
}

const PENDING_GOOGLE_REDIRECT_KEY = 'AE_PENDING_GOOGLE_REDIRECT_V1';

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function markPendingGoogleRedirect(): void {
  try {
    sessionStorage.setItem(PENDING_GOOGLE_REDIRECT_KEY, String(Date.now()));
  } catch {
    // ignore storage restriction
  }
}

function consumePendingGoogleRedirect(): boolean {
  try {
    const raw = sessionStorage.getItem(PENDING_GOOGLE_REDIRECT_KEY);
    sessionStorage.removeItem(PENDING_GOOGLE_REDIRECT_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts < 5 * 60 * 1000;
  } catch {
    return false;
  }
}

export async function signInOwnerWithGoogle(
  preferRedirect = false
): Promise<
  | { ok: true; email: string; uid: string }
  | { ok: false; redirectStarted?: boolean; error: string }
> {
  // Prefer synchronous authInstance when already initialized so browser preserves popup user-gesture
  const syncAuth =
    authInstance && typeof authInstance.signInWithPopup === 'function'
      ? authInstance
      : null;

  const startRedirect = async (
    auth: any
  ): Promise<{ ok: false; redirectStarted?: boolean; error: string }> => {
    if (isEmbeddedIframe()) {
      return {
        ok: false,
        error:
          'Redirect Sign-In cannot open inside an embedded preview frame (Google blocks it with 403). Please click "Verify Owner with Google" and allow popups, or open the app in a full browser tab.',
      };
    }
    try {
      const provider = new window.firebase.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      markPendingGoogleRedirect();
      try {
        await withOperationTimeout(
          auth.signInWithRedirect(provider),
          10000,
          'Google Sign-In redirect timed out.'
        );
      } catch (redirAbortErr: any) {
        if (isIndexedDbAbortError(redirAbortErr)) {
          await fallbackAuthPersistenceIfAborted(auth);
          await auth.signInWithRedirect(provider);
        } else {
          throw redirAbortErr;
        }
      }
      return {
        ok: false,
        redirectStarted: true,
        error: 'Redirecting to Google Sign-In...',
      };
    } catch (redirErr: any) {
      consumePendingGoogleRedirect();
      return {
        ok: false,
        error: redirErr?.message || 'Google Sign-In failed.',
      };
    }
  };

  if (preferRedirect) {
    if (isEmbeddedIframe()) {
      return {
        ok: false,
        error:
          'Redirect Sign-In is disabled inside preview frames (Google blocks iframe redirects with 403). Use "Verify Owner with Google" with popups allowed, or open the deployed URL in a new tab.',
      };
    }
    const auth = syncAuth || (await ensureAuthInstanceReady());
    if (!auth || !window.firebase?.auth?.GoogleAuthProvider) {
      return { ok: false, error: 'Authentication service is not ready yet. Please refresh once.' };
    }
    return startRedirect(auth);
  }

  const auth = syncAuth || (await ensureAuthInstanceReady());
  if (!auth || !window.firebase?.auth?.GoogleAuthProvider) {
    return { ok: false, error: 'Authentication service is not ready yet. Please refresh once.' };
  }

  try {
    const provider = new window.firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    let res: any;
    try {
      res = await withOperationTimeout(
        auth.signInWithPopup(provider),
        30000,
        'Google Sign-In popup did not finish in time. Allow popups for this site and try again.'
      );
    } catch (popupErr: any) {
      if (isIndexedDbAbortError(popupErr)) {
        await fallbackAuthPersistenceIfAborted(auth);
        res = await withOperationTimeout(
          auth.signInWithPopup(provider),
          30000,
          'Google Sign-In popup did not finish in time. Allow popups for this site and try again.'
        );
      } else {
        throw popupErr;
      }
    }
    const email = res?.user?.email;
    const uid = res?.user?.uid;
    if (!email || !uid) {
      return { ok: false, error: 'Google account did not provide an email.' };
    }
    return { ok: true, email, uid };
  } catch (err: any) {
    const code = err?.code || '';
    if (code === 'auth/popup-blocked') {
      if (isEmbeddedIframe()) {
        return {
          ok: false,
          error:
            'Google sign-in popup was blocked by your browser. Allow popups in the address bar and click "Verify Owner with Google" again.',
        };
      }
      return {
        ok: false,
        error:
          'Google sign-in popup was blocked. Allow popups or tap "Use Redirect Sign-In" below.',
      };
    }
    if (code === 'auth/operation-not-supported-in-this-environment') {
      return startRedirect(auth);
    }
    if (code === 'auth/popup-closed-by-user') {
      return { ok: false, error: 'Google sign-in popup was closed.' };
    }
    if (code === 'auth/unauthorized-domain') {
      const host =
        typeof window !== 'undefined' && window.location?.hostname
          ? window.location.hostname
          : 'this domain';
      return {
        ok: false,
        error: `Domain "${host}" is not authorized for sign-in in Cloud Authentication settings.`,
      };
    }
    if (code === 'auth/operation-not-allowed') {
      return {
        ok: false,
        error:
          'Google Sign-In is disabled in Cloud Authentication settings.',
      };
    }
    return { ok: false, error: err?.message || 'Google authentication failed.' };
  }
}

export async function checkGoogleRedirectOwner(): Promise<{
  email: string | null;
  uid: string | null;
}> {
  const auth = await ensureAuthInstanceReady();
  if (!auth || typeof auth.getRedirectResult !== 'function') {
    return { email: null, uid: null };
  }

  if (!redirectResultPromise) {
    redirectResultPromise = (async () => {
      const hadPendingRedirect = consumePendingGoogleRedirect();
      await waitForAuthHydration(auth);
      if (hadPendingRedirect) {
        try {
          const res = await withOperationTimeout<any>(
            auth.getRedirectResult(),
            4500,
            'Google redirect check timed out.'
          );
          if (res?.user?.email && !res.user.isAnonymous) {
            return { email: res.user.email, uid: res.user.uid };
          }
        } catch (err) {
          if (isIndexedDbAbortError(err)) {
            await fallbackAuthPersistenceIfAborted(auth);
          }
        }
      }

      const cur = auth.currentUser;
      if (cur && cur.email && !cur.isAnonymous) {
        if (hadPendingRedirect) {
          return { email: cur.email, uid: cur.uid };
        }
        // Clear stale Google recovery session on normal reload so Authorized Site Login always shows first
        await trackedSignOut(auth);
      }
      return { email: null, uid: null };
    })();
  }

  return redirectResultPromise;
}

export async function signOutOwnerGoogleIfActive(): Promise<void> {
  try {
    sessionStorage.removeItem(PENDING_GOOGLE_REDIRECT_KEY);
  } catch {
    // ignore
  }
  if (!authInstance) return;
  try {
    const cur = authInstance.currentUser;
    if (cur && !cur.isAnonymous) {
      await trackedSignOut(authInstance);
    }
  } catch {
    // ignore
  }
}

export async function getCompanySecurityMeta(): Promise<
  | { ok: true; configured: boolean; meta: CompanySecurityMeta | null }
  | { ok: false; error: any }
> {
  const auth = await ensureFirebaseAuth();
  if (!auth.ok) return { ok: false, error: auth.error };

  try {
    const snap = await getDocWithAuthRecovery(
      dbInstance.collection('companyConfig').doc('security_meta')
    );

    if (!snap.exists) {
      return { ok: true, configured: false, meta: null };
    }
    const data = snap.data() as CompanySecurityMeta;
    return { ok: true, configured: Boolean(data?.initialized), meta: data };
  } catch (err) {
    return { ok: false, error: err };
  }
}

export async function setupCompanySecurity(params: {
  ownerEmail: string;
  masterCode: string;
  setupCode: string;
}): Promise<{ ok: true; masterKeyHash: string } | { ok: false; error: string }> {
  const cleanEmail = params.ownerEmail.trim().toLowerCase();
  const cleanMaster = normalizeAccessCode(params.masterCode);
  const cleanSetup = normalizeAccessCode(params.setupCode);

  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { ok: false, error: 'Please enter a valid Owner recovery email.' };
  }
  if (cleanMaster.length < 6) {
    return {
      ok: false,
      error: 'Owner/Head Master Passcode must be at least 6 characters.',
    };
  }
  if (cleanSetup.length < 4) {
    return {
      ok: false,
      error: 'Company Setup Code must be at least 4 characters.',
    };
  }
  if (cleanMaster === cleanSetup) {
    return {
      ok: false,
      error:
        'Master Passcode and Company Setup Code must be different for security.',
    };
  }

  const auth = await ensureFirebaseAuth();
  if (!auth.ok) {
    return {
      ok: false,
      error: formatAuthErrorMessage(auth.error),
    };
  }

  try {
    const [masterHash, setupHash] = await Promise.all([
      hashMasterCode(cleanMaster),
      hashSetupCode(cleanSetup),
    ]);
    const now = new Date().toISOString();

    await setDocSmart(
      'companyVault/hashes',
      { masterKeyHash: masterHash, setupKeyHash: setupHash, updatedAt: now },
      () =>
        dbInstance
          .collection('companyVault')
          .doc('hashes')
          .set({ masterKeyHash: masterHash, setupKeyHash: setupHash, updatedAt: now })
    );

    await Promise.all([
      setDocSmart(
        `companyAuth/${masterHash}`,
        { role: 'master', active: true, updatedAt: now },
        () =>
          dbInstance
            .collection('companyAuth')
            .doc(masterHash)
            .set({ role: 'master', active: true, updatedAt: now })
      ),
      setDocSmart(
        `companyAuth/${setupHash}`,
        { role: 'setup', active: true, updatedAt: now },
        () =>
          dbInstance
            .collection('companyAuth')
            .doc(setupHash)
            .set({ role: 'setup', active: true, updatedAt: now })
      ),
    ]);

    await setDocSmart(
      'companyConfig/security_meta',
      {
        initialized: true,
        ownerEmail: cleanEmail,
        updatedAt: now,
      },
      () =>
        dbInstance.collection('companyConfig').doc('security_meta').set({
          initialized: true,
          ownerEmail: cleanEmail,
          updatedAt: now,
        })
    );

    return { ok: true, masterKeyHash: masterHash };
  } catch (err: any) {
    return {
      ok: false,
      error: formatAuthErrorMessage(err, 'Failed to save security configuration.'),
    };
  }
}

export async function resetCompanyCodesViaOwner(params: {
  newMasterCode: string;
  newSetupCode?: string;
  newOwnerEmail?: string;
}): Promise<
  | { ok: true; ownerEmail: string; masterKeyHash: string }
  | { ok: false; error: string }
> {
  const cleanMaster = normalizeAccessCode(params.newMasterCode);
  const cleanSetup = normalizeAccessCode(params.newSetupCode);
  const cleanOwnerEmail = (params.newOwnerEmail || '').trim().toLowerCase();

  if (cleanMaster.length < 6) {
    return {
      ok: false,
      error: 'New Master Passcode must be at least 6 characters.',
    };
  }
  if (cleanSetup && cleanSetup.length < 4) {
    return {
      ok: false,
      error:
        'New Company Setup Code must be at least 4 characters (or leave blank to keep current code).',
    };
  }
  if (cleanSetup && cleanMaster === cleanSetup) {
    return {
      ok: false,
      error: 'Master Passcode and Company Setup Code must be different.',
    };
  }
  if (cleanOwnerEmail && !cleanOwnerEmail.includes('@')) {
    return {
      ok: false,
      error: 'Please enter a valid Owner Recovery Email address.',
    };
  }

  const cur = authInstance?.currentUser;
  if (!cur || !cur.email || cur.isAnonymous) {
    return { ok: false, error: 'Please sign in with the Owner Google account first.' };
  }

  try {
    const vaultRef = dbInstance.collection('companyVault').doc('hashes');
    const oldVaultSnap = await getDocWithAuthRecovery(vaultRef);
    const oldMasterHash = oldVaultSnap.exists
      ? (oldVaultSnap.data()?.masterKeyHash as string | undefined)
      : undefined;
    const oldSetupHash = oldVaultSnap.exists
      ? (oldVaultSnap.data()?.setupKeyHash as string | undefined)
      : undefined;

    const newMasterHash = await hashMasterCode(cleanMaster);
    const nextSetupHash = cleanSetup ? await hashSetupCode(cleanSetup) : oldSetupHash;
    const now = new Date().toISOString();

    const authWrites: Promise<void>[] = [
      setDocSmart(
        `companyAuth/${newMasterHash}`,
        { role: 'master', active: true, updatedAt: now },
        () =>
          dbInstance
            .collection('companyAuth')
            .doc(newMasterHash)
            .set({ role: 'master', active: true, updatedAt: now })
      ),
    ];

    if (cleanSetup && nextSetupHash) {
      authWrites.push(
        setDocSmart(
          `companyAuth/${nextSetupHash}`,
          { role: 'setup', active: true, updatedAt: now },
          () =>
            dbInstance
              .collection('companyAuth')
              .doc(nextSetupHash)
              .set({ role: 'setup', active: true, updatedAt: now })
        )
      );
    }

    await Promise.all(authWrites);

    const nextVaultPayload = {
      masterKeyHash: newMasterHash,
      ...(nextSetupHash ? { setupKeyHash: nextSetupHash } : {}),
      updatedAt: now,
    };
    await setDocSmart('companyVault/hashes', nextVaultPayload, () =>
      vaultRef.set(nextVaultPayload)
    );

    const cleanupOps: Promise<void>[] = [];
    if (oldMasterHash && oldMasterHash !== newMasterHash) {
      cleanupOps.push(
        dbInstance.collection('companyAuth').doc(oldMasterHash).delete().catch(() => {})
      );
    }
    if (cleanSetup && oldSetupHash && oldSetupHash !== nextSetupHash) {
      cleanupOps.push(
        dbInstance.collection('companyAuth').doc(oldSetupHash).delete().catch(() => {})
      );
    }
    await Promise.all(cleanupOps);

    // Transfer Owner Recovery Email LAST while current Google auth still matches old ownerEmail
    const currentEmail = cur.email.trim().toLowerCase();
    const targetOwnerEmail = cleanOwnerEmail || currentEmail;
    if (cleanOwnerEmail && cleanOwnerEmail !== currentEmail) {
      await setDocSmart(
        'companyConfig/security_meta',
        {
          initialized: true,
          ownerEmail: cleanOwnerEmail,
          updatedAt: now,
        },
        () =>
          dbInstance.collection('companyConfig').doc('security_meta').set({
            initialized: true,
            ownerEmail: cleanOwnerEmail,
            updatedAt: now,
          })
      );
    }

    return { ok: true, ownerEmail: targetOwnerEmail, masterKeyHash: newMasterHash };
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      return {
        ok: false,
        error:
          'This Google account does not match the registered Owner recovery email.',
      };
    }
    return {
      ok: false,
      error: formatAuthErrorMessage(err, 'Failed to reset codes.'),
    };
  }
}

export async function verifySetupOrMasterProof(
  code: string
): Promise<{
  valid: boolean;
  proofHash: string;
  role: 'master' | 'setup' | null;
  error?: string;
}> {
  const clean = normalizeAccessCode(code);
  if (!clean) return { valid: false, proofHash: '', role: null };

  await waitForFirestorePersistence();
  const [masterHash, setupHash] = await Promise.all([
    hashMasterCode(clean),
    hashSetupCode(clean),
  ]);

  const [masterRes, setupRes] = await Promise.allSettled([
    getDocWithAuthRecovery(dbInstance.collection('companyAuth').doc(masterHash)),
    getDocWithAuthRecovery(dbInstance.collection('companyAuth').doc(setupHash)),
  ]);

  if (
    masterRes.status === 'fulfilled' &&
    masterRes.value.exists &&
    masterRes.value.data()?.active === true &&
    masterRes.value.data()?.role === 'master'
  ) {
    return { valid: true, proofHash: masterHash, role: 'master' };
  }

  if (
    setupRes.status === 'fulfilled' &&
    setupRes.value.exists &&
    setupRes.value.data()?.active === true &&
    setupRes.value.data()?.role === 'setup'
  ) {
    return { valid: true, proofHash: setupHash, role: 'setup' };
  }

  if (masterRes.status === 'rejected' && setupRes.status === 'rejected') {
    return {
      valid: false,
      proofHash: '',
      role: null,
      error: formatAuthErrorMessage(
        masterRes.reason || setupRes.reason,
        'Unable to reach cloud security service.'
      ),
    };
  }

  return { valid: false, proofHash: '', role: null };
}

export type SiteLookupState =
  | { status: 'locked' }
  | { status: 'legacy'; site: SiteRecord }
  | { status: 'new' };

export async function checkSiteStatus(
  siteId: string
): Promise<{ ok: true; state: SiteLookupState } | { ok: false; error: string }> {
  const auth = await ensureFirebaseAuth();
  if (!auth.ok) {
    return { ok: false, error: formatAuthErrorMessage(auth.error) };
  }

  try {
    const regSnap = await getDocWithAuthRecovery(
      dbInstance.collection('siteRegistry').doc(siteId)
    );
    if (regSnap.exists) {
      return { ok: true, state: { status: 'locked' } };
    }

    const siteDocPath = `sites/${siteId}`;
    try {
      let legacySnap: any;
      try {
        legacySnap = await withOperationTimeout(
          dbInstance.collection('sites').doc(siteId).get(),
          4500
        );
      } catch (sdkErr: any) {
        if (isFirestoreInternalAssertionError(sdkErr)) {
          void recycleFirestoreInstance();
          legacySnap = await firestoreGetDocRest(siteDocPath);
        } else if (isTransientFirestoreError(sdkErr)) {
          legacySnap = await firestoreGetDocRest(siteDocPath);
        } else {
          throw sdkErr;
        }
      }

      if (legacySnap.exists) {
        const data = legacySnap.data() as Omit<SiteRecord, 'id'>;
        if (data.accessLocked) {
          return { ok: true, state: { status: 'locked' } };
        }
        return {
          ok: true,
          state: { status: 'legacy', site: { id: legacySnap.id, ...data } },
        };
      }
      return { ok: true, state: { status: 'new' } };
    } catch (siteErr: any) {
      if (siteErr?.code === 'permission-denied') {
        return { ok: true, state: { status: 'locked' } };
      }
      return {
        ok: false,
        error: formatAuthErrorMessage(siteErr, 'Unable to verify site status.'),
      };
    }
  } catch (err: any) {
    return {
      ok: false,
      error: formatAuthErrorMessage(
        err,
        'Unable to reach cloud security service.'
      ),
    };
  }
}

export type SessionSyncResult = 'ok' | 'invalid' | 'transient';

export async function syncSiteSessionProof(
  siteId: string,
  keyHash: string,
  role: AuthRole
): Promise<SessionSyncResult> {
  const auth = await ensureFirebaseAuth();
  if (!auth.ok) {
    const errCode = String(auth.error?.code || '').toLowerCase();
    return errCode === 'permission-denied' ? 'invalid' : 'transient';
  }

  const writeSession = async (uid: string) => {
    const payload = {
      keyHash,
      role,
      updatedAt: new Date().toISOString(),
    };
    await setDocSmart(`sites/${siteId}/sessions/${uid}`, payload, () =>
      dbInstance
        .collection('sites')
        .doc(siteId)
        .collection('sessions')
        .doc(uid)
        .set(payload)
    );
  };

  try {
    await writeSession(auth.uid);
    return 'ok';
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      const recovered = await recoverFirebaseAuthSession(false);
      if (recovered && authInstance?.currentUser?.uid) {
        try {
          await firestoreWriteDocRest(
            `sites/${siteId}/sessions/${authInstance.currentUser.uid}`,
            {
              keyHash,
              role,
              updatedAt: new Date().toISOString(),
            }
          );
          return 'ok';
        } catch (retryErr: any) {
          return retryErr?.code === 'permission-denied' ? 'invalid' : 'transient';
        }
      }
      return 'invalid';
    }
    return 'transient';
  }
}

export async function clearSiteSessionProof(siteId: string): Promise<void> {
  if (!isFirebaseReady() || !authInstance?.currentUser?.uid) return;
  try {
    await dbInstance
      .collection('sites')
      .doc(siteId)
      .collection('sessions')
      .doc(authInstance.currentUser.uid)
      .delete();
  } catch {
    // ignore
  }
}

export async function authenticateLockedSite(params: {
  siteId: string;
  accessCode: string;
}): Promise<
  | {
      ok: true;
      role: AuthRole;
      keyHash: string;
      siteKeyHash?: string;
      site: SiteRecord;
    }
  | { ok: false; error: string }
> {
  const cleanCode = normalizeAccessCode(params.accessCode);
  if (!cleanCode) {
    return { ok: false, error: 'Please enter the Site or Master Access Code.' };
  }

  const auth = await ensureFirebaseAuth();
  if (!auth.ok) {
    return { ok: false, error: formatAuthErrorMessage(auth.error) };
  }

  try {
    await waitForFirestorePersistence();
    const [masterHash, siteHash] = await Promise.all([
      hashMasterCode(cleanCode),
      hashSiteCode(params.siteId, cleanCode),
    ]);

    let verifiedRole: AuthRole | null = null;
    let provenHash = '';

    // 1. Check Master Passcode & Site Access Code in parallel with automatic auth recovery
    const [masterRes, keyRes] = await Promise.allSettled([
      getDocWithAuthRecovery(dbInstance.collection('companyAuth').doc(masterHash)),
      getDocWithAuthRecovery(
        dbInstance
          .collection('sites')
          .doc(params.siteId)
          .collection('accessKeys')
          .doc(siteHash)
      ),
    ]);

    if (
      masterRes.status === 'fulfilled' &&
      masterRes.value.exists &&
      masterRes.value.data()?.active === true &&
      masterRes.value.data()?.role === 'master'
    ) {
      verifiedRole = 'master';
      provenHash = masterHash;
    } else if (
      keyRes.status === 'fulfilled' &&
      keyRes.value.exists &&
      keyRes.value.data()?.active === true
    ) {
      verifiedRole = 'supervisor';
      provenHash = siteHash;
    }

    if (!verifiedRole || !provenHash) {
      if (masterRes.status === 'rejected' && keyRes.status === 'rejected') {
        return {
          ok: false,
          error: formatAuthErrorMessage(
            masterRes.reason || keyRes.reason,
            'Unable to reach cloud server. Please check your internet connection and retry.'
          ),
        };
      }
      return {
        ok: false,
        error: 'Access Denied! Invalid Site or Master Access Code.',
      };
    }

    // 3. Record server-verified session doc before reading protected site record
    const sessionStatus = await syncSiteSessionProof(
      params.siteId,
      provenHash,
      verifiedRole
    );
    if (sessionStatus !== 'ok') {
      return {
        ok: false,
        error:
          sessionStatus === 'invalid'
            ? 'Access Denied! Unable to verify secure site session.'
            : 'Unable to reach cloud server right now. Please check your internet connection and try again.',
      };
    }

    const siteSnap = await getDocWithAuthRecovery(
      dbInstance.collection('sites').doc(params.siteId)
    );
    if (!siteSnap.exists) {
      await clearSiteSessionProof(params.siteId);
      return { ok: false, error: 'Site record was not found.' };
    }

    const siteData = siteSnap.data() as Omit<SiteRecord, 'id'>;
    const site: SiteRecord = { id: siteSnap.id, ...siteData };

    let activeSiteKeyHash: string | undefined =
      verifiedRole === 'supervisor' ? siteHash : undefined;
    if (verifiedRole === 'master') {
      try {
        const siteMetaSnap = await getDocWithAuthRecovery(
          dbInstance
            .collection('sites')
            .doc(params.siteId)
            .collection('security')
            .doc('meta')
        );
        const fetchedHash = siteMetaSnap.exists
          ? (siteMetaSnap.data()?.activeKeyHash as string | undefined)
          : undefined;
        if (fetchedHash) {
          activeSiteKeyHash = fetchedHash;
        }
      } catch {
        // Optional best-effort sync of siteKeyHash for offline supervisor convenience
      }
    }

    return {
      ok: true,
      role: verifiedRole,
      keyHash: provenHash,
      siteKeyHash: activeSiteKeyHash,
      site,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: formatAuthErrorMessage(err, 'Authentication failed.'),
    };
  }
}

export async function registerNewSiteWithCode(params: {
  siteId: string;
  siteName: string;
  supervisorName?: string;
  setupCode: string;
  siteAccessCode: string;
}): Promise<
  | {
      ok: true;
      role: AuthRole;
      keyHash: string;
      siteKeyHash: string;
      site: SiteRecord;
    }
  | { ok: false; error: string }
> {
  const cleanSiteCode = normalizeAccessCode(params.siteAccessCode);
  if (cleanSiteCode.length < 4) {
    return {
      ok: false,
      error: 'New Site Access Code must be at least 4 characters.',
    };
  }

  const auth = await ensureFirebaseAuth();
  if (!auth.ok) {
    return { ok: false, error: formatAuthErrorMessage(auth.error) };
  }

  try {
    const proof = await verifySetupOrMasterProof(params.setupCode);
    if (!proof.valid || !proof.proofHash) {
      return {
        ok: false,
        error:
          proof.error ||
          'Invalid Company Setup Code! Only authorized Supervisors or Owner can register a new site.',
      };
    }

    const siteKeyHash = await hashSiteCode(params.siteId, cleanSiteCode);
    const now = new Date().toISOString();
    const newSite: SiteRecord = {
      id: params.siteId,
      name: params.siteName.trim(),
      supervisor: (params.supervisorName || '').trim(),
      accessLocked: true,
      createdAt: now,
      updatedAt: now,
    };

    // 1. Create protected site record with proof hash
    await setDocSmart(
      `sites/${params.siteId}`,
      { ...newSite, setupProofHash: proof.proofHash },
      () =>
        dbInstance
          .collection('sites')
          .doc(params.siteId)
          .set({ ...newSite, setupProofHash: proof.proofHash })
    );

    // 2. Create hashed site key doc
    await setDocSmart(
      `sites/${params.siteId}/accessKeys/${siteKeyHash}`,
      {
        active: true,
        role: 'supervisor',
        setupProofHash: proof.proofHash,
        createdAt: now,
      },
      () =>
        dbInstance
          .collection('sites')
          .doc(params.siteId)
          .collection('accessKeys')
          .doc(siteKeyHash)
          .set({
            active: true,
            role: 'supervisor',
            setupProofHash: proof.proofHash,
            createdAt: now,
          })
    );

    // 3. Create minimal siteRegistry existence marker (no sensitive fields)
    await setDocSmart(
      `siteRegistry/${params.siteId}`,
      {
        id: params.siteId,
        accessLocked: true,
      },
      () =>
        dbInstance.collection('siteRegistry').doc(params.siteId).set({
          id: params.siteId,
          accessLocked: true,
        })
    );

    const role: AuthRole = proof.role === 'master' ? 'master' : 'supervisor';
    const sessionKeyHash =
      role === 'master' ? proof.proofHash : siteKeyHash;

    await syncSiteSessionProof(params.siteId, sessionKeyHash, role);

    // 4. Store active site key pointer inside protected security/meta doc for clean rotation
    await setDocSmart(
      `sites/${params.siteId}/security/meta`,
      {
        activeKeyHash: siteKeyHash,
        updatedAt: now,
      },
      () =>
        dbInstance
          .collection('sites')
          .doc(params.siteId)
          .collection('security')
          .doc('meta')
          .set({
            activeKeyHash: siteKeyHash,
            updatedAt: now,
          })
    );

    return {
      ok: true,
      role,
      keyHash: sessionKeyHash,
      siteKeyHash,
      site: newSite,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: formatAuthErrorMessage(err, 'Failed to register new site.'),
    };
  }
}

export async function upgradeLegacySiteAccess(params: {
  site: SiteRecord;
  setupOrMasterCode: string;
  newSiteAccessCode: string;
}): Promise<
  | {
      ok: true;
      role: AuthRole;
      keyHash: string;
      siteKeyHash: string;
      site: SiteRecord;
    }
  | { ok: false; error: string }
> {
  const cleanSiteCode = normalizeAccessCode(params.newSiteAccessCode);
  if (cleanSiteCode.length < 4) {
    return {
      ok: false,
      error: 'New Site Access Code must be at least 4 characters.',
    };
  }

  const auth = await ensureFirebaseAuth();
  if (!auth.ok) {
    return { ok: false, error: formatAuthErrorMessage(auth.error) };
  }

  try {
    const proof = await verifySetupOrMasterProof(params.setupOrMasterCode);
    if (!proof.valid || !proof.proofHash) {
      return {
        ok: false,
        error:
          proof.error ||
          'Invalid Company Setup Code or Master Passcode! Required once to lock this existing site.',
      };
    }

    const siteKeyHash = await hashSiteCode(params.site.id, cleanSiteCode);
    const now = new Date().toISOString();

    await setDocSmart(
      `sites/${params.site.id}/accessKeys/${siteKeyHash}`,
      {
        active: true,
        role: 'supervisor',
        setupProofHash: proof.proofHash,
        createdAt: now,
      },
      () =>
        dbInstance
          .collection('sites')
          .doc(params.site.id)
          .collection('accessKeys')
          .doc(siteKeyHash)
          .set({
            active: true,
            role: 'supervisor',
            setupProofHash: proof.proofHash,
            createdAt: now,
          })
    );

    await setDocSmart(
      `sites/${params.site.id}`,
      {
        accessLocked: true,
        setupProofHash: proof.proofHash,
        updatedAt: now,
      },
      () =>
        dbInstance
          .collection('sites')
          .doc(params.site.id)
          .update({
            accessLocked: true,
            setupProofHash: proof.proofHash,
            updatedAt: now,
          }),
      {
        updateMaskFields: ['accessLocked', 'setupProofHash', 'updatedAt'],
        mustExist: true,
      }
    );

    await setDocSmart(
      `siteRegistry/${params.site.id}`,
      {
        id: params.site.id,
        accessLocked: true,
      },
      () =>
        dbInstance.collection('siteRegistry').doc(params.site.id).set({
          id: params.site.id,
          accessLocked: true,
        })
    );

    const role: AuthRole = proof.role === 'master' ? 'master' : 'supervisor';
    const sessionKeyHash = role === 'master' ? proof.proofHash : siteKeyHash;

    await syncSiteSessionProof(params.site.id, sessionKeyHash, role);

    await setDocSmart(
      `sites/${params.site.id}/security/meta`,
      {
        activeKeyHash: siteKeyHash,
        updatedAt: now,
      },
      () =>
        dbInstance
          .collection('sites')
          .doc(params.site.id)
          .collection('security')
          .doc('meta')
          .set({
            activeKeyHash: siteKeyHash,
            updatedAt: now,
          })
    );

    return {
      ok: true,
      role,
      keyHash: sessionKeyHash,
      siteKeyHash,
      site: { ...params.site, accessLocked: true },
    };
  } catch (err: any) {
    return {
      ok: false,
      error: formatAuthErrorMessage(err, 'Failed to upgrade site security.'),
    };
  }
}

export async function rotateSiteAccessCode(params: {
  siteId: string;
  newSiteCode: string;
}): Promise<{ ok: true; siteKeyHash: string } | { ok: false; error: string }> {
  const cleanCode = normalizeAccessCode(params.newSiteCode);
  if (cleanCode.length < 4) {
    return {
      ok: false,
      error: 'New Site Access Code must be at least 4 characters.',
    };
  }

  try {
    const metaRef = dbInstance
      .collection('sites')
      .doc(params.siteId)
      .collection('security')
      .doc('meta');
    const metaSnap = await getDocWithAuthRecovery(metaRef);
    const oldKeyHash = metaSnap.exists
      ? (metaSnap.data()?.activeKeyHash as string | undefined)
      : undefined;

    const newKeyHash = await hashSiteCode(params.siteId, cleanCode);
    const now = new Date().toISOString();

    await setDocSmart(
      `sites/${params.siteId}/accessKeys/${newKeyHash}`,
      {
        active: true,
        role: 'supervisor',
        createdAt: now,
      },
      () =>
        dbInstance
          .collection('sites')
          .doc(params.siteId)
          .collection('accessKeys')
          .doc(newKeyHash)
          .set({
            active: true,
            role: 'supervisor',
            createdAt: now,
          })
    );

    await setDocSmart(
      `sites/${params.siteId}/security/meta`,
      {
        activeKeyHash: newKeyHash,
        updatedAt: now,
      },
      () =>
        metaRef.set({
          activeKeyHash: newKeyHash,
          updatedAt: now,
        })
    );

    if (oldKeyHash && oldKeyHash !== newKeyHash) {
      await dbInstance
        .collection('sites')
        .doc(params.siteId)
        .collection('accessKeys')
        .doc(oldKeyHash)
        .delete()
        .catch(() => {});
    }

    return { ok: true, siteKeyHash: newKeyHash };
  } catch (err: any) {
    return {
      ok: false,
      error: formatAuthErrorMessage(err, 'Failed to update Site Access Code.'),
    };
  }
}

function formatAuthErrorMessage(
  err: any,
  fallback = 'Unable to connect to cloud server. Please check your internet connection and try again.'
): string {
  const code = String(err?.code || '').toLowerCase();
  if (code === 'auth/operation-not-allowed') {
    return 'Anonymous Authentication is disabled in Cloud Authentication settings.';
  }
  if (isFirestoreInternalAssertionError(err)) {
    return 'Connection reset automatically. Please try again.';
  }
  if (
    code === 'auth/network-request-failed' ||
    code === 'timeout' ||
    code === 'unavailable'
  ) {
    return 'Unable to reach cloud server right now. Please check your internet connection and try again.';
  }
  return err?.message || fallback;
}

export interface SiteListeners {
  unsubscribeAll: () => void;
}

export interface SnapshotMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
}

export function subscribeToSiteCollections(
  siteId: string,
  callbacks: {
    onLogs: (logs: DailyLogRecord[], meta: SnapshotMeta) => void;
    onLogsError: (err: any) => void;
    onMachinery: (items: MachineryRecord[], meta: SnapshotMeta) => void;
    onMilestones: (items: MilestoneRecord[], meta: SnapshotMeta) => void;
    onMaterials: (items: MaterialEntry[], meta: SnapshotMeta) => void;
    onExpenses?: (items: ExpenseRecord[], meta: SnapshotMeta) => void;
    onExpensesError?: (err: any) => void;
  }
): SiteListeners {
  if (!isFirebaseReady()) {
    return { unsubscribeAll: () => {} };
  }

  const unsubs: Array<() => void> = [];
  const snapMeta = (snapshot: any): SnapshotMeta => ({
    fromCache: Boolean(snapshot?.metadata?.fromCache),
    hasPendingWrites: Boolean(snapshot?.metadata?.hasPendingWrites),
  });

  try {
    const unsubLogs = dbInstance
      .collection('sites')
      .doc(siteId)
      .collection('logs')
      .onSnapshot(
        { includeMetadataChanges: true },
        (snapshot: any) => {
          const logs: DailyLogRecord[] = [];
          snapshot.forEach((doc: any) => {
            logs.push({ id: doc.id, ...doc.data() });
          });
          callbacks.onLogs(logs, snapMeta(snapshot));
        },
        (err: any) => callbacks.onLogsError(err)
      );
    unsubs.push(unsubLogs);
  } catch (err) {
    callbacks.onLogsError(err);
  }

  try {
    const unsubMach = dbInstance
      .collection('sites')
      .doc(siteId)
      .collection('machinery')
      .onSnapshot(
        { includeMetadataChanges: true },
        (snapshot: any) => {
          const list: MachineryRecord[] = [];
          snapshot.forEach((doc: any) => {
            list.push({ id: doc.id, ...doc.data() });
          });
          callbacks.onMachinery(list, snapMeta(snapshot));
        },
        (err: any) => console.error('Machinery listener error:', err)
      );
    unsubs.push(unsubMach);
  } catch (err) {
    console.error('Machinery listener init error:', err);
  }

  try {
    const unsubMile = dbInstance
      .collection('sites')
      .doc(siteId)
      .collection('milestones')
      .onSnapshot(
        { includeMetadataChanges: true },
        (snapshot: any) => {
          const list: MilestoneRecord[] = [];
          snapshot.forEach((doc: any) => {
            list.push({ id: doc.id, ...doc.data() });
          });
          callbacks.onMilestones(list, snapMeta(snapshot));
        },
        (err: any) => console.error('Milestones listener error:', err)
      );
    unsubs.push(unsubMile);
  } catch (err) {
    console.error('Milestones listener init error:', err);
  }

  try {
    const unsubMat = dbInstance
      .collection('sites')
      .doc(siteId)
      .collection('materials')
      .onSnapshot(
        { includeMetadataChanges: true },
        (snapshot: any) => {
          const list: MaterialEntry[] = [];
          snapshot.forEach((doc: any) => {
            list.push({ id: doc.id, ...doc.data() });
          });
          list.sort((a, b) => {
            const dateDiff = String(b.date || '').localeCompare(
              String(a.date || '')
            );
            if (dateDiff !== 0) return dateDiff;
            return String(a.materialName || '').localeCompare(
              String(b.materialName || '')
            );
          });
          callbacks.onMaterials(list, snapMeta(snapshot));
        },
        (err: any) => console.error('Materials listener error:', err)
      );
    unsubs.push(unsubMat);
  } catch (err) {
    console.error('Materials listener init error:', err);
  }

  if (callbacks.onExpenses) {
    try {
      const unsubExp = dbInstance
        .collection('sites')
        .doc(siteId)
        .collection('expenses')
        .onSnapshot(
          { includeMetadataChanges: true },
          (snapshot: any) => {
            const list: ExpenseRecord[] = [];
            snapshot.forEach((doc: any) => {
              list.push({ id: doc.id, ...doc.data() });
            });
            list.sort((a, b) => {
              const dateDiff = String(b.date || '').localeCompare(
                String(a.date || '')
              );
              if (dateDiff !== 0) return dateDiff;
              return String(b.updatedAt || '').localeCompare(
                String(a.updatedAt || '')
              );
            });
            callbacks.onExpenses?.(list, snapMeta(snapshot));
          },
          (err: any) => {
            if (callbacks.onExpensesError) {
              callbacks.onExpensesError(err);
            } else if (err?.code !== 'permission-denied') {
              console.warn('Expenses listener warning:', err);
            }
          }
        );
      unsubs.push(unsubExp);
    } catch (err) {
      callbacks.onExpensesError?.(err);
    }
  }

  return {
    unsubscribeAll: () => {
      unsubs.forEach((fn) => {
        try {
          fn();
        } catch {
          // ignore
        }
      });
    },
  };
}

function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    // Preserve Firestore FieldValue / Date / special SDK sentinel instances untouched
    return value;
  }
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value as Record<string, any>)) {
    if (v !== undefined) {
      out[k] = stripUndefinedDeep(v);
    }
  }
  return out as T;
}

export async function saveLogDoc(
  siteId: string,
  docId: string,
  payload: Omit<DailyLogRecord, 'id'>,
  isNewLog: boolean
): Promise<void> {
  if (!isFirebaseReady()) return;
  const cloudPayload = stripUndefinedDeep<Record<string, unknown>>({
    ...payload,
  });
  if (isNewLog && window.firebase?.firestore?.FieldValue) {
    cloudPayload.createdAt =
      window.firebase.firestore.FieldValue.serverTimestamp();
  }
  await dbInstance
    .collection('sites')
    .doc(siteId)
    .collection('logs')
    .doc(docId)
    .set(cloudPayload);
}

export async function deleteLogDoc(siteId: string, logId: string): Promise<void> {
  if (!isFirebaseReady()) return;
  await dbInstance
    .collection('sites')
    .doc(siteId)
    .collection('logs')
    .doc(logId)
    .delete();
}

export async function saveMachineryDocAndSyncLogs(
  siteId: string,
  docId: string,
  payload: Omit<MachineryRecord, 'id'>,
  oldDate: string | null
): Promise<void> {
  if (!isFirebaseReady()) return;

  const cleanPayload = stripUndefinedDeep({ ...payload });

  await dbInstance
    .collection('sites')
    .doc(siteId)
    .collection('machinery')
    .doc(docId)
    .set(cleanPayload, { merge: true });

  if (oldDate && oldDate !== payload.date) {
    const oldLogRef = dbInstance
      .collection('sites')
      .doc(siteId)
      .collection('logs')
      .doc('log_' + oldDate);
    const oldLogDoc = await oldLogRef.get();
    if (oldLogDoc.exists) {
      const oldData = oldLogDoc.data();
      const oldItems: MachineryRecord[] = Array.isArray(oldData.machineryLogs)
        ? oldData.machineryLogs
        : [];
      await oldLogRef.update({
        machineryLogs: oldItems.filter((m) => m.id !== docId),
      });
    }
  }

  const newLogRef = dbInstance
    .collection('sites')
    .doc(siteId)
    .collection('logs')
    .doc('log_' + payload.date);
  const newLogDoc = await newLogRef.get();
  if (newLogDoc.exists) {
    const snap = await dbInstance
      .collection('sites')
      .doc(siteId)
      .collection('machinery')
      .where('date', '==', payload.date)
      .get();
    const fresh: MachineryRecord[] = [];
    snap.forEach((d: any) => fresh.push({ id: d.id, ...d.data() }));
    await newLogRef.update({ machineryLogs: fresh });
  }
}

export async function deleteMachineryDocAndSyncLogs(
  siteId: string,
  id: string,
  targetDate: string | null
): Promise<void> {
  if (!isFirebaseReady()) return;

  await dbInstance
    .collection('sites')
    .doc(siteId)
    .collection('machinery')
    .doc(id)
    .delete();

  if (targetDate) {
    const dailyLogRef = dbInstance
      .collection('sites')
      .doc(siteId)
      .collection('logs')
      .doc('log_' + targetDate);
    const dailyLogDoc = await dailyLogRef.get();
    if (dailyLogDoc.exists) {
      const existing = dailyLogDoc.data().machineryLogs;
      const arr: MachineryRecord[] = Array.isArray(existing) ? existing : [];
      await dailyLogRef.update({
        machineryLogs: arr.filter((m) => m.id !== id),
      });
    }
  }
}

export async function saveMilestoneDoc(
  siteId: string,
  docId: string,
  payload: Omit<MilestoneRecord, 'id'>
): Promise<void> {
  if (!isFirebaseReady()) return;
  await dbInstance
    .collection('sites')
    .doc(siteId)
    .collection('milestones')
    .doc(docId)
    .set(stripUndefinedDeep({ ...payload }), { merge: true });
}

export async function deleteMilestoneDoc(
  siteId: string,
  id: string
): Promise<void> {
  if (!isFirebaseReady()) return;
  await dbInstance
    .collection('sites')
    .doc(siteId)
    .collection('milestones')
    .doc(id)
    .delete();
}

export async function saveMaterialDoc(
  siteId: string,
  docId: string,
  payload: MaterialEntry
): Promise<void> {
  if (!isFirebaseReady()) return;
  await dbInstance
    .collection('sites')
    .doc(siteId)
    .collection('materials')
    .doc(docId)
    .set(stripUndefinedDeep({ ...payload }), { merge: true });
}

export async function deleteMaterialDoc(
  siteId: string,
  materialId: string
): Promise<void> {
  if (!isFirebaseReady()) return;
  await dbInstance
    .collection('sites')
    .doc(siteId)
    .collection('materials')
    .doc(materialId)
    .delete();
}

export async function saveExpenseDoc(
  siteId: string,
  docId: string,
  payload: ExpenseRecord
): Promise<void> {
  if (!isFirebaseReady()) return;
  await dbInstance
    .collection('sites')
    .doc(siteId)
    .collection('expenses')
    .doc(docId)
    .set(stripUndefinedDeep({ ...payload }), { merge: true });
}

export async function deleteExpenseDoc(
  siteId: string,
  expenseId: string
): Promise<void> {
  if (!isFirebaseReady()) return;
  await dbInstance
    .collection('sites')
    .doc(siteId)
    .collection('expenses')
    .doc(expenseId)
    .delete();
}
