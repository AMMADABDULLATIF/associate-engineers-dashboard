import React, { useMemo, useState } from 'react';
import { Pagination } from '../../components/common/Pagination';
import { PAGE_SIZES, SITE_STORAGE_CATEGORIES } from '../../constants/defaults';
import { useApp } from '../../context/AppContext';
import { useDebounce } from '../../hooks/useDebounce';
import { usePagination } from '../../hooks/usePagination';
import { getCumulativeMaterialStats } from '../../services/storage';
import type { MaterialEntry } from '../../types';
import { BalanceSheetScreen } from './BalanceSheetScreen';
import { MaterialEditor } from './MaterialEditor';

type MaterialsSubView = 'main' | 'editor' | 'balance';

export const MaterialsTab: React.FC = () => {
  const { materials, deleteMaterialEntry } = useApp();

  const [subView, setSubView] = useState<MaterialsSubView>('main');
  const [editingEntry, setEditingEntry] = useState<MaterialEntry | null>(null);
  const [returnTo, setReturnTo] = useState<'main' | 'balance'>('main');

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const debouncedSearch = useDebounce(search, 180);

  const cumulativeStats = useMemo(
    () => getCumulativeMaterialStats(materials),
    [materials]
  );

  const kpis = useMemo(() => {
    const totalReceived =
      Math.round(
        materials.reduce((acc, m) => acc + (Number(m.receivedQty) || 0), 0) *
          100
      ) / 100;
    const totalUsed =
      Math.round(
        materials.reduce((acc, m) => acc + (Number(m.usedQty) || 0), 0) * 100
      ) / 100;
    const lowStockItems = cumulativeStats.filter((s) => s.isLowStock);
    return {
      uniqueTypes: cumulativeStats.length,
      totalReceived,
      totalUsed,
      lowStockItems,
    };
  }, [materials, cumulativeStats]);

  const filteredMaterials = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return materials.filter((m) => {
      if (categoryFilter && (m.category || '') !== categoryFilter) {
        return false;
      }
      if (q) {
        const hay = `${m.materialName || ''} ${m.category || ''} ${
          m.supplier || ''
        } ${m.note || ''} ${m.unit || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [materials, debouncedSearch, categoryFilter]);

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    totalItems,
    startIndex,
    endIndex,
    paginatedItems,
  } = usePagination(filteredMaterials, PAGE_SIZES.MATERIALS, [
    debouncedSearch,
    categoryFilter,
  ]);

  const openEditor = (
    entry: MaterialEntry | null,
    origin: 'main' | 'balance'
  ) => {
    setEditingEntry(entry);
    setReturnTo(origin);
    setSubView('editor');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  if (subView === 'editor') {
    return (
      <div id="tab-content-materials" className="space-y-6">
        <MaterialEditor
          entry={editingEntry}
          returnTo={returnTo}
          onClose={() => {
            setSubView(returnTo);
            setEditingEntry(null);
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
        />
      </div>
    );
  }

  if (subView === 'balance') {
    return (
      <div id="tab-content-materials" className="space-y-6">
        <BalanceSheetScreen
          onBack={() => {
            setSubView('main');
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
          onAddNew={() => openEditor(null, 'balance')}
          onEdit={(entry) => openEditor(entry, 'balance')}
        />
      </div>
    );
  }

  const hasLowAlerts = kpis.lowStockItems.length > 0;

  return (
    <div id="tab-content-materials" className="space-y-5">
      <div id="materials-main-view" className="space-y-5">
        {/* Hero Header & KPI Overview */}
        <div className="ae-flow-card p-5 sm:p-6">
          <div
            id="mat-hero-header"
            className="flex flex-col lg:flex-row lg:items-center justify-between gap-4"
          >
            <div id="mat-hero-brand" className="flex items-center gap-3.5 min-w-0">
              <div
                id="mat-hero-badge"
                className="w-11 h-11 rounded-full bg-[var(--ae-coral-soft)] text-[var(--ae-coral)] flex items-center justify-center shrink-0"
              >
                <i className="fa-solid fa-boxes-stacked text-base ae-icon-polished" />
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-[var(--ae-text)] text-base sm:text-lg leading-snug">
                  Site Store &amp; Materials Management
                </h3>
                <p className="text-xs text-[var(--ae-text-muted)] mt-0.5">
                  Manage site inventory, inward deliveries, site usage, and live
                  stock balances
                </p>
              </div>
            </div>

            <div
              id="mat-hero-actions"
              className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 shrink-0"
            >
              <button
                type="button"
                onClick={() => openEditor(null, 'main')}
                className="ae-btn-ink w-full sm:w-auto"
              >
                <i className="fa-solid fa-plus ae-icon-polished" />
                <span>Add Material</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSubView('balance');
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }}
                className="ae-btn-white w-full sm:w-auto"
              >
                <i className="fa-solid fa-table-list text-[var(--ae-coral)] ae-icon-polished" />
                <span>Balance Sheet</span>
              </button>
            </div>
          </div>

          {/* 4 Stock Summary Metrics Cards */}
          <div
            id="mat-kpi-grid"
            className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5"
          >
            <div className="ae-sub-card p-4 flex flex-col justify-between">
              <div className="text-xs text-[var(--ae-text-muted)] font-medium">
                Total Materials
              </div>
              <div
                id="mat-stat-total-types"
                className="text-2xl font-bold text-[var(--ae-text)] mt-1 tabular-nums"
              >
                {kpis.uniqueTypes}
              </div>
              <div className="text-[11px] text-[var(--ae-text-muted)] font-medium">
                Unique types
              </div>
            </div>

            <div className="ae-sub-card p-4 flex flex-col justify-between">
              <div className="text-xs text-[var(--ae-text-muted)] font-medium">
                Total Received
              </div>
              <div
                id="mat-stat-total-received"
                className="text-2xl font-bold text-[var(--ae-mint)] mt-1 tabular-nums"
              >
                {kpis.totalReceived}
              </div>
              <div className="text-[11px] text-[var(--ae-mint)] font-medium">
                Incoming qty (+In)
              </div>
            </div>

            <div className="ae-sub-card p-4 flex flex-col justify-between">
              <div className="text-xs text-[var(--ae-text-muted)] font-medium">
                Total Used
              </div>
              <div
                id="mat-stat-total-used"
                className="text-2xl font-bold text-[var(--ae-coral-text)] mt-1 tabular-nums"
              >
                {kpis.totalUsed}
              </div>
              <div className="text-[11px] text-[var(--ae-coral-text)] font-medium">
                Site usage (-Out)
              </div>
            </div>

            <div
              id="mat-stat-alert-card"
              className={`ae-sub-card p-4 flex flex-col justify-between ${
                hasLowAlerts
                  ? '!bg-[var(--ae-rose-soft)] !border-[rgba(225,29,72,0.24)] dark:!bg-[#201d3b] dark:!border-[rgba(167,139,250,0.34)]'
                  : ''
              }`}
            >
              <div className="text-xs text-[var(--ae-text-muted)] font-medium">
                Low Stock Alerts
              </div>
              <div
                id="mat-stat-low-alerts"
                className={`text-2xl font-bold mt-1 tabular-nums ${
                  hasLowAlerts
                    ? 'text-[var(--ae-rose)] dark:text-[#a5b4fc]'
                    : 'text-[var(--ae-text)]'
                }`}
              >
                {kpis.lowStockItems.length}
              </div>
              <div
                id="mat-stat-alert-sub"
                className={`text-[11px] font-medium ${
                  hasLowAlerts
                    ? 'text-[var(--ae-rose)] dark:text-[#cbd5e1]'
                    : 'text-[var(--ae-mint)]'
                }`}
              >
                {hasLowAlerts
                  ? `${kpis.lowStockItems.length} item(s) below limit`
                  : 'All stock safe'}
              </div>
            </div>
          </div>
        </div>

        {/* Low Stock Alert Banner */}
        {hasLowAlerts && (
          <div
            id="mat-low-stock-banner"
            className="ae-flow-card p-5 !bg-[var(--ae-rose-soft)] !border-[rgba(225,29,72,0.22)] dark:!bg-[#171928] dark:!border-[rgba(167,139,250,0.28)]"
          >
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-full bg-[var(--ae-surface-solid)] text-[var(--ae-rose)] dark:!bg-[rgba(167,139,250,0.16)] dark:!text-[#e0e7ff] flex items-center justify-center shrink-0">
                <i className="fa-solid fa-triangle-exclamation ae-icon-polished" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="font-bold text-[var(--ae-rose)] dark:text-[#f4f4f5] text-sm sm:text-base">
                    Critical Low Stock Warning
                  </h4>
                  <span
                    id="mat-low-stock-count-badge"
                    className="ae-tag !bg-[var(--ae-rose)] !text-white dark:!bg-[rgba(167,139,250,0.18)] dark:!text-[#f4f4f5] dark:border dark:border-[rgba(196,181,253,0.24)]"
                  >
                    {kpis.lowStockItems.length}{' '}
                    {kpis.lowStockItems.length === 1 ? 'Item' : 'Items'}
                  </span>
                </div>
                <p className="text-xs text-[var(--ae-text-muted)] dark:text-[#ff8a6b] mt-1">
                  The following construction materials have dropped below their
                  minimum safety alert limit:
                </p>
                <div
                  id="mat-low-stock-chips"
                  className="flex flex-wrap gap-2 mt-2.5"
                >
                  {kpis.lowStockItems.map((item) => (
                    <span
                      key={item.key}
                      className="px-3 py-1.5 rounded-lg bg-[var(--ae-surface-solid)] border border-[rgba(225,29,72,0.2)] text-[11.5px] font-semibold text-[var(--ae-rose)] dark:!bg-[#1d1c36] dark:!border-[rgba(167,139,250,0.42)] dark:!text-[#f4f4f5]"
                    >
                      {item.materialName}:{' '}
                      <strong className="tabular-nums">
                        {item.currentBalance} {item.unit}
                      </strong>{' '}
                      (Min: {item.minAlertLimit})
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Recent Material Log Entries — List View */}
        <div className="ae-flow-card p-5 sm:p-6">
          <div
            id="mat-recent-header"
            className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 mb-5 border-b border-[var(--ae-border)]"
          >
            <div>
              <h3 className="font-bold text-[var(--ae-text)] text-base flex items-center gap-2">
                <span>Recent Material Log Entries</span>
                <span className="ae-count-badge">
                  {filteredMaterials.length}
                </span>
              </h3>
              <p className="text-xs text-[var(--ae-text-muted)] mt-0.5">
                Latest site store deliveries, consumption records, and balance
                snapshots
              </p>
            </div>

            <div
              id="mat-recent-controls"
              className="flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0"
            >
              <div className="ae-search-wrap sm:w-52 shrink-0">
                <i className="fa-solid fa-magnifying-glass ae-icon-polished" />
                <input
                  type="text"
                  id="mat-search-input"
                  placeholder="Search..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="ae-search-input"
                />
              </div>

              <div
                id="mat-filter-pair"
                className="flex items-center gap-2 shrink-0"
              >
                <select
                  id="mat-category-filter"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="ae-input !min-h-[38px] !h-[38px] !py-0 !rounded-full !text-xs w-full sm:w-48 shrink-0"
                >
                  <option value="">All Categories</option>
                  {SITE_STORAGE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div id="materials-recent-list">
            {paginatedItems.length === 0 ? (
              <div className="ae-sub-card py-10 px-4 text-center text-[var(--ae-text-muted)]">
                <i className="fa-solid fa-boxes-stacked text-3xl mb-3 opacity-60 ae-icon-polished" />
                <p className="font-semibold text-sm text-[var(--ae-text)]">
                  {materials.length === 0
                    ? 'No material entries recorded yet.'
                    : 'No material entries match your search or category filter.'}
                </p>
                <p className="text-xs mt-1">
                  {materials.length === 0
                    ? 'Click "Add Material" above to record your first delivery or usage.'
                    : 'Try clearing the search query or selecting All Categories.'}
                </p>
              </div>
            ) : (
              <>
                {/* Desktop List Table */}
                <div className="ae-table-wrap custom-scrollbar hidden md:block">
                  <table className="ae-table min-w-[780px]">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Material Name</th>
                        <th>Category</th>
                        <th className="text-right">Opening</th>
                        <th className="text-right !text-[var(--ae-mint)]">
                          In (+Rec)
                        </th>
                        <th className="text-right !text-[var(--ae-coral-text)]">
                          Out (-Used)
                        </th>
                        <th className="text-right">Balance</th>
                        <th>Supplier</th>
                        <th className="text-center">Status</th>
                        <th className="text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedItems.map((m) => {
                        const opening = Number(m.openingStock) || 0;
                        const received = Number(m.receivedQty) || 0;
                        const used = Number(m.usedQty) || 0;
                        const bal =
                          m.balance !== undefined
                            ? Number(m.balance) || 0
                            : Math.round((opening + received - used) * 100) /
                              100;
                        const minLimit = Number(m.minAlertLimit) || 0;
                        const isLow = minLimit > 0 && bal < minLimit;

                        return (
                          <tr key={m.id}>
                            <td className="whitespace-nowrap tabular-nums text-[var(--ae-text-muted)]">
                              {m.date}
                            </td>
                            <td className="font-semibold text-[var(--ae-text)]">
                              <div>{m.materialName}</div>
                              {m.note && (
                                <div className="text-[11px] text-[var(--ae-text-muted)] italic font-normal mt-0.5">
                                  {m.note}
                                </div>
                              )}
                            </td>
                            <td className="whitespace-nowrap">
                              <span className="ae-tag ae-tag-lavender-soft">
                                {m.category || 'General'}
                              </span>
                            </td>
                            <td className="text-right tabular-nums">
                              {opening}
                            </td>
                            <td className="text-right font-semibold text-[var(--ae-mint)] tabular-nums">
                              +{received}
                            </td>
                            <td className="text-right font-semibold text-[var(--ae-coral-text)] tabular-nums">
                              -{used}
                            </td>
                            <td className="text-right font-bold text-[var(--ae-text)] tabular-nums whitespace-nowrap">
                              {bal} {m.unit || 'Units'}
                            </td>
                            <td className="text-[var(--ae-text-muted)]">
                              {m.supplier || 'N/A'}
                            </td>
                            <td className="text-center">
                              {isLow ? (
                                <span className="ae-tag ae-tag-rose">
                                  Low (&lt; {minLimit})
                                </span>
                              ) : (
                                <span className="ae-tag ae-tag-mint">
                                  In Stock
                                </span>
                              )}
                            </td>
                            <td className="text-center">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditor(m, 'main')}
                                  className="ae-icon-circle-btn ae-btn-edit !w-8 !h-8"
                                  title="Edit Material"
                                >
                                  <i className="fa-solid fa-pen-to-square text-xs ae-icon-polished" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteMaterialEntry(m.id)}
                                  className="ae-icon-circle-btn ae-btn-delete !w-8 !h-8 hover:!text-[var(--ae-rose)]"
                                  title="Delete Material"
                                >
                                  <i className="fa-solid fa-trash-can text-xs ae-icon-polished" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Compact List View */}
                <div className="md:hidden rounded-2xl border border-[var(--ae-border)] bg-[var(--ae-surface-solid)] divide-y divide-[var(--ae-border)] overflow-hidden">
                  {paginatedItems.map((m) => {
                    const opening = Number(m.openingStock) || 0;
                    const received = Number(m.receivedQty) || 0;
                    const used = Number(m.usedQty) || 0;
                    const bal =
                      m.balance !== undefined
                        ? Number(m.balance) || 0
                        : Math.round((opening + received - used) * 100) / 100;
                    const minLimit = Number(m.minAlertLimit) || 0;
                    const isLow = minLimit > 0 && bal < minLimit;

                    return (
                      <div key={m.id} className="p-3.5 space-y-2">
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="min-w-0">
                            <h4 className="font-bold text-[var(--ae-text)] text-sm truncate">
                              {m.materialName}
                            </h4>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px]">
                              <span className="text-[var(--ae-text-muted)] tabular-nums">
                                {m.date}
                              </span>
                              <span className="ae-tag ae-tag-lavender-soft">
                                {m.category || 'General'}
                              </span>
                              {isLow ? (
                                <span className="ae-tag ae-tag-rose">
                                  Low (&lt; {minLimit})
                                </span>
                              ) : (
                                <span className="ae-tag ae-tag-mint">
                                  In Stock
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditor(m, 'main')}
                              className="ae-icon-circle-btn ae-btn-edit !w-8 !h-8"
                              title="Edit Material"
                            >
                              <i className="fa-solid fa-pen-to-square text-xs ae-icon-polished" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteMaterialEntry(m.id)}
                              className="ae-icon-circle-btn ae-btn-delete !w-8 !h-8 hover:!text-[var(--ae-rose)]"
                              title="Delete Material"
                            >
                              <i className="fa-solid fa-trash-can text-xs ae-icon-polished" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
                          <span className="text-[var(--ae-text-muted)]">
                            Open: <strong className="text-[var(--ae-text)]">{opening}</strong>
                          </span>
                          <span className="text-[var(--ae-mint)] font-semibold">
                            +{received} In
                          </span>
                          <span className="text-[var(--ae-coral-text)] font-semibold">
                            -{used} Out
                          </span>
                          <span className="font-bold text-[var(--ae-text)] ml-auto">
                            Bal: {bal} {m.unit || 'Units'}
                          </span>
                        </div>

                        <div className="text-[11px] text-[var(--ae-text-muted)]">
                          Supplier:{' '}
                          <strong className="text-[var(--ae-text)] font-medium">
                            {m.supplier || 'N/A'}
                          </strong>
                          {m.note ? ` · ${m.note}` : ''}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={totalItems}
            startIndex={startIndex}
            endIndex={endIndex}
            itemLabel="material entries"
            onPageChange={setCurrentPage}
          />
        </div>
      </div>
    </div>
  );
};
export default MaterialsTab;
