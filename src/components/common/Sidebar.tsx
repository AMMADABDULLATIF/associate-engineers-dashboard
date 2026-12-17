import React from 'react';
import { useApp, useNavigation } from '../../context/AppContext';
import type { TabKey } from '../../types';

const NAV_ITEMS: Array<{
  tab: TabKey;
  label: string;
  icon: string;
}> = [
  { tab: 'entry', label: 'Daily Site Log', icon: 'fa-house' },
  { tab: 'history', label: 'Log Archive', icon: 'fa-clock-rotate-left' },
  { tab: 'machinery', label: 'Plant & Machinery', icon: 'fa-truck-monster' },
  { tab: 'milestones', label: 'Project Milestones', icon: 'fa-list-check' },
  { tab: 'analytics', label: 'Insights & Analytics', icon: 'fa-chart-pie' },
  { tab: 'materials', label: 'Site Store & Materials', icon: 'fa-boxes-stacked' },
  { tab: 'expenses', label: 'Site Cash & Kharch', icon: 'fa-wallet' },
];

export const Sidebar: React.FC = React.memo(() => {
  const { activeTab, switchTab, prefetchTab } = useNavigation();
  const { activeSite } = useApp();

  const siteInitials =
    (activeSite?.name || 'AE')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || 'AE';

  return (
    <aside
      id="saas-sidebar"
      className="saas-sidebar custom-scrollbar no-print"
      aria-label="Desktop workspace navigation"
    >
      {/* Top workspace profile / site avatar */}
      <div className="flex items-center gap-3 px-1.5 pb-3 border-b border-[var(--ae-border)] w-full shrink-0">
        <div
          className="w-11 h-11 rounded-full flex items-center justify-center font-bold text-xs text-white shrink-0 shadow-md border-2 border-[var(--ae-surface-solid)]"
          style={{
            background: 'linear-gradient(135deg, #27272a 0%, #ef6441 100%)',
          }}
          title={activeSite?.name || 'Associate Engineers'}
        >
          {siteInitials}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold text-[var(--ae-text)] truncate">
            {activeSite?.name || 'AE Worksite'}
          </div>
          <div className="text-[10.5px] font-medium text-[var(--ae-text-muted)] truncate">
            Project Control
          </div>
        </div>
      </div>

      {/* Navigation Rail (permanently expanded) */}
      <nav className="flex flex-col items-stretch gap-2 w-full py-1 flex-1">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.tab;
          return (
            <button
              key={item.tab}
              type="button"
              title={item.label}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`side-link transition-all duration-150 cursor-pointer flex items-center w-full px-3.5 py-2.5 rounded-full gap-3 text-left ${
                isActive
                  ? 'active bg-[var(--ae-coral)] text-white shadow-[var(--ae-shadow-coral)]'
                  : 'bg-[var(--ae-surface-solid)] text-[var(--ae-text-muted)] hover:text-[var(--ae-coral)] shadow-[var(--ae-shadow-sm)] border border-[var(--ae-border)]'
              }`}
              data-nav-tab={item.tab}
              onPointerDown={() => prefetchTab(item.tab)}
              onMouseEnter={() => prefetchTab(item.tab)}
              onClick={() => switchTab(item.tab)}
            >
              <i
                className={`fa-solid ${item.icon} text-[14.5px] ae-icon-polished ${
                  isActive ? 'text-white' : ''
                }`}
              />
              <span className="text-[12.5px] font-semibold truncate flex-1">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Live Cloud Status */}
      <div className="pt-2 flex items-center justify-start w-full shrink-0">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--ae-surface-solid)] border border-[var(--ae-border)] text-[11px] font-semibold text-[var(--ae-text-muted)]">
          <span className="w-2 h-2 rounded-full bg-[#22c55e]" />
          <span>Live Sync</span>
        </div>
      </div>
    </aside>
  );
});
Sidebar.displayName = 'Sidebar';
