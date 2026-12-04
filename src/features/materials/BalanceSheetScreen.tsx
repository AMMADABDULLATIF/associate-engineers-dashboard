import React, { useMemo, useState } from 'react';
import { DateInput } from '../../components/common/DateInput';
import { Pagination } from '../../components/common/Pagination';
import { PAGE_SIZES, SITE_STORAGE_CATEGORIES } from '../../constants/defaults';
import { useApp } from '../../context/AppContext';
import { useDebounce } from '../../hooks/useDebounce';
import { usePagination } from '../../hooks/usePagination';
import type { MaterialEntry } from '../../types';

interface BalanceSheetScreenProps {
  onBack: () => void;
  onAddNew: () => void;
  onEdit: (entry: MaterialEntry) => void;
}

export const BalanceSheetScreen: React.FC<BalanceSheetScreenProps> = ({
  onBack,
  onAddNew,
  onEdit,
}) => {
  const { materials, activeSite, deleteMaterialEntry } = useApp();

  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('');

  const debouncedSearch = useDebounce(search, 180);

  const suppliers = useMemo(() => {
    const set = new Set<string>();
    materials.forEach((m) => {
      if (m.supplier && m.supplier.trim()) {
        set.add(m.supplier.trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [materials]);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return materials.filter((m) => {
      if (dateFilter && m.date !== dateFilter) return false;
      if (categoryFilter && (m.category || '') !== categoryFilter) return false;
      if (supplierFilter && (m.supplier || '') !== supplierFilter) return false;
      if (q) {
        const hay = `${m.materialName || ''} ${m.category || ''} ${
          m.supplier || ''
        } ${m.note || ''} ${m.unit || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [materials, debouncedSearch, dateFilter, categoryFilter, supplierFilter]);

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    totalItems,
    startIndex,
    endIndex,
    paginatedItems,
  } = usePagination(filtered, PAGE_SIZES.BALANCE_SHEET, [
    debouncedSearch,
    dateFilter,
    categoryFilter,
    supplierFilter,
  ]);

  const clearFilters = () => {
    setSearch('');
    setDateFilter('');
    setCategoryFilter('');
    setSupplierFilter('');
  };

  return (
    <section
      id="material-balance-screen"
      className="space-y-5"
      aria-labelledby="balance-sheet-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onBack} className="ae-btn-white">
          <i className="fa-solid fa-arrow-left text-[var(--ae-coral)] ae-icon-polished" />
          <span>Back to Site Store</span>
        </button>
        <button type="button" onClick={onAddNew} className="ae-btn-ink">
          <i className="fa-solid fa-plus ae-icon-polished" />
          <span>Add Material</span>
        </button>
      </div>

      <div className="ae-flow-card p-5 sm:p-6 flex items-center gap-4">
        <div className="w-12 h-12 rounded-full bg-[var(--ae-coral-soft)] text-[var(--ae-coral)] flex items-center justify-center shrink-0">
          <i className="fa-solid fa-table-list text-lg ae-icon-polished" />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-[var(--ae-coral-text)] uppercase tracking-wider">
            Site Store Ledger
          </p>
          <h2
            id="balance-sheet-title"
            className="text-lg sm:text-xl font-bold text-[var(--ae-text)] mt-0.5"
          >
            Balance Sheet
          </h2>
          <p
            id="balance-sheet-site-subtitle"
            className="text-xs text-[var(--ae-text-muted)] mt-0.5"
          >
            {activeSite
              ? `Comprehensive ledger of material inwards, consumption, and store balances for ${activeSite.name}.`
              : 'Comprehensive ledger of material inwards, consumption, and store balances.'}
          </p>
        </div>
      </div>

      <div className="ae-flow-card p-5 sm:p-6 space-y-5">
        {/* Responsive Filter & Search Toolbar */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-4 border-b border-[var(--ae-border)]">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 flex-1">
            <div className="ae-search-wrap">
              <i className="fa-solid fa-magnifying-glass ae-icon-polished" />
              <input
                type="text"
                id="bs-search-input"
                placeholder="Search..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="ae-search-input"
              />
            </div>

            <DateInput
              id="bs-filter-date"
              value={dateFilter}
              onChange={setDateFilter}
              placeholder="Filter by date"
              title="Filter by date"
              className="ae-input !min-h-[38px] !rounded-full !text-xs"
            />

            <select
              id="bs-filter-category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="ae-input !min-h-[38px] !h-[38px] !py-0 !rounded-full !text-xs"
            >
              <option value="">All Categories</option>
              {SITE_STORAGE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              id="bs-filter-supplier"
              value={supplierFilter}
              onChange={(e) => setSupplierFilter(e.target.value)}
              className="ae-input !min-h-[38px] !h-[38px] !py-0 !rounded-full !text-xs"
            >
              <option value="">All Suppliers</option>
              {suppliers.map((sup) => (
                <option key={sup} value={sup}>
                  {sup}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={clearFilters}
            className="ae-btn-white !min-h-[38px] shrink-0 whitespace-nowrap"
          >
            <i className="fa-solid fa-rotate-left text-[var(--ae-coral)] ae-icon-polished" />
            <span>Clear Filters</span>
          </button>
        </div>

        {paginatedItems.length === 0 ? (
          <div
            id="bs-empty-state"
            className="ae-sub-card py-12 px-4 text-center text-[var(--ae-text-muted)]"
          >
            <i className="fa-solid fa-table-list text-3xl mb-2.5 block opacity-60 ae-icon-polished" />
            <p className="text-sm font-semibold text-[var(--ae-text)]">
              No material ledger records match your search or filter.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table View */}
            <div className="ae-table-wrap custom-scrollbar hidden md:block">
              <table className="ae-table min-w-[780px]">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Category</th>
                    <th>Material Name</th>
                    <th className="text-right">Opening Qty</th>
                    <th className="text-right !text-[var(--ae-mint)]">
                      Received (+In)
                    </th>
                    <th className="text-right !text-[var(--ae-coral-text)]">
                      Used (-Out)
                    </th>
                    <th className="text-right">Total Balance</th>
                    <th className="text-center">Unit</th>
                    <th>Supplier</th>
                    <th className="text-center">Alert</th>
                    <th className="text-center">Actions</th>
                  </tr>
                </thead>
                <tbody id="bs-tbody">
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
                      <tr key={m.id}>
                        <td className="whitespace-nowrap tabular-nums">
                          {m.date}
                        </td>
                        <td className="whitespace-nowrap">
                          <span className="ae-tag ae-tag-lavender-soft">
                            {m.category || 'General'}
                          </span>
                        </td>
                        <td className="font-semibold text-[var(--ae-text)]">
                          <div>{m.materialName}</div>
                          {m.note && (
                            <div className="text-[11px] text-[var(--ae-text-muted)] italic font-normal mt-0.5">
                              {m.note}
                            </div>
                          )}
                        </td>
                        <td className="text-right tabular-nums">{opening}</td>
                        <td className="text-right text-[var(--ae-mint)] font-semibold tabular-nums">
                          +{received}
                        </td>
                        <td className="text-right text-[var(--ae-coral-text)] font-semibold tabular-nums">
                          -{used}
                        </td>
                        <td className="text-right font-bold text-[var(--ae-text)] tabular-nums">
                          {bal}
                        </td>
                        <td className="text-center text-[var(--ae-text-muted)]">
                          {m.unit || 'Units'}
                        </td>
                        <td className="text-[var(--ae-text-muted)]">
                          {m.supplier || '—'}
                        </td>
                        <td className="text-center">
                          {isLow ? (
                            <span className="ae-tag ae-tag-rose">
                              Low (&lt; {minLimit})
                            </span>
                          ) : (
                            <span className="ae-tag ae-tag-mint">In Stock</span>
                          )}
                        </td>
                        <td className="text-center">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onEdit(m)}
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
            <div
              id="bs-mobile-cards"
              className="md:hidden rounded-2xl border border-[var(--ae-border)] bg-[var(--ae-surface-solid)] divide-y divide-[var(--ae-border)] overflow-hidden"
            >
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
                          <span className="ae-tag ae-tag-neutral tabular-nums">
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
                            <span className="ae-tag ae-tag-mint">In Stock</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onEdit(m)}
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

                    <div className="grid grid-cols-4 gap-2 bg-[var(--ae-surface-soft)] border border-[var(--ae-border)] rounded-xl p-2.5 text-center">
                      <div>
                        <span className="text-[10px] text-[var(--ae-text-muted)] block">
                          Opening
                        </span>
                        <span className="text-xs font-bold text-[var(--ae-text)] tabular-nums">
                          {opening}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--ae-text-muted)] block">
                          In (+Rec)
                        </span>
                        <span className="text-xs font-bold text-[var(--ae-mint)] tabular-nums">
                          +{received}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--ae-text-muted)] block">
                          Out (-Used)
                        </span>
                        <span className="text-xs font-bold text-[var(--ae-coral-text)] tabular-nums">
                          -{used}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--ae-text-muted)] block">
                          Balance
                        </span>
                        <span className="text-xs font-bold text-[var(--ae-text)] tabular-nums">
                          {bal} {m.unit || 'Units'}
                        </span>
                      </div>
                    </div>

                    <div className="text-xs text-[var(--ae-text-muted)] space-y-1 pt-2 border-t border-[var(--ae-border)]">
                      <div>
                        Supplier:{' '}
                        <strong className="text-[var(--ae-text)] font-semibold">
                          {m.supplier || 'N/A'}
                        </strong>
                      </div>
                      {m.note && (
                        <p className="text-[11px] italic">{m.note}</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={totalItems}
              startIndex={startIndex}
              endIndex={endIndex}
              itemLabel="ledger entries"
              onPageChange={setCurrentPage}
            />
          </>
        )}
      </div>
    </section>
  );
};
