import {
  BUILT_IN_FIREBASE_CONFIG,
  FIREBASE_APP_CHECK_SITE_KEY,
} from '../constants/defaults';
import type {
  AuthRole,
  CompanySecurityMeta,
  DailyLogRecord,
  MachineryRecord,
  MaterialEntry,
  MilestoneRecord,
  SiteRecord,
} from '../types';
import { normalizeLoginText } from './storage';

let dbInstance: any = null;
let authInstance: any = null;
let appCheckActivated = false;
let firebaseInitialized = false;
let initAttempted = false;
let persistenceReadyPromise: Promise<void> = Promise.resolve();
let abortGuardInstalled = false;
let authHydrated = false;
let authHydrationPromise: Promise<void> | null = null;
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
    }
  });
}

export async function waitForFirestorePersistence(): Promise<void> {
  try {
    await Promise.race([
      persistenceReadyPromise,
      new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
    ]);
  } catch {
    // Firestore safely falls back to in-memory cache
  }
}

function withOperationTimeout<T>(
  promise: Promise<T>,
  ms: number,
  timeoutMessage = 'Firebase request timed out. Please check your internet connection and try again.'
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

async function withFirestoreRetry<T = any>(
  operation: () => Promise<any>,
  timeoutMs = 11000
): Promise<T> {
  await waitForFirestorePersistence();
  try {
    return (await withOperationTimeout(
      operation(),
      timeoutMs,
      'Firebase server took too long to respond. Please check your internet connection and try again.'
    )) as T;
  } catch (err) {
    if (isIndexedDbAbortError(err)) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 150));
      return (await withOperationTimeout(
        operation(),
        timeoutMs,
        'Firebase server took too long to respond. Please check your internet connection and try again.'
      )) as T;
    }
    throw err;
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

    if (typeof window.firebase.auth === 'function') {
      authInstance = window.firebase.auth();
    }

    if (typeof window.firebase.firestore === 'function') {
      const alreadyHadDb = Boolean(dbInstance);
      dbInstance = window.firebase.firestore();
      firebaseInitialized = true;

      if (!alreadyHadDb) {
        try {
          if (typeof dbInstance.settings === 'function') {
            dbInstance.settings({
              experimentalAutoDetectLongPolling: true,
              merge: true,
            });
          }
        } catch {
          // ignore if settings already locked
        }

        if (typeof dbInstance.enablePersistence === 'function') {
          try {
            persistenceReadyPromise = Promise.resolve(
              dbInstance.enablePersistence({ synchronizeTabs: true })
            ).catch((pErr: unknown) => {
              if (isIndexedDbAbortError(pErr)) {
                console.warn(
                  'Firestore IndexedDB persistence aborted; continuing with memory cache.'
                );
              }
            });
          } catch {
            persistenceReadyPromise = Promise.resolve();
          }
        }
      }
    } else {
      initAttempted = false;
      return { initialized: false, db: null };
    }

    return { initialized: true, db: dbInstance };
  } catch (err) {
    console.warn('Firebase initialization warning:', err);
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
        new Promise<void>((resolve) => window.setTimeout(resolve, 1200)),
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
      const timer = window.setTimeout(done, 1200);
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

async function fallbackAuthPersistenceIfAborted(auth: any): Promise<void> {
  const Persistence = window.firebase?.auth?.Auth?.Persistence;
  if (!auth || typeof auth.setPersistence !== 'function' || !Persistence) {
    return;
  }
  try {
    await auth.setPersistence(Persistence.SESSION);
  } catch {
    try {
      await auth.setPersistence(Persistence.NONE);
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

export async function ensureFirebaseAuth(): Promise<
  { ok: true; uid: string; email: string | null; isAnonymous: boolean } | { ok: false; error: any }
> {
  if (authInFlightPromise) {
    return authInFlightPromise;
  }

  authInFlightPromise = (async () => {
    const auth = await ensureAuthInstanceReady();
    if (!isFirebaseReady()) {
      return { ok: false as const, error: new Error('Firebase unavailable') };
    }
    if (!auth) {
      return {
        ok: false as const,
        error: new Error(
          'Firebase Auth SDK could not load. Refresh the app once while online.'
        ),
      };
    }

    try {
      await waitForAuthHydration(auth);
      // Let any pending Google redirect result finish reading before anonymous auth runs
      await checkGoogleRedirectOwner();

      if (auth.currentUser) {
        return {
          ok: true as const,
          uid: auth.currentUser.uid,
          email: auth.currentUser.email || null,
          isAnonymous: Boolean(auth.currentUser.isAnonymous),
        };
      }

      try {
        const cred = await withOperationTimeout<any>(
          auth.signInAnonymously(),
          10000,
          'Firebase authentication timed out. Check your internet connection and retry.'
        );
        return {
          ok: true as const,
          uid: cred.user.uid,
          email: cred.user.email || null,
          isAnonymous: Boolean(cred.user.isAnonymous),
        };
      } catch (anonErr: any) {
        if (isIndexedDbAbortError(anonErr)) {
          await fallbackAuthPersistenceIfAborted(auth);
          const cred = await withOperationTimeout<any>(
            auth.signInAnonymously(),
            10000,
            'Firebase authentication timed out. Check your internet connection and retry.'
          );
          return {
            ok: true as const,
            uid: cred.user.uid,
            email: cred.user.email || null,
            isAnonymous: Boolean(cred.user.isAnonymous),
          };
        }
        throw anonErr;
      }
    } catch (err: any) {
      return { ok: false as const, error: err };
    }
  })().finally(() => {
    authInFlightPromise = null;
  });

  return authInFlightPromise;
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
      return { ok: false, error: 'Firebase Auth is not ready yet. Please refresh once.' };
    }
    return startRedirect(auth);
  }

  const auth = syncAuth || (await ensureAuthInstanceReady());
  if (!auth || !window.firebase?.auth?.GoogleAuthProvider) {
    return { ok: false, error: 'Firebase Auth is not ready yet. Please refresh once.' };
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
        error: `Add "${host}" to Firebase Console -> Authentication -> Settings -> Authorized domains.`,
      };
    }
    if (code === 'auth/operation-not-allowed') {
      return {
        ok: false,
        error:
          'Google Sign-In is not enabled in Firebase Console (Authentication -> Sign-in method -> Google).',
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
      try {
        const res = await auth.getRedirectResult();
        if (res?.user?.email && !res.user.isAnonymous) {
          return { email: res.user.email, uid: res.user.uid };
        }
      } catch (err) {
        if (isIndexedDbAbortError(err)) {
          await fallbackAuthPersistenceIfAborted(auth);
        }
      }

      const cur = auth.currentUser;
      if (cur && cur.email && !cur.isAnonymous) {
        if (hadPendingRedirect) {
          return { email: cur.email, uid: cur.uid };
        }
        // Clear stale Google recovery session on normal reload so Authorized Site Login always shows first
        try {
          await auth.signOut();
        } catch {
          // ignore
        }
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
      await authInstance.signOut();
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
    const snap = await withFirestoreRetry(() =>
      dbInstance.collection('companyConfig').doc('security_meta').get()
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
    await waitForFirestorePersistence();
    const [masterHash, setupHash] = await Promise.all([
      hashMasterCode(cleanMaster),
      hashSetupCode(cleanSetup),
    ]);
    const now = new Date().toISOString();

    await withFirestoreRetry(() =>
      dbInstance
        .collection('companyVault')
        .doc('hashes')
        .set({ masterKeyHash: masterHash, setupKeyHash: setupHash, updatedAt: now })
    );

    await withFirestoreRetry(() =>
      Promise.all([
        dbInstance
          .collection('companyAuth')
          .doc(masterHash)
          .set({ role: 'master', active: true, updatedAt: now }),
        dbInstance
          .collection('companyAuth')
          .doc(setupHash)
          .set({ role: 'setup', active: true, updatedAt: now }),
      ])
    );

    await withFirestoreRetry(() =>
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
      error: err?.message || 'Failed to save security configuration.',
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
    await waitForFirestorePersistence();
    const vaultRef = dbInstance.collection('companyVault').doc('hashes');
    const oldVaultSnap = await withFirestoreRetry(() => vaultRef.get());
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
      dbInstance
        .collection('companyAuth')
        .doc(newMasterHash)
        .set({ role: 'master', active: true, updatedAt: now }),
    ];

    if (cleanSetup && nextSetupHash) {
      authWrites.push(
        dbInstance
          .collection('companyAuth')
          .doc(nextSetupHash)
          .set({ role: 'setup', active: true, updatedAt: now })
      );
    }

    await withFirestoreRetry(() => Promise.all(authWrites));

    await withFirestoreRetry(() =>
      vaultRef.set({
        masterKeyHash: newMasterHash,
        ...(nextSetupHash ? { setupKeyHash: nextSetupHash } : {}),
        updatedAt: now,
      })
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
      await withFirestoreRetry(() =>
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
    return { ok: false, error: err?.message || 'Failed to reset codes.' };
  }
}

export async function verifySetupOrMasterProof(
  code: string
): Promise<{ valid: boolean; proofHash: string; role: 'master' | 'setup' | null }> {
  const clean = normalizeAccessCode(code);
  if (!clean) return { valid: false, proofHash: '', role: null };

  await waitForFirestorePersistence();
  const [masterHash, siteHash] = [
    await hashMasterCode(clean),
    await hashSetupCode(clean),
  ];
  const setupHash = siteHash;

  try {
    const masterDoc = await withFirestoreRetry(() =>
      dbInstance.collection('companyAuth').doc(masterHash).get()
    );
    if (
      masterDoc.exists &&
      masterDoc.data()?.active === true &&
      masterDoc.data()?.role === 'master'
    ) {
      return { valid: true, proofHash: masterHash, role: 'master' };
    }
  } catch {
    // ignore
  }

  try {
    const setupDoc = await withFirestoreRetry(() =>
      dbInstance.collection('companyAuth').doc(setupHash).get()
    );
    if (
      setupDoc.exists &&
      setupDoc.data()?.active === true &&
      setupDoc.data()?.role === 'setup'
    ) {
      return { valid: true, proofHash: setupHash, role: 'setup' };
    }
  } catch {
    // ignore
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
    const regSnap = await withFirestoreRetry(() =>
      dbInstance.collection('siteRegistry').doc(siteId).get()
    );
    if (regSnap.exists) {
      return { ok: true, state: { status: 'locked' } };
    }

    try {
      const legacySnap = await withFirestoreRetry(() =>
        dbInstance.collection('sites').doc(siteId).get()
      );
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
        error: siteErr?.message || 'Unable to verify site status.',
      };
    }
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Unable to reach Firebase security service.',
    };
  }
}

export async function syncSiteSessionProof(
  siteId: string,
  keyHash: string,
  role: AuthRole
): Promise<boolean> {
  const auth = await ensureFirebaseAuth();
  if (!auth.ok) return false;

  try {
    await withFirestoreRetry(() =>
      dbInstance
        .collection('sites')
        .doc(siteId)
        .collection('sessions')
        .doc(auth.uid)
        .set({
          keyHash,
          role,
          updatedAt: new Date().toISOString(),
        })
    );
    return true;
  } catch {
    return false;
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
  username: string;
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

    // 1. Check Master Passcode (allows Owner / Project Head across all sites)
    try {
      const masterSnap = await withFirestoreRetry(() =>
        dbInstance.collection('companyAuth').doc(masterHash).get()
      );
      if (
        masterSnap.exists &&
        masterSnap.data()?.active === true &&
        masterSnap.data()?.role === 'master'
      ) {
        verifiedRole = 'master';
        provenHash = masterHash;
      }
    } catch {
      // ignore
    }

    // 2. Otherwise check Site-specific Access Code
    if (!verifiedRole) {
      try {
        const keySnap = await withFirestoreRetry(() =>
          dbInstance
            .collection('sites')
            .doc(params.siteId)
            .collection('accessKeys')
            .doc(siteHash)
            .get()
        );
        if (keySnap.exists && keySnap.data()?.active === true) {
          verifiedRole = 'supervisor';
          provenHash = siteHash;
        }
      } catch {
        // ignore
      }
    }

    if (!verifiedRole || !provenHash) {
      return {
        ok: false,
        error: 'Access Denied! Invalid Site or Master Access Code.',
      };
    }

    // 3. Record server-verified session doc before reading protected site record
    const sessionOk = await syncSiteSessionProof(
      params.siteId,
      provenHash,
      verifiedRole
    );
    if (!sessionOk) {
      return {
        ok: false,
        error: 'Access Denied! Unable to verify secure site session.',
      };
    }

    const siteSnap = await withFirestoreRetry(() =>
      dbInstance.collection('sites').doc(params.siteId).get()
    );
    if (!siteSnap.exists) {
      await clearSiteSessionProof(params.siteId);
      return { ok: false, error: 'Site record was not found.' };
    }

    const siteData = siteSnap.data() as Omit<SiteRecord, 'id'>;
    const site: SiteRecord = { id: siteSnap.id, ...siteData };

    // Supervisors must match the assigned supervisor name; Master/Owner can enter their own or supervisor name
    if (
      verifiedRole === 'supervisor' &&
      site.supervisor &&
      normalizeLoginText(site.supervisor) !== normalizeLoginText(params.username)
    ) {
      await clearSiteSessionProof(params.siteId);
      return {
        ok: false,
        error: 'Access Denied! Incorrect Supervisor Name for this site.',
      };
    }

    let activeSiteKeyHash: string | undefined =
      verifiedRole === 'supervisor' ? siteHash : undefined;
    if (verifiedRole === 'master') {
      try {
        const siteMetaSnap = await withFirestoreRetry(
          () =>
            dbInstance
              .collection('sites')
              .doc(params.siteId)
              .collection('security')
              .doc('meta')
              .get(),
          4000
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
      error: err?.message || 'Authentication failed.',
    };
  }
}

export async function registerNewSiteWithCode(params: {
  siteId: string;
  siteName: string;
  supervisorName: string;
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
          'Invalid Company Setup Code! Only authorized Supervisors or Owner can register a new site.',
      };
    }

    const siteKeyHash = await hashSiteCode(params.siteId, cleanSiteCode);
    const now = new Date().toISOString();
    const newSite: SiteRecord = {
      id: params.siteId,
      name: params.siteName.trim(),
      supervisor: params.supervisorName.trim(),
      accessLocked: true,
      createdAt: now,
      updatedAt: now,
    };

    // 1. Create protected site record with proof hash
    await withFirestoreRetry(() =>
      dbInstance
        .collection('sites')
        .doc(params.siteId)
        .set({ ...newSite, setupProofHash: proof.proofHash })
    );

    // 2. Create hashed site key doc
    await withFirestoreRetry(() =>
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
    await withFirestoreRetry(() =>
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
    await withFirestoreRetry(() =>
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
      error: err?.message || 'Failed to register new site.',
    };
  }
}

export async function upgradeLegacySiteAccess(params: {
  site: SiteRecord;
  username: string;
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
          'Invalid Company Setup Code or Master Passcode! Required once to lock this existing site.',
      };
    }

    if (
      proof.role !== 'master' &&
      params.site.supervisor &&
      normalizeLoginText(params.site.supervisor) !==
        normalizeLoginText(params.username)
    ) {
      return {
        ok: false,
        error: 'Access Denied! Incorrect Supervisor Name for this site.',
      };
    }

    const siteKeyHash = await hashSiteCode(params.site.id, cleanSiteCode);
    const now = new Date().toISOString();

    await withFirestoreRetry(() =>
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

    await withFirestoreRetry(() =>
      dbInstance
        .collection('sites')
        .doc(params.site.id)
        .update({
          accessLocked: true,
          setupProofHash: proof.proofHash,
          updatedAt: now,
        })
    );

    await withFirestoreRetry(() =>
      dbInstance.collection('siteRegistry').doc(params.site.id).set({
        id: params.site.id,
        accessLocked: true,
      })
    );

    const role: AuthRole = proof.role === 'master' ? 'master' : 'supervisor';
    const sessionKeyHash = role === 'master' ? proof.proofHash : siteKeyHash;

    await syncSiteSessionProof(params.site.id, sessionKeyHash, role);

    await withFirestoreRetry(() =>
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
      error: err?.message || 'Failed to upgrade site security.',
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
    await waitForFirestorePersistence();
    const metaRef = dbInstance
      .collection('sites')
      .doc(params.siteId)
      .collection('security')
      .doc('meta');
    const metaSnap = await withFirestoreRetry(() => metaRef.get());
    const oldKeyHash = metaSnap.exists
      ? (metaSnap.data()?.activeKeyHash as string | undefined)
      : undefined;

    const newKeyHash = await hashSiteCode(params.siteId, cleanCode);
    const now = new Date().toISOString();

    await withFirestoreRetry(() =>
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

    await withFirestoreRetry(() =>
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
      error: err?.message || 'Failed to update Site Access Code.',
    };
  }
}

function formatAuthErrorMessage(err: any): string {
  const code = err?.code || '';
  if (code === 'auth/operation-not-allowed') {
    return 'Enable Anonymous Authentication in Firebase Console (Authentication -> Sign-in method -> Anonymous).';
  }
  return err?.message || 'Firebase authentication error.';
}

export interface SiteListeners {
  unsubscribeAll: () => void;
}

export function subscribeToSiteCollections(
  siteId: string,
  callbacks: {
    onLogs: (
      logs: DailyLogRecord[],
      meta: { fromCache: boolean; hasPendingWrites: boolean }
    ) => void;
    onLogsError: (err: any) => void;
    onMachinery: (items: MachineryRecord[]) => void;
    onMilestones: (items: MilestoneRecord[]) => void;
    onMaterials: (items: MaterialEntry[]) => void;
  }
): SiteListeners {
  if (!isFirebaseReady()) {
    return { unsubscribeAll: () => {} };
  }

  const unsubs: Array<() => void> = [];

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
          callbacks.onLogs(logs, {
            fromCache: Boolean(snapshot.metadata?.fromCache),
            hasPendingWrites: Boolean(snapshot.metadata?.hasPendingWrites),
          });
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
        (snapshot: any) => {
          const list: MachineryRecord[] = [];
          snapshot.forEach((doc: any) => {
            list.push({ id: doc.id, ...doc.data() });
          });
          callbacks.onMachinery(list);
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
        (snapshot: any) => {
          const list: MilestoneRecord[] = [];
          snapshot.forEach((doc: any) => {
            list.push({ id: doc.id, ...doc.data() });
          });
          callbacks.onMilestones(list);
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
          callbacks.onMaterials(list);
        },
        (err: any) => console.error('Materials listener error:', err)
      );
    unsubs.push(unsubMat);
  } catch (err) {
    console.error('Materials listener init error:', err);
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

export async function saveLogDoc(
  siteId: string,
  docId: string,
  payload: Omit<DailyLogRecord, 'id'>,
  isNewLog: boolean
): Promise<void> {
  if (!isFirebaseReady()) return;
  const cloudPayload: Record<string, unknown> = { ...payload };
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

  await dbInstance
    .collection('sites')
    .doc(siteId)
    .collection('machinery')
    .doc(docId)
    .set(payload, { merge: true });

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
    .set(payload, { merge: true });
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
    .set(payload, { merge: true });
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
