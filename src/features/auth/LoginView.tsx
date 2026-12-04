import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { isEmbeddedIframe } from '../../services/firebase';
import type { SiteRecord } from '../../types';

type AuthViewMode =
  | 'login'
  | 'first_setup'
  | 'register_new'
  | 'upgrade_legacy'
  | 'owner_recovery';

function maskEmailHint(email?: string | null): string {
  if (!email || !email.includes('@')) return '';
  const [local, domain] = email.split('@');
  if (local.length <= 2) return `${local[0] || '*'}***@${domain}`;
  return `${local.slice(0, 2)}***${local.slice(-1)}@${domain}`;
}

export const LoginView: React.FC = () => {
  const {
    sitesList,
    isOnline,
    isCloudMode,
    securityStatus,
    refreshSecurityMeta,
    loginWithAccessCode,
    completeFirstTimeSetup,
    completeNewSiteRegistration,
    completeLegacySiteUpgrade,
    verifyOwnerGoogle,
    checkPendingGoogleOwner,
    cancelOwnerRecovery,
    completeOwnerCodeReset,
    clearDeviceMemory,
  } = useApp();

  const [mode, setMode] = useState<AuthViewMode>('login');
  const [siteName, setSiteName] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [showMainCode, setShowMainCode] = useState(false);

  // Separate state for Register New Site so it never bleeds from main login
  const [regSiteName, setRegSiteName] = useState('');

  // First-time Owner setup state
  const [ownerEmail, setOwnerEmail] = useState('ammadrj18@gmail.com');
  const [masterCodeInput, setMasterCodeInput] = useState('');
  const [setupCodeInput, setSetupCodeInput] = useState('');
  const [showSetupSecrets, setShowSetupSecrets] = useState(false);

  // New site / legacy upgrade state
  const [pendingLegacySite, setPendingLegacySite] = useState<SiteRecord | null>(
    null
  );
  const [newSiteCodeInput, setNewSiteCodeInput] = useState('');
  const [showSubCodes, setShowSubCodes] = useState(false);

  // Owner Google recovery state
  const [verifiedOwnerEmail, setVerifiedOwnerEmail] = useState<string | null>(
    null
  );
  const [recoveryOwnerEmail, setRecoveryOwnerEmail] = useState('');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const activeRequestIdRef = useRef(0);
  const loginAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (
      isCloudMode &&
      isOnline &&
      securityStatus.loaded &&
      !securityStatus.configured &&
      !securityStatus.error &&
      mode === 'login'
    ) {
      setMode('first_setup');
    } else if (securityStatus.configured && mode === 'first_setup') {
      setMode('login');
    }
  }, [
    isCloudMode,
    isOnline,
    securityStatus.loaded,
    securityStatus.configured,
    securityStatus.error,
    mode,
  ]);

  useEffect(() => {
    if (!isCloudMode || !isOnline) return;
    let cancelled = false;
    void checkPendingGoogleOwner().then((email) => {
      if (!cancelled && email) {
        setVerifiedOwnerEmail(email);
        setRecoveryOwnerEmail(email);
        setMode('owner_recovery');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isCloudMode, isOnline, checkPendingGoogleOwner]);

  const resetMessages = () => {
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const invalidatePendingRequests = () => {
    activeRequestIdRef.current += 1;
    if (loginAbortRef.current) {
      loginAbortRef.current.abort();
      loginAbortRef.current = null;
    }
    setSubmitting(false);
  };

  useEffect(() => {
    return () => {
      if (loginAbortRef.current) {
        loginAbortRef.current.abort();
      }
    };
  }, []);

  const openRegisterNewMode = () => {
    invalidatePendingRequests();
    cancelOwnerRecovery();
    resetMessages();
    setRegSiteName('');
    setSetupCodeInput('');
    setNewSiteCodeInput('');
    setMode('register_new');
  };

  const openOwnerRecoveryMode = () => {
    invalidatePendingRequests();
    resetMessages();
    setVerifiedOwnerEmail(null);
    setMasterCodeInput('');
    setSetupCodeInput('');
    setMode('owner_recovery');
    if (isOnline && !securityStatus.meta?.ownerEmail) {
      void refreshSecurityMeta();
    }
  };

  const handleMainLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    const reqId = ++activeRequestIdRef.current;
    if (loginAbortRef.current) {
      loginAbortRef.current.abort();
    }
    const controller = new AbortController();
    loginAbortRef.current = controller;
    setSubmitting(true);
    try {
      const result = await loginWithAccessCode(
        siteName,
        accessCode,
        controller.signal
      );
      if (reqId !== activeRequestIdRef.current) return;
      if (result.ok) {
        void refreshSecurityMeta();
        return;
      }

      if (result.action === 'first_setup') {
        setMode('first_setup');
        setInfoMsg(
          'One-time Owner activation needed before anyone can log in.'
        );
      } else if (result.action === 'register_new') {
        setRegSiteName(result.siteName);
        setSetupCodeInput('');
        setNewSiteCodeInput(accessCode.trim());
        setMode('register_new');
        setInfoMsg(
          `"${result.siteName}" is a new construction site. Enter the Company Setup Code to register it.`
        );
      } else if (result.action === 'upgrade_legacy') {
        setPendingLegacySite(result.site);
        setSetupCodeInput('');
        setNewSiteCodeInput('');
        setMode('upgrade_legacy');
        setInfoMsg(
          `Existing site "${result.site.name}" found. Lock it once with Company Setup / Master Code — all past data stays intact.`
        );
      } else if (result.error) {
        setErrorMsg(result.error);
      }
    } finally {
      if (reqId === activeRequestIdRef.current) {
        setSubmitting(false);
      }
    }
  };

  const handleFirstTimeSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    const reqId = ++activeRequestIdRef.current;
    setSubmitting(true);
    try {
      const err = await completeFirstTimeSetup({
        ownerEmail,
        masterCode: masterCodeInput,
        setupCode: setupCodeInput,
      });
      if (reqId !== activeRequestIdRef.current) return;
      if (err) {
        setErrorMsg(err);
      } else {
        setMasterCodeInput('');
        setSetupCodeInput('');
        setMode('login');
        setInfoMsg(
          'Security Lock active! Now enter your Site Name and Access Code to continue.'
        );
      }
    } finally {
      if (reqId === activeRequestIdRef.current) {
        setSubmitting(false);
      }
    }
  };

  const handleRegisterNewSite = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!regSiteName.trim()) {
      setErrorMsg('Please enter the New Construction Site Name.');
      return;
    }
    const reqId = ++activeRequestIdRef.current;
    setSubmitting(true);
    try {
      const err = await completeNewSiteRegistration({
        siteName: regSiteName,
        setupCode: setupCodeInput,
        siteAccessCode: newSiteCodeInput,
      });
      if (reqId !== activeRequestIdRef.current) return;
      if (err) {
        setErrorMsg(err);
      }
    } finally {
      if (reqId === activeRequestIdRef.current) {
        setSubmitting(false);
      }
    }
  };

  const handleUpgradeLegacySite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingLegacySite) return;
    resetMessages();
    const reqId = ++activeRequestIdRef.current;
    setSubmitting(true);
    try {
      const err = await completeLegacySiteUpgrade({
        site: pendingLegacySite,
        setupOrMasterCode: setupCodeInput,
        newSiteAccessCode: newSiteCodeInput,
      });
      if (reqId !== activeRequestIdRef.current) return;
      if (err) {
        setErrorMsg(err);
      }
    } finally {
      if (reqId === activeRequestIdRef.current) {
        setSubmitting(false);
      }
    }
  };

  const handleVerifyOwnerGoogle = async (preferRedirect = false) => {
    resetMessages();
    const reqId = ++activeRequestIdRef.current;
    setSubmitting(true);
    try {
      const res = await verifyOwnerGoogle(preferRedirect);
      if (reqId !== activeRequestIdRef.current) return;
      if (res.ok) {
        setVerifiedOwnerEmail(res.email);
        setRecoveryOwnerEmail(res.email);
        setMasterCodeInput('');
        setSetupCodeInput('');
      } else {
        if (!res.redirectStarted) {
          setErrorMsg(res.error);
        } else {
          setInfoMsg(res.error);
        }
      }
    } finally {
      if (reqId === activeRequestIdRef.current) {
        setSubmitting(false);
      }
    }
  };

  const handleOwnerCodeReset = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    const reqId = ++activeRequestIdRef.current;
    setSubmitting(true);
    try {
      const err = await completeOwnerCodeReset({
        newMasterCode: masterCodeInput,
        newSetupCode: setupCodeInput,
        newOwnerEmail: recoveryOwnerEmail,
      });
      if (reqId !== activeRequestIdRef.current) return;
      if (err) {
        setErrorMsg(err);
      } else {
        setVerifiedOwnerEmail(null);
        setRecoveryOwnerEmail('');
        setMasterCodeInput('');
        setSetupCodeInput('');
        setAccessCode('');
        setMode('login');
        setInfoMsg(
          'New Master Passcode saved! You can now log in below.'
        );
      }
    } finally {
      if (reqId === activeRequestIdRef.current) {
        setSubmitting(false);
      }
    }
  };

  const backToLogin = () => {
    invalidatePendingRequests();
    cancelOwnerRecovery();
    resetMessages();
    setPendingLegacySite(null);
    setVerifiedOwnerEmail(null);
    setRecoveryOwnerEmail('');
    setSetupCodeInput('');
    setMasterCodeInput('');
    setNewSiteCodeInput('');
    setRegSiteName('');
    setMode('login');
  };

  const maskedOwnerHint = maskEmailHint(securityStatus.meta?.ownerEmail);

  const badgeIcon =
    mode === 'first_setup'
      ? 'fa-shield-halved'
      : mode === 'register_new'
      ? 'fa-building-circle-check'
      : mode === 'upgrade_legacy'
      ? 'fa-lock'
      : mode === 'owner_recovery'
      ? 'fa-key'
      : 'fa-building-user';

  const headingTitle =
    mode === 'first_setup'
      ? 'Owner Security Activation'
      : mode === 'register_new'
      ? 'Register New Site'
      : mode === 'upgrade_legacy'
      ? 'Lock Existing Site'
      : mode === 'owner_recovery'
      ? 'Owner Recovery'
      : 'Authorized Site Login';

  const headingSubtitle =
    mode === 'first_setup'
      ? 'One-time setup to protect your sites from unauthorized access'
      : mode === 'register_new'
      ? 'Company Setup Code is required to register a new construction site'
      : mode === 'upgrade_legacy'
      ? 'One-time lock for your existing site — past records stay safe'
      : mode === 'owner_recovery'
      ? 'Verify with registered Owner Google Account to reset master codes'
      : 'Enter site name & Site or Master Access Code';

  return (
    <section
      id="login-view"
      className="ae-flow-card w-full max-w-[465px] mx-auto my-5 sm:my-10 p-6 sm:p-8 relative overflow-hidden"
    >
      <div
        className="absolute top-0 left-0 right-0 h-1.5"
        style={{
          background: 'linear-gradient(90deg, #ef6441 0%, #a78bfa 100%)',
        }}
      />

      <div className="text-center mb-6 pt-1">
        <div
          id="login-supervisor-badge"
          className="w-16 h-16 rounded-full bg-[var(--ae-coral-soft)] border border-[rgba(239,100,65,0.2)] text-[var(--ae-coral)] inline-flex items-center justify-center mb-4 shadow-sm"
        >
          <i className={`fa-solid ${badgeIcon} text-2xl ae-icon-polished`} />
        </div>

        <h2 className="text-xl sm:text-2xl font-bold text-[var(--ae-text)]">
          {headingTitle}
        </h2>
        <p className="text-xs sm:text-[13px] text-[var(--ae-text-muted)] mt-1.5">
          {headingSubtitle}
        </p>
      </div>

      {!isOnline && (
        <div
          id="ae-offline-login-hint"
          className="mb-4 rounded-2xl border border-[rgba(180,83,9,0.2)] bg-[var(--ae-amber-soft)] px-3.5 py-2.5 text-xs text-[var(--ae-amber)] font-medium"
          role="status"
        >
          Offline mode: you can open previously saved sites on this device.
        </div>
      )}

      {securityStatus.error && isOnline && (
        <div className="mb-4 rounded-2xl border border-[rgba(180,83,9,0.25)] bg-[var(--ae-amber-soft)] px-3.5 py-3 text-xs text-[var(--ae-amber)] flex items-start gap-2.5">
          <i className="fa-solid fa-triangle-exclamation mt-0.5 ae-icon-polished" />
          <div className="flex-1">
            <p className="font-bold">Firebase Auth Connection Check</p>
            <p className="mt-0.5 text-[11px] leading-relaxed">
              {securityStatus.error}
            </p>
            <button
              type="button"
              onClick={() => void refreshSecurityMeta()}
              className="mt-1.5 text-[11px] font-bold underline cursor-pointer"
            >
              Retry Connection
            </button>
          </div>
        </div>
      )}

      {infoMsg && (
        <div className="mb-4 rounded-2xl border border-[rgba(167,139,250,0.3)] bg-[var(--ae-lavender-soft)] px-3.5 py-3 text-xs text-[var(--ae-lavender-text)] flex items-start gap-2.5">
          <i className="fa-solid fa-circle-info mt-0.5 ae-icon-polished" />
          <span>{infoMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div
          id="login-error"
          className="mb-4 text-xs text-[var(--ae-rose)] bg-[var(--ae-rose-soft)] border border-[rgba(225,29,72,0.22)] p-3.5 rounded-2xl flex items-start gap-2.5"
        >
          <i className="fa-solid fa-circle-exclamation mt-0.5 ae-icon-polished" />
          <span id="login-error-text">{errorMsg}</span>
        </div>
      )}

      {/* MODE 1: STANDARD AUTHORIZED LOGIN */}
      {mode === 'login' && (
        <form
          id="login-form"
          autoComplete="off"
          onSubmit={handleMainLogin}
          className="space-y-4"
        >
          <div>
            <label htmlFor="login-site-name" className="ae-field-label">
              <i className="fa-solid fa-location-dot text-[var(--ae-coral)] ae-icon-polished" />
              Construction Site Name
            </label>
            <input
              type="text"
              id="login-site-name"
              list="existing-sites-list"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              required
              value={siteName}
              onChange={(e) => setSiteName(e.target.value)}
              placeholder="e.g. Shifa Heights"
              className="ae-input"
            />
            <datalist id="existing-sites-list">
              {sitesList.map((site) => (
                <option key={site.id} value={site.name} />
              ))}
            </datalist>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="login-access-code"
                className="ae-field-label !mb-0"
              >
                <i className="fa-solid fa-key text-[var(--ae-coral)] ae-icon-polished" />
                Site / Master Access Code
              </label>
              <button
                type="button"
                id="login-new-site-link"
                onClick={openRegisterNewMode}
                className="text-xs font-semibold text-[var(--ae-coral-text)] hover:underline cursor-pointer shrink-0"
              >
                New Site?
              </button>
            </div>
            <div className="ae-code-input-wrap relative">
              <input
                type="text"
                id="login-access-code"
                name="ae_site_access_pin"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                data-form-type="other"
                value={accessCode}
                onChange={(e) => setAccessCode(e.target.value)}
                placeholder="Enter Site Code or Master Passcode"
                className={`ae-input pr-11${
                  showMainCode ? '' : ' ae-masked-code'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowMainCode((v) => !v)}
                aria-label={
                  showMainCode ? 'Hide access code' : 'Show access code'
                }
                className="ae-eye-toggle-btn"
              >
                <i
                  className={`fa-solid ${
                    showMainCode ? 'fa-eye-slash' : 'fa-eye'
                  } ae-icon-polished`}
                />
              </button>
            </div>
          </div>

          <button
            type="submit"
            id="login-submit-btn"
            disabled={submitting}
            className="ae-btn-ink w-full !min-h-[46px] !text-[13px] mt-2"
          >
            <i className="fa-solid fa-shield-check ae-icon-polished" />
            <span>
              {submitting ? 'Verifying...' : 'Sync & Access Dashboard'}
            </span>
          </button>
        </form>
      )}

      {/* MODE 2: FIRST-TIME OWNER SECURITY ACTIVATION */}
      {mode === 'first_setup' && (
        <form
          autoComplete="off"
          onSubmit={handleFirstTimeSetup}
          className="space-y-4"
        >
          <div className="ae-sub-card p-3.5 text-xs text-[var(--ae-text-muted)] leading-relaxed">
            Set these <strong className="text-[var(--ae-text)]">once as Owner</strong>.
            Anyone registering a new site will need the{' '}
            <strong className="text-[var(--ae-text)]">Company Setup Code</strong>, while
            Owner &amp; Project Head use the{' '}
            <strong className="text-[var(--ae-text)]">Master Passcode</strong> on any
            site.
          </div>

          <div>
            <label htmlFor="setup-owner-email" className="ae-field-label">
              <i className="fa-brands fa-google text-[var(--ae-coral)] ae-icon-polished" />
              Owner Google Recovery Email
            </label>
            <input
              type="email"
              id="setup-owner-email"
              autoComplete="off"
              required
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              placeholder="owner@gmail.com"
              className="ae-input"
            />
          </div>

          <div>
            <label htmlFor="setup-master-code" className="ae-field-label">
              <i className="fa-solid fa-crown text-[var(--ae-coral)] ae-icon-polished" />
              Master Passcode (Owner &amp; Head)
            </label>
            <div className="ae-code-input-wrap relative">
              <input
                type="text"
                id="setup-master-code"
                name="ae_setup_master_pin"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                required
                minLength={6}
                value={masterCodeInput}
                onChange={(e) => setMasterCodeInput(e.target.value)}
                placeholder="Min 6 characters (keep private)"
                className={`ae-input pr-11${
                  showSetupSecrets ? '' : ' ae-masked-code'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowSetupSecrets((v) => !v)}
                aria-label="Toggle passcode visibility"
                className="ae-eye-toggle-btn"
              >
                <i
                  className={`fa-solid ${
                    showSetupSecrets ? 'fa-eye-slash' : 'fa-eye'
                  } ae-icon-polished`}
                />
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="setup-company-code" className="ae-field-label">
              <i className="fa-solid fa-building-lock text-[var(--ae-coral)] ae-icon-polished" />
              Company Setup Code (New Sites)
            </label>
            <input
              type="text"
              id="setup-company-code"
              name="ae_setup_company_pin"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              data-lpignore="true"
              data-1p-ignore="true"
              required
              minLength={4}
              value={setupCodeInput}
              onChange={(e) => setSetupCodeInput(e.target.value)}
              placeholder="Min 4 chars (share only to add a site)"
              className={`ae-input${
                showSetupSecrets ? '' : ' ae-masked-code'
              }`}
            />
          </div>

          <button
            type="submit"
            id="login-submit-btn"
            disabled={submitting}
            className="ae-btn-ink w-full !min-h-[46px] !text-[13px]"
          >
            <i className="fa-solid fa-shield-halved ae-icon-polished" />
            <span>
              {submitting ? 'Activating Lock...' : 'Activate Security Lock'}
            </span>
          </button>
        </form>
      )}

      {/* MODE 3: REGISTER NEW SITE */}
      {mode === 'register_new' && (
        <form
          autoComplete="off"
          onSubmit={handleRegisterNewSite}
          className="space-y-4"
        >
          <div>
            <label htmlFor="reg-site-name" className="ae-field-label">
              <i className="fa-solid fa-location-dot text-[var(--ae-coral)] ae-icon-polished" />
              New Construction Site Name
            </label>
            <input
              type="text"
              id="reg-site-name"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              required
              value={regSiteName}
              onChange={(e) => setRegSiteName(e.target.value)}
              placeholder="e.g. Horizon Commercial Complex"
              className="ae-input"
            />
          </div>

          <div>
            <label htmlFor="reg-setup-code" className="ae-field-label">
              <i className="fa-solid fa-building-lock text-[var(--ae-coral)] ae-icon-polished" />
              Company Setup Code (or Master Code)
            </label>
            <div className="ae-code-input-wrap relative">
              <input
                type="text"
                id="reg-setup-code"
                name="ae_reg_company_pin"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                required
                value={setupCodeInput}
                onChange={(e) => setSetupCodeInput(e.target.value)}
                placeholder="Ask Owner / Head for Setup Code"
                className={`ae-input pr-11${
                  showSubCodes ? '' : ' ae-masked-code'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowSubCodes((v) => !v)}
                aria-label="Toggle code visibility"
                className="ae-eye-toggle-btn"
              >
                <i
                  className={`fa-solid ${
                    showSubCodes ? 'fa-eye-slash' : 'fa-eye'
                  } ae-icon-polished`}
                />
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="reg-site-code" className="ae-field-label">
              <i className="fa-solid fa-key text-[var(--ae-coral)] ae-icon-polished" />
              Create Site Access Code (Min 4 Chars)
            </label>
            <input
              type="text"
              id="reg-site-code"
              name="ae_reg_new_site_pin"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              data-lpignore="true"
              data-1p-ignore="true"
              required
              minLength={4}
              value={newSiteCodeInput}
              onChange={(e) => setNewSiteCodeInput(e.target.value)}
              placeholder="Used to sign in to this site daily"
              className={`ae-input${showSubCodes ? '' : ' ae-masked-code'}`}
            />
          </div>

          <button
            type="submit"
            id="login-submit-btn"
            disabled={submitting}
            className="ae-btn-ink w-full !min-h-[46px] !text-[13px]"
          >
            <span>
              {submitting
                ? 'Creating Secured Site...'
                : 'Register Site & Open Dashboard'}
            </span>
          </button>

          <button
            type="button"
            onClick={backToLogin}
            className="ae-btn-white w-full !min-h-[42px]"
          >
            Back to Login
          </button>
        </form>
      )}

      {/* MODE 4: LOCK EXISTING LEGACY SITE */}
      {mode === 'upgrade_legacy' && pendingLegacySite && (
        <form
          autoComplete="off"
          onSubmit={handleUpgradeLegacySite}
          className="space-y-4"
        >
          <div className="rounded-2xl border border-[rgba(22,163,74,0.22)] bg-[var(--ae-mint-soft)] p-3.5 text-xs space-y-1">
            <div className="font-bold text-[var(--ae-mint)]">
              Existing Site: {pendingLegacySite.name}
            </div>
            <div className="text-[11.5px] text-[var(--ae-text-muted)]">
              All existing daily logs, machinery, milestones &amp; store records
              remain untouched. Lock this site once to continue.
            </div>
          </div>

          <div>
            <label htmlFor="upgrade-setup-code" className="ae-field-label">
              <i className="fa-solid fa-building-lock text-[var(--ae-coral)] ae-icon-polished" />
              Company Setup Code or Master Passcode
            </label>
            <div className="ae-code-input-wrap relative">
              <input
                type="text"
                id="upgrade-setup-code"
                name="ae_upgrade_company_pin"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                required
                value={setupCodeInput}
                onChange={(e) => setSetupCodeInput(e.target.value)}
                placeholder="Enter Company Setup or Master Code"
                className={`ae-input pr-11${
                  showSubCodes ? '' : ' ae-masked-code'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowSubCodes((v) => !v)}
                aria-label="Toggle code visibility"
                className="ae-eye-toggle-btn"
              >
                <i
                  className={`fa-solid ${
                    showSubCodes ? 'fa-eye-slash' : 'fa-eye'
                  } ae-icon-polished`}
                />
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="upgrade-site-code" className="ae-field-label">
              <i className="fa-solid fa-key text-[var(--ae-coral)] ae-icon-polished" />
              Set Site Access Code (Min 4 Chars)
            </label>
            <input
              type="text"
              id="upgrade-site-code"
              name="ae_upgrade_new_site_pin"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              data-lpignore="true"
              data-1p-ignore="true"
              required
              minLength={4}
              value={newSiteCodeInput}
              onChange={(e) => setNewSiteCodeInput(e.target.value)}
              placeholder="Choose Site Access Code for this site"
              className={`ae-input${showSubCodes ? '' : ' ae-masked-code'}`}
            />
          </div>

          <button
            type="submit"
            id="login-submit-btn"
            disabled={submitting}
            className="ae-btn-ink w-full !min-h-[46px] !text-[13px]"
          >
            <i className="fa-solid fa-lock ae-icon-polished" />
            <span>
              {submitting ? 'Securing Site...' : 'Lock Site & Open Dashboard'}
            </span>
          </button>

          <button
            type="button"
            onClick={backToLogin}
            className="ae-btn-white w-full !min-h-[42px]"
          >
            Back to Login
          </button>
        </form>
      )}

      {/* MODE 5: OWNER GOOGLE RECOVERY */}
      {mode === 'owner_recovery' && (
        <div className="space-y-4">
          {!verifiedOwnerEmail ? (
            <>
              <div className="ae-sub-card p-4 text-xs text-[var(--ae-text-muted)] space-y-2 leading-relaxed">
                <p>
                  Only the registered{' '}
                  <strong className="text-[var(--ae-text)]">
                    Owner Google Account
                  </strong>{' '}
                  can reset the Master Passcode &amp; Company Setup Code.
                </p>
                {maskedOwnerHint && (
                  <p className="text-[var(--ae-coral-text)] font-semibold">
                    Registered Owner: {maskedOwnerHint}
                  </p>
                )}
                <p className="text-[11.5px]">
                  Tip: If a Site Supervisor forgets their Site Access Code, the
                  Owner or Project Head can reset it directly inside the
                  dashboard header (&ldquo;Site Code&rdquo; button).
                </p>
              </div>

              <button
                type="button"
                id="login-submit-btn"
                disabled={submitting}
                onClick={() => void handleVerifyOwnerGoogle(false)}
                className="ae-btn-ink w-full !min-h-[46px] !text-[13px]"
              >
                <i className="fa-brands fa-google ae-icon-polished" />
                <span>
                  {submitting ? 'Verifying...' : 'Verify Owner with Google'}
                </span>
              </button>

              {!isEmbeddedIframe() && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleVerifyOwnerGoogle(true)}
                  className="w-full text-xs font-semibold text-[var(--ae-coral-text)] hover:underline py-1.5 text-center cursor-pointer"
                >
                  Popup blocked or not opening? Use Redirect Sign-In
                </button>
              )}

              <button
                type="button"
                onClick={backToLogin}
                className="ae-btn-white w-full !min-h-[42px]"
              >
                Back to Login
              </button>
            </>
          ) : (
            <form
              autoComplete="off"
              onSubmit={handleOwnerCodeReset}
              className="space-y-4"
            >
              <div className="rounded-2xl border border-[rgba(22,163,74,0.22)] bg-[var(--ae-mint-soft)] p-3 text-xs font-semibold text-[var(--ae-mint)] flex items-center gap-2">
                <i className="fa-solid fa-circle-check ae-icon-polished" />
                <span>Verified Owner: {verifiedOwnerEmail}</span>
              </div>

              <div>
                <label htmlFor="recover-master-code" className="ae-field-label">
                  <i className="fa-solid fa-crown text-[var(--ae-coral)] ae-icon-polished" />
                  New Master Passcode (Min 6 Chars)
                </label>
                <div className="ae-code-input-wrap relative">
                  <input
                    type="text"
                    id="recover-master-code"
                    name="ae_recover_master_pin"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    data-lpignore="true"
                    data-1p-ignore="true"
                    required
                    minLength={6}
                    value={masterCodeInput}
                    onChange={(e) => setMasterCodeInput(e.target.value)}
                    placeholder="Enter new Master Passcode"
                    className={`ae-input pr-11${
                      showSetupSecrets ? '' : ' ae-masked-code'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowSetupSecrets((v) => !v)}
                    aria-label="Toggle passcode visibility"
                    className="ae-eye-toggle-btn"
                  >
                    <i
                      className={`fa-solid ${
                        showSetupSecrets ? 'fa-eye-slash' : 'fa-eye'
                      } ae-icon-polished`}
                    />
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="recover-setup-code" className="ae-field-label">
                  <i className="fa-solid fa-building-lock text-[var(--ae-coral)] ae-icon-polished" />
                  New Setup Code (Optional — For New Sites)
                </label>
                <input
                  type="text"
                  id="recover-setup-code"
                  name="ae_recover_company_pin"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  data-lpignore="true"
                  data-1p-ignore="true"
                  value={setupCodeInput}
                  onChange={(e) => setSetupCodeInput(e.target.value)}
                  placeholder="Leave blank to keep existing Setup Code"
                  className={`ae-input${
                    showSetupSecrets ? '' : ' ae-masked-code'
                  }`}
                />
              </div>

              <div>
                <label htmlFor="recover-owner-email" className="ae-field-label">
                  <i className="fa-brands fa-google text-[var(--ae-coral)] ae-icon-polished" />
                  Owner Recovery Email (Optional Transfer)
                </label>
                <input
                  type="email"
                  id="recover-owner-email"
                  autoComplete="off"
                  value={recoveryOwnerEmail}
                  onChange={(e) => setRecoveryOwnerEmail(e.target.value)}
                  placeholder="Keep same or enter client Owner Gmail"
                  className="ae-input"
                />
              </div>

              <button
                type="submit"
                id="login-submit-btn"
                disabled={submitting}
                className="ae-btn-ink w-full !min-h-[46px] !text-[13px]"
              >
                <i className="fa-solid fa-floppy-disk ae-icon-polished" />
                <span>{submitting ? 'Updating...' : 'Save Owner Settings'}</span>
              </button>

              <button
                type="button"
                onClick={backToLogin}
                className="ae-btn-white w-full !min-h-[42px]"
              >
                Cancel
              </button>
            </form>
          )}
        </div>
      )}

      <div className="mt-6 pt-4 border-t border-[var(--ae-border)] flex flex-wrap items-center justify-between gap-2">
        {mode !== 'owner_recovery' &&
          mode !== 'first_setup' &&
          !(securityStatus.loaded && !securityStatus.configured && !securityStatus.error) && (
            <button
              type="button"
              onClick={openOwnerRecoveryMode}
              className="text-xs font-semibold text-[var(--ae-coral-text)] hover:underline inline-flex items-center gap-1.5 px-2 py-1 rounded-full cursor-pointer"
            >
              <i className="fa-solid fa-key ae-icon-polished" />
              Owner Recovery (Forgot Code?)
            </button>
          )}

        <button
          type="button"
          onClick={clearDeviceMemory}
          className="text-xs font-medium text-[var(--ae-text-muted)] hover:text-[var(--ae-text)] inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-full ml-auto cursor-pointer"
        >
          <i className="fa-solid fa-rotate-left ae-icon-polished" />
          Clear Local Memory
        </button>
      </div>
    </section>
  );
};
export default LoginView;
