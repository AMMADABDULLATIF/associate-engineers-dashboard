import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';

export const Header: React.FC = React.memo(() => {
  const {
    theme,
    toggleTheme,
    syncStatus,
    canInstallPWA,
    installPWA,
    activeSite,
    authRole,
    isCloudMode,
    resetCurrentSiteCode,
    logout,
  } = useApp();

  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [newSiteCode, setNewSiteCode] = useState('');
  const [showNewCode, setShowNewCode] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [savingCode, setSavingCode] = useState(false);

  const canManageSiteCode =
    Boolean(activeSite && isCloudMode) &&
    (authRole === 'master' || authRole === 'owner');

  const isSyncing = syncStatus.state === 'syncing';
  const isCloudOk = syncStatus.state === 'cloud';

  const badgeStyleClass = isSyncing
    ? 'bg-[var(--ae-coral-soft)] text-[var(--ae-coral-text)] border border-[rgba(239,100,65,0.22)]'
    : isCloudOk
    ? 'bg-[var(--ae-mint-soft)] text-[var(--ae-mint)] border border-[rgba(22,163,74,0.22)]'
    : 'bg-[var(--ae-amber-soft)] text-[var(--ae-amber)] border border-[rgba(180,83,9,0.2)]';

  const dotClass = isSyncing
    ? 'w-2 h-2 rounded-full bg-[var(--ae-coral)] ae-dot-blink shadow-[0_0_6px_rgba(239,100,65,0.65)]'
    : isCloudOk
    ? 'w-2 h-2 rounded-full bg-[#22c55e] ae-dot-blink shadow-[0_0_6px_rgba(34,197,94,0.65)]'
    : 'w-2 h-2 rounded-full bg-[#f59e0b] ae-dot-blink shadow-[0_0_6px_rgba(245,158,11,0.65)]';

  const iconClass = isSyncing
    ? 'fa-solid fa-arrows-rotate fa-spin ae-icon-polished'
    : isCloudOk
    ? 'fa-solid fa-cloud ae-icon-polished'
    : 'fa-solid fa-hard-drive ae-icon-polished';

  const openSecurityModal = () => {
    setNewSiteCode('');
    setShowNewCode(false);
    setModalError(null);
    setSecurityModalOpen(true);
  };

  const closeSecurityModal = () => {
    if (savingCode) return;
    setSecurityModalOpen(false);
    setModalError(null);
    setNewSiteCode('');
  };

  const handleSaveSiteCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setSavingCode(true);
    try {
      const err = await resetCurrentSiteCode(newSiteCode);
      if (err) {
        setModalError(err);
      } else {
        setSecurityModalOpen(false);
        setNewSiteCode('');
      }
    } finally {
      setSavingCode(false);
    }
  };

  return (
    <>
      <header className="ae-top-header sticky top-0 z-40 no-print">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 py-2.5 sm:py-3 flex flex-wrap justify-between items-center gap-2.5">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center shrink-0 shadow-[var(--ae-shadow-coral)]"
              style={{
                background: 'linear-gradient(135deg, #ef6441 0%, #f58b6e 100%)',
              }}
              aria-label="Associate Engineers logo"
            >
              <svg
                viewBox="0 0 52 52"
                className="w-6 h-6"
                role="img"
                aria-label="AE monogram"
              >
                <path
                  d="M26 4 46 15.5v21L26 48 6 36.5v-21Z"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="2.8"
                  strokeLinejoin="round"
                />
                <path
                  fillRule="evenodd"
                  d="M12.5 33 17.6 19h2.9l5 14h-3.1l-1-2.9h-4.7l-1 2.9Zm6.6-10.5-1.5 4.8h3Z"
                  fill="#ffffff"
                />
                <path
                  d="M28 19h10.8v2.8h-7.8v2.8h6.4v2.8h-6.4v2.8h7.8V33H28Z"
                  fill="#ffffff"
                />
              </svg>
            </div>

            <div className="min-w-0">
              <h1 className="font-bold text-[13px] sm:text-[15px] tracking-tight text-[var(--ae-text)] truncate">
                ASSOCIATE ENGINEERS
              </h1>
              <p className="text-[10px] sm:text-[11px] text-[var(--ae-coral-text)] font-semibold tracking-wide truncate">
                Project Execution &amp; Control Hub
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap justify-end">
            <button
              type="button"
              id="theme-toggle-btn"
              onClick={toggleTheme}
              title={
                theme === 'light'
                  ? 'Switch to Dark Mode'
                  : 'Switch to Light Mode'
              }
              aria-label="Toggle Light or Dark Mode"
              aria-pressed={theme === 'light'}
              className="ae-btn-white !min-h-[34px] !h-[34px] !px-3 text-[11.5px]"
            >
              <i
                id="theme-toggle-icon"
                className={`fa-solid ${
                  theme === 'light' ? 'fa-moon text-[var(--ae-lavender-text)]' : 'fa-sun text-[var(--ae-coral)]'
                } ae-icon-polished`}
              />
              <span id="theme-toggle-label" className="hidden sm:inline">
                {theme === 'light' ? 'Dark' : 'Light'}
              </span>
            </button>

            <div
              id="cloud-sync-badge"
              className={`${badgeStyleClass} h-[34px] px-3 rounded-full text-[11.5px] font-semibold inline-flex items-center gap-1.5`}
            >
              <span id="sync-status-dot" className={dotClass} />
              <i id="sync-status-icon" className={iconClass} />
              <span id="sync-status-text" className="hidden md:inline whitespace-nowrap">
                {syncStatus.text}
              </span>
            </div>

            <button
              type="button"
              id="pwa-install-btn"
              onClick={installPWA}
              className={`${
                canInstallPWA ? 'inline-flex' : 'hidden'
              } ae-btn-coral !min-h-[34px] !h-[34px] !px-3.5 text-[11.5px]`}
            >
              <i className="fa-solid fa-download ae-icon-polished" />
              <span>Install App</span>
            </button>

            {activeSite && (
              <div
                id="header-user-section"
                className="flex items-center gap-1.5 sm:gap-2"
              >
                <div className="h-[34px] px-3 rounded-full bg-[var(--ae-surface-solid)] border border-[var(--ae-border-strong)] shadow-[var(--ae-shadow-sm)] text-[12px] inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[var(--ae-coral)] hidden sm:inline-block" />
                  <span className="text-[var(--ae-text-muted)] hidden sm:inline">
                    Site:
                  </span>
                  <strong
                    id="active-site-display"
                    className="text-[var(--ae-text)] font-semibold max-w-[105px] sm:max-w-[180px] truncate"
                  >
                    {activeSite.name}
                  </strong>
                </div>

                {canManageSiteCode && (
                  <button
                    type="button"
                    id="header-site-code-btn"
                    onClick={openSecurityModal}
                    title="Reset Supervisor Site Access Code"
                    className="ae-btn-white !min-h-[34px] !h-[34px] !px-3 text-[11.5px]"
                  >
                    <i className="fa-solid fa-key text-[var(--ae-coral)] ae-icon-polished" />
                    <span className="hidden sm:inline">Site Code</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={logout}
                  title="Logout"
                  className="ae-btn-rose !min-h-[34px] !h-[34px] !px-3 text-[11.5px]"
                >
                  <i className="fa-solid fa-right-from-bracket ae-icon-polished" />
                  <span className="hidden sm:inline">Logout</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {securityModalOpen && activeSite && (
        <div
          id="site-security-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="site-security-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeSecurityModal();
          }}
        >
          <div className="ae-flow-card w-full max-w-md p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-full bg-[var(--ae-coral-soft)] text-[var(--ae-coral)] flex items-center justify-center shrink-0">
                  <i className="fa-solid fa-key ae-icon-polished" />
                </span>
                <div>
                  <h3
                    id="site-security-modal-title"
                    className="text-base sm:text-lg font-bold text-[var(--ae-text)]"
                  >
                    Reset Site Access Code
                  </h3>
                  <p className="text-xs text-[var(--ae-text-muted)] mt-0.5">
                    Site:{' '}
                    <strong className="text-[var(--ae-coral-text)]">
                      {activeSite.name}
                    </strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeSecurityModal}
                aria-label="Close modal"
                className="ae-icon-circle-btn"
              >
                <i className="fa-solid fa-xmark" />
              </button>
            </div>

            <div className="rounded-2xl border border-[rgba(239,100,65,0.2)] bg-[var(--ae-coral-soft)] p-3.5 text-xs text-[var(--ae-text)] mb-4 leading-relaxed">
              Updating this code immediately revokes the previous supervisor code
              and logs out old supervisor sessions on this site.
            </div>

            {modalError && (
              <div className="mb-3 text-xs text-[var(--ae-rose)] bg-[var(--ae-rose-soft)] border border-[rgba(225,29,72,0.22)] p-3 rounded-2xl flex items-start gap-2">
                <i className="fa-solid fa-circle-exclamation mt-0.5 ae-icon-polished" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveSiteCode} className="space-y-4">
              <div>
                <label
                  htmlFor="modal-new-site-code"
                  className="ae-field-label"
                >
                  New Site Access Code (Min 4 Chars)
                </label>
                <div className="ae-code-input-wrap relative">
                  <input
                    type="text"
                    id="modal-new-site-code"
                    name="ae_site_pin_reset"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    data-lpignore="true"
                    data-1p-ignore="true"
                    required
                    minLength={4}
                    autoFocus
                    value={newSiteCode}
                    onChange={(e) => setNewSiteCode(e.target.value)}
                    placeholder="Enter new Site Access Code"
                    className={`ae-input pr-11${
                      showNewCode ? '' : ' ae-masked-code'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewCode((v) => !v)}
                    aria-label={showNewCode ? 'Hide code' : 'Show code'}
                    className="ae-eye-toggle-btn"
                  >
                    <i
                      className={`fa-solid ${
                        showNewCode ? 'fa-eye-slash' : 'fa-eye'
                      } ae-icon-polished`}
                    />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeSecurityModal}
                  className="ae-btn-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCode}
                  className="ae-btn-ink"
                >
                  <i className="fa-solid fa-shield-check ae-icon-polished" />
                  <span>{savingCode ? 'Updating...' : 'Update Site Code'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
});
Header.displayName = 'Header';
