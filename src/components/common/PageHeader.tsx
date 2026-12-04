import React from 'react';
import { useApp, useNavigation } from '../../context/AppContext';

export const PageHeader: React.FC = React.memo(() => {
  const { pageHeader } = useNavigation();
  const { activeSite } = useApp();

  const todayFormatted = new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const siteInitials = (activeSite?.name || 'AE')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'AE';

  return (
    <div className="saas-page-head no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-xs font-medium text-[var(--ae-text-muted)] mb-1">
          <span>Home</span>
          <i className="fa-solid fa-chevron-right text-[9px] opacity-70" />
          <span id="saas-breadcrumb" className="text-[var(--ae-text)] font-semibold">
            {pageHeader.title}
          </span>
        </div>
        <h2
          id="saas-page-title"
          className="text-2xl sm:text-[30px] font-bold tracking-tight text-[var(--ae-text)] leading-tight"
        >
          {pageHeader.title}
        </h2>
        <p
          id="saas-page-subtitle"
          className="text-xs sm:text-[13px] text-[var(--ae-text-muted)] mt-1"
        >
          {pageHeader.subtitle}
        </p>
      </div>

      <div className="flex items-center gap-2.5 shrink-0 self-start sm:self-center">
        <div className="hidden sm:inline-flex items-center gap-2 h-9 px-3.5 rounded-full bg-[var(--ae-surface-solid)] border border-[var(--ae-border-strong)] shadow-[var(--ae-shadow-sm)] text-xs font-semibold text-[var(--ae-text)]">
          <i className="fa-regular fa-calendar text-[var(--ae-coral)] ae-icon-polished" />
          <span id="saas-today-label">{todayFormatted}</span>
        </div>

        <div className="flex items-center -space-x-2">
          <div
            className="w-8 h-8 rounded-full border-2 border-[var(--ae-surface-solid)] flex items-center justify-center text-[11px] font-bold bg-[var(--ae-ink)] text-[var(--ae-ink-text)] shadow-sm"
            title={activeSite?.name || 'Site Workspace'}
          >
            {siteInitials}
          </div>
          <div
            className="w-8 h-8 rounded-full border-2 border-[var(--ae-surface-solid)] flex items-center justify-center text-[11px] font-bold text-white shadow-sm"
            style={{ background: '#ef6441' }}
            title="Associate Engineers"
          >
            AE
          </div>
        </div>
      </div>
    </div>
  );
});
PageHeader.displayName = 'PageHeader';
