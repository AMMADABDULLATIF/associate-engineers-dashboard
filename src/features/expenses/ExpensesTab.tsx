import React, { useMemo, useState } from 'react';
import { DateInput } from '../../components/common/DateInput';
import { Pagination } from '../../components/common/Pagination';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_MODES,
  PAGE_SIZES,
} from '../../constants/defaults';
import { useApp } from '../../context/AppContext';
import { useDebounce } from '../../hooks/useDebounce';
import { usePagination } from '../../hooks/usePagination';
import { getLocalTodayDate } from '../../services/storage';
import type { ExpenseRecord } from '../../types';
import { ExpenseDetailView } from './ExpenseDetailView';
import { ExpenseEditor } from './ExpenseEditor';

export const ExpensesTab: React.FC = () => {
  const { expenses, deleteExpenseEntry, openLightbox } = useApp();

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<ExpenseRecord | null>(null);
  const [viewingEntryId, setViewingEntryId] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [filterDate, setFilterDate] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [modeFilter, setModeFilter] = useState('');
  const debouncedSearch = useDebounce(search, 180);

  const todayDate = getLocalTodayDate();
  const currentMonthPrefix = todayDate.slice(0, 7);

  const ledgerExpenses = useMemo(
    () => expenses.filter((ex) => ex.recordType !== 'photo'),
    [expenses]
  );

  const kpis = useMemo(() => {
    let todayTotal = 0;
    let monthTotal = 0;
    let grandTotal = 0;

    ledgerExpenses.forEach((ex) => {
      const amt = Number(ex.amount) || 0;
      grandTotal += amt;
      if (ex.date === todayDate) {
        todayTotal += amt;
      }
      if (ex.date && ex.date.startsWith(currentMonthPrefix)) {
        monthTotal += amt;
      }
    });

    return {
      todayTotal: Math.round(todayTotal * 100) / 100,
      monthTotal: Math.round(monthTotal * 100) / 100,
      grandTotal: Math.round(grandTotal * 100) / 100,
      totalCount: ledgerExpenses.length,
    };
  }, [ledgerExpenses, todayDate, currentMonthPrefix]);

  const filteredExpenses = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    const list = ledgerExpenses.filter((ex) => {
      if (filterDate && ex.date !== filterDate) return false;
      if (categoryFilter && (ex.category || '') !== categoryFilter) {
        return false;
      }
      if (modeFilter && (ex.paymentMode || '') !== modeFilter) {
        return false;
      }
      if (q) {
        const hay = `${ex.title || ''} ${ex.category || ''} ${
          ex.paidBy || ''
        } ${ex.remarks || ''} ${ex.paymentMode || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const dateDiff = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateDiff !== 0) return dateDiff;
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });

    return list;
  }, [ledgerExpenses, debouncedSearch, filterDate, categoryFilter, modeFilter]);

  const filteredTotal = useMemo(
    () =>
      Math.round(
        filteredExpenses.reduce((sum, ex) => sum + (Number(ex.amount) || 0), 0) *
          100
      ) / 100,
    [filteredExpenses]
  );

  const hasActiveFilters = Boolean(
    search.trim() || filterDate || categoryFilter || modeFilter
  );

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    totalItems,
    startIndex,
    endIndex,
    paginatedItems,
  } = usePagination(filteredExpenses, PAGE_SIZES.EXPENSES, [
    debouncedSearch,
    filterDate,
    categoryFilter,
    modeFilter,
  ]);

  const viewingEntry = useMemo(
    () =>
      viewingEntryId
        ? ledgerExpenses.find((ex) => ex.id === viewingEntryId) || null
        : null,
    [ledgerExpenses, viewingEntryId]
  );

  const openEditor = (entry: ExpenseRecord | null) => {
    setEditingEntry(entry);
    setEditorOpen(true);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const openDetailView = (entry: ExpenseRecord) => {
    setViewingEntryId(entry.id);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const clearFilters = () => {
    setSearch('');
    setFilterDate('');
    setCategoryFilter('');
    setModeFilter('');
  };

  if (editorOpen) {
    return (
      <div id="tab-content-expenses" className="space-y-6">
        <ExpenseEditor
          entry={editingEntry}
          onClose={() => {
            setEditorOpen(false);
            setEditingEntry(null);
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
        />
      </div>
    );
  }

  if (viewingEntry) {
    return (
      <div id="tab-content-expenses" className="space-y-6">
        <ExpenseDetailView
          entry={viewingEntry}
          onClose={() => {
            setViewingEntryId(null);
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
          onEdit={(entry) => openEditor(entry)}
          onDelete={(expenseId) => {
            void deleteExpenseEntry(expenseId);
          }}
        />
      </div>
    );
  }

  return (
    <div id="tab-content-expenses" className="space-y-5">
      <div id="expenses-main-view" className="space-y-5">
        {/* Hero Header & 4 KPI Summary Cards */}
        <div className="ae-flow-card p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-full bg-[var(--ae-coral-soft)] text-[var(--ae-coral)] flex items-center justify-center shrink-0">
                <i className="fa-solid fa-wallet text-base ae-icon-polished" />
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-[var(--ae-text)] text-base sm:text-lg leading-snug">
                  Rozana Site Kharch (Cash Hisaab)
                </h3>
                <p className="text-xs text-[var(--ae-text-muted)] mt-0.5">
                  Daily site petty cash, transport kiraya, fuel, and small
                  purchases synced online &amp; offline
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => openEditor(null)}
              className="ae-btn-ink shrink-0 w-full sm:w-auto"
            >
              <i className="fa-solid fa-plus ae-icon-polished" />
              <span>Add Expense</span>
            </button>
          </div>

          <div
            id="exp-kpi-grid"
            className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5"
          >
            <div className="ae-sub-card p-4 flex flex-col justify-between">
              <div className="text-xs text-[var(--ae-text-muted)] font-medium">
                Today&apos;s Kharch
              </div>
              <div
                id="exp-stat-today"
                className="text-2xl font-bold text-[var(--ae-coral-text)] mt-1 tabular-nums"
              >
                Rs. {kpis.todayTotal.toLocaleString()}
              </div>
              <div className="text-[11px] text-[var(--ae-coral-text)] font-medium tabular-nums">
                {todayDate}
              </div>
            </div>

            <div className="ae-sub-card p-4 flex flex-col justify-between">
              <div className="text-xs text-[var(--ae-text-muted)] font-medium">
                This Month
              </div>
              <div
                id="exp-stat-month"
                className="text-2xl font-bold text-[var(--ae-lavender-text)] mt-1 tabular-nums"
              >
                Rs. {kpis.monthTotal.toLocaleString()}
              </div>
              <div className="text-[11px] text-[var(--ae-lavender-text)] font-medium">
                Monthly cash spent
              </div>
            </div>

            <div className="ae-sub-card p-4 flex flex-col justify-between">
              <div className="text-xs text-[var(--ae-text-muted)] font-medium">
                Total Site Kharch
              </div>
              <div
                id="exp-stat-grand"
                className="text-2xl font-bold text-[var(--ae-text)] mt-1 tabular-nums"
              >
                Rs. {kpis.grandTotal.toLocaleString()}
              </div>
              <div className="text-[11px] text-[var(--ae-text-muted)] font-medium">
                Cumulative spend
              </div>
            </div>

            <div className="ae-sub-card p-4 flex flex-col justify-between">
              <div className="text-xs text-[var(--ae-text-muted)] font-medium">
                Total Entries
              </div>
              <div
                id="exp-stat-count"
                className="text-2xl font-bold text-[var(--ae-mint)] mt-1 tabular-nums"
              >
                {kpis.totalCount}
              </div>
              <div className="text-[11px] text-[var(--ae-mint)] font-medium">
                Cash &amp; online records
              </div>
            </div>
          </div>
        </div>

        {/* Expense Ledger — List View Only */}
        <div className="ae-flow-card p-5 sm:p-6">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 mb-5 border-b border-[var(--ae-border)]">
            <div className="flex flex-wrap items-center gap-2.5">
              <div>
                <h3 className="font-bold text-[var(--ae-text)] text-base flex items-center gap-2">
                  <span>Daily Kharch Ledger</span>
                  <span className="ae-count-badge">
                    {filteredExpenses.length}
                  </span>
                </h3>
                <p className="text-xs text-[var(--ae-text-muted)] mt-0.5">
                  All site cash &amp; digital expense entries with instant search
                  and filters
                </p>
              </div>
              {hasActiveFilters && filteredExpenses.length > 0 && (
                <span className="ae-tag ae-tag-coral-soft tabular-nums font-bold">
                  Filtered: Rs. {filteredTotal.toLocaleString()}
                </span>
              )}
            </div>

            <div
              id="exp-filter-bar"
              className="flex flex-wrap items-center gap-2.5 shrink-0"
            >
              <div className="ae-search-wrap w-full sm:w-44 shrink-0">
                <i className="fa-solid fa-magnifying-glass ae-icon-polished" />
                <input
                  type="text"
                  id="exp-search-input"
                  placeholder="Search..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="ae-search-input"
                />
              </div>

              <DateInput
                id="exp-filter-date"
                value={filterDate}
                onChange={setFilterDate}
                placeholder="Filter by date"
                wrapClassName="w-full sm:w-[165px]"
                className="ae-input !min-h-[38px] !rounded-full !text-xs"
              />

              <select
                id="exp-category-filter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="ae-input !min-h-[38px] !h-[38px] !py-0 !rounded-full !text-xs w-full sm:w-44 shrink-0"
              >
                <option value="">All Categories</option>
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <select
                id="exp-mode-filter"
                value={modeFilter}
                onChange={(e) => setModeFilter(e.target.value)}
                className="ae-input !min-h-[38px] !h-[38px] !py-0 !rounded-full !text-xs w-full sm:w-36 shrink-0"
              >
                <option value="">All Modes</option>
                {EXPENSE_PAYMENT_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {mode}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={clearFilters}
                className="ae-btn-white !min-h-[38px] !px-4"
              >
                <i className="fa-solid fa-rotate-left text-[var(--ae-coral)] ae-icon-polished" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          <div id="expenses-records-list">
            {paginatedItems.length === 0 ? (
              <div className="ae-sub-card py-10 px-4 text-center text-[var(--ae-text-muted)]">
                <i className="fa-solid fa-wallet text-3xl mb-3 opacity-60 ae-icon-polished" />
                <p className="font-semibold text-sm text-[var(--ae-text)]">
                  {ledgerExpenses.length === 0
                    ? 'No cash expenses recorded yet.'
                    : 'No expenses match your search or filters.'}
                </p>
                <p className="text-xs mt-1">
                  {ledgerExpenses.length === 0
                    ? 'Click "Add Expense" above to log your first daily site kharch.'
                    : 'Click "Clear" to reset filters and view all expense records.'}
                </p>
              </div>
            ) : (
              <>
                {/* Desktop List Table */}
                <div className="ae-table-wrap custom-scrollbar hidden md:block">
                  <table className="ae-table min-w-[760px]">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Expense / Description</th>
                        <th>Category</th>
                        <th>Mode</th>
                        <th>Paid By</th>
                        <th className="text-right">Amount (Rs.)</th>
                        <th className="text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedItems.map((ex) => {
                        const mode = ex.paymentMode || 'Cash';
                        const isCash = mode.toLowerCase() === 'cash';
                        return (
                          <tr key={ex.id}>
                            <td className="whitespace-nowrap tabular-nums text-[var(--ae-text-muted)]">
                              {ex.date}
                            </td>
                            <td className="font-semibold text-[var(--ae-text)]">
                              <div className="flex flex-wrap items-center gap-2">
                                <span>{ex.title}</span>
                                {Array.isArray(ex.images) && ex.images.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => openLightbox(ex.images || [], 0)}
                                    className="ae-tag ae-tag-coral-soft !py-0.5 !px-2 text-[10px] cursor-pointer"
                                    title="View attached bill photos"
                                  >
                                    <i className="fa-solid fa-images ae-icon-polished" />
                                    <span>{ex.images.length}</span>
                                  </button>
                                )}
                              </div>
                              {ex.remarks && (
                                <div className="text-[11px] text-[var(--ae-text-muted)] italic font-normal mt-0.5">
                                  {ex.remarks}
                                </div>
                              )}
                            </td>
                            <td className="whitespace-nowrap">
                              <span className="ae-tag ae-tag-lavender-soft">
                                {ex.category || 'Miscellaneous'}
                              </span>
                            </td>
                            <td className="whitespace-nowrap">
                              <span
                                className={`ae-tag ${
                                  isCash ? 'ae-tag-mint' : 'ae-tag-neutral'
                                }`}
                              >
                                {mode}
                              </span>
                            </td>
                            <td className="text-[var(--ae-text-muted)]">
                              {ex.paidBy || 'Site Cash'}
                            </td>
                            <td className="text-right font-bold text-[var(--ae-coral-text)] tabular-nums whitespace-nowrap">
                              Rs. {(Number(ex.amount) || 0).toLocaleString()}
                            </td>
                            <td className="text-center">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openDetailView(ex)}
                                  className="ae-icon-circle-btn !w-8 !h-8 hover:!text-[var(--ae-coral)]"
                                  title="View Expense Details"
                                  aria-label="View Expense Details"
                                >
                                  <i className="fa-solid fa-eye text-xs ae-icon-polished" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditor(ex)}
                                  className="ae-icon-circle-btn ae-btn-edit !w-8 !h-8"
                                  title="Edit Expense"
                                  aria-label="Edit Expense"
                                >
                                  <i className="fa-solid fa-pen-to-square text-xs ae-icon-polished" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteExpenseEntry(ex.id)}
                                  className="ae-icon-circle-btn ae-btn-delete !w-8 !h-8 hover:!text-[var(--ae-rose)]"
                                  title="Delete Expense"
                                  aria-label="Delete Expense"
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
                  {paginatedItems.map((ex) => {
                    const mode = ex.paymentMode || 'Cash';
                    const isCash = mode.toLowerCase() === 'cash';
                    return (
                      <div key={ex.id} className="p-3.5 space-y-2">
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="min-w-0">
                            <h4 className="font-bold text-[var(--ae-text)] text-sm truncate">
                              {ex.title}
                            </h4>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px]">
                              <span className="text-[var(--ae-text-muted)] tabular-nums">
                                {ex.date}
                              </span>
                              <span className="ae-tag ae-tag-lavender-soft">
                                {ex.category || 'Miscellaneous'}
                              </span>
                              <span
                                className={`ae-tag ${
                                  isCash ? 'ae-tag-mint' : 'ae-tag-neutral'
                                }`}
                              >
                                {mode}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openDetailView(ex)}
                              className="ae-icon-circle-btn !w-8 !h-8 hover:!text-[var(--ae-coral)]"
                              title="View Expense Details"
                              aria-label="View Expense Details"
                            >
                              <i className="fa-solid fa-eye text-xs ae-icon-polished" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditor(ex)}
                              className="ae-icon-circle-btn ae-btn-edit !w-8 !h-8"
                              title="Edit Expense"
                              aria-label="Edit Expense"
                            >
                              <i className="fa-solid fa-pen-to-square text-xs ae-icon-polished" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteExpenseEntry(ex.id)}
                              className="ae-icon-circle-btn ae-btn-delete !w-8 !h-8 hover:!text-[var(--ae-rose)]"
                              title="Delete Expense"
                              aria-label="Delete Expense"
                            >
                              <i className="fa-solid fa-trash-can text-xs ae-icon-polished" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-[11px] text-[var(--ae-text-muted)] truncate">
                            By:{' '}
                            <strong className="text-[var(--ae-text)] font-medium">
                              {ex.paidBy || 'Site Cash'}
                            </strong>
                            {ex.remarks ? ` · ${ex.remarks}` : ''}
                          </span>
                          <div className="flex items-center gap-2 ml-auto">
                            {Array.isArray(ex.images) && ex.images.length > 0 && (
                              <button
                                type="button"
                                onClick={() => openLightbox(ex.images || [], 0)}
                                className="ae-tag ae-tag-coral-soft !py-0.5 !px-2 text-[10px] cursor-pointer"
                                title="View attached bill photos"
                              >
                                <i className="fa-solid fa-images ae-icon-polished" />
                                <span>{ex.images.length}</span>
                              </button>
                            )}
                            <span className="font-bold text-[var(--ae-coral-text)] tabular-nums">
                              Rs. {(Number(ex.amount) || 0).toLocaleString()}
                            </span>
                          </div>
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
            itemLabel="expense entries"
            onPageChange={setCurrentPage}
          />
        </div>
      </div>
    </div>
  );
};
export default ExpensesTab;
