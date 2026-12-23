import React, { useMemo, useState } from 'react';
import { DateInput } from '../../components/common/DateInput';
import { Pagination } from '../../components/common/Pagination';
import { PAGE_SIZES } from '../../constants/defaults';
import { useApp } from '../../context/AppContext';
import { usePagination } from '../../hooks/usePagination';
import type { MachineryRecord } from '../../types';
import { MachineryEditor } from './MachineryEditor';

export const MachineryTab: React.FC = () => {
  const { machinery, deleteMachineryEntry } = useApp();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MachineryRecord | null>(null);
  const [filterDate, setFilterDate] = useState('');

  const filteredMachinery = useMemo(() => {
    let list = [...machinery];
    if (filterDate) {
      list = list.filter((m) => m.date === filterDate);
    }
    list.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
    return list;
  }, [machinery, filterDate]);

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    totalItems,
    startIndex,
    endIndex,
    paginatedItems,
  } = usePagination(filteredMachinery, PAGE_SIZES.MACHINERY, [filterDate]);

  if (editorOpen) {
    return (
      <div id="tab-content-machinery" className="space-y-6">
        <MachineryEditor
          entry={editingItem}
          onClose={() => {
            setEditorOpen(false);
            setEditingItem(null);
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
        />
      </div>
    );
  }

  return (
    <div id="tab-content-machinery" className="space-y-5">
      <div id="machinery-main-view" className="space-y-5">
        {/* Hero Header Card */}
        <div className="ae-flow-card p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-full bg-[var(--ae-coral-soft)] text-[var(--ae-coral)] flex items-center justify-center shrink-0">
                <i className="fa-solid fa-tractor text-base ae-icon-polished" />
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-[var(--ae-text)] text-base sm:text-lg leading-snug">
                  Machinery &amp; Heavy Equipment Log
                </h3>
                <p className="text-xs text-[var(--ae-text-muted)] mt-0.5">
                  Track working hours and fuel consumption synced live with the
                  cloud
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setEditorOpen(true);
                window.scrollTo({ top: 0, behavior: 'auto' });
              }}
              className="ae-btn-ink ae-btn-add-machinery shrink-0 w-full sm:w-auto"
            >
              <i className="fa-solid fa-plus ae-icon-polished" />
              <span>Add Machinery Entry</span>
            </button>
          </div>
        </div>

        {/* Records Section Card */}
        <div className="ae-flow-card p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 mb-4 border-b border-[var(--ae-border)]">
            <div className="flex items-center gap-2.5">
              <h4 className="font-bold text-[var(--ae-text)] text-base">
                Equipment Activity
              </h4>
              <span className="ae-count-badge">{filteredMachinery.length}</span>
            </div>

            <div
              id="machinery-filter-bar"
              className="flex flex-wrap items-center gap-2.5"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1 sm:flex-initial">
                <DateInput
                  id="machinery-filter-date"
                  value={filterDate}
                  onChange={setFilterDate}
                  placeholder="Filter by date"
                  wrapClassName="w-full sm:w-[185px]"
                  className="ae-input !min-h-[38px] !rounded-full !text-xs"
                />
              </div>

              <button
                type="button"
                onClick={() => setFilterDate('')}
                className="ae-btn-white !min-h-[38px] !px-4"
              >
                <i className="fa-solid fa-rotate-left text-[var(--ae-coral)] ae-icon-polished" />
                <span>Clear</span>
              </button>
            </div>
          </div>

          <div id="machinery-records-list" className="space-y-3">
            {paginatedItems.length === 0 ? (
              <div className="ae-sub-card p-8 text-center text-[var(--ae-text-muted)]">
                <i className="fa-solid fa-tractor text-3xl mb-3 opacity-60 ae-icon-polished" />
                <p className="font-semibold text-sm text-[var(--ae-text)]">
                  {filterDate
                    ? `No machinery logs found for ${filterDate}.`
                    : 'No machinery logs found.'}
                </p>
                <p className="text-xs mt-1">
                  {filterDate
                    ? 'Click "Clear" to view all machinery records or add a new entry.'
                    : 'Click "Add Machinery Entry" to track equipment and fuel consumption.'}
                </p>
              </div>
            ) : (
              paginatedItems.map((item) => (
                <div
                  key={item.id}
                  className="ae-sub-card p-4 sm:p-5 flex flex-wrap justify-between items-center gap-3.5 hover:border-[rgba(239,100,65,0.28)] transition"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-[var(--ae-surface-solid)] border border-[var(--ae-border)] text-[var(--ae-coral)] flex items-center justify-center shrink-0">
                      <i className="fa-solid fa-truck-monster text-sm ae-icon-polished" />
                    </div>
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm sm:text-base font-bold text-[var(--ae-text)]">
                          {item.name}
                        </span>
                        <span className="ae-tag ae-tag-neutral tabular-nums">
                          <i className="fa-regular fa-calendar ae-icon-polished" />
                          {item.date}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="ae-tag ae-tag-coral-soft tabular-nums">
                          <i className="fa-regular fa-clock ae-icon-polished" />
                          {item.hours || 0} Working Hours
                        </span>
                        <span className="ae-tag ae-tag-lavender-soft tabular-nums">
                          <i className="fa-solid fa-gas-pump ae-icon-polished" />
                          {item.fuel || 0} Liters Fuel
                        </span>
                        {item.remarks && (
                          <span className="text-[var(--ae-text-muted)] text-xs">
                            Note:{' '}
                            <strong className="text-[var(--ae-text)] font-medium">
                              {item.remarks}
                            </strong>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 ml-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingItem(item);
                        setEditorOpen(true);
                        window.scrollTo({ top: 0, behavior: 'auto' });
                      }}
                      className="ae-btn-white ae-btn-edit !min-h-[34px] !px-3.5 text-xs"
                    >
                      <i className="fa-solid fa-pen-to-square text-[var(--ae-coral)] ae-icon-polished" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMachineryEntry(item.id)}
                      className="ae-btn-rose ae-btn-delete !min-h-[34px] !px-3.5 text-xs"
                    >
                      <i className="fa-solid fa-trash-can ae-icon-polished" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={totalItems}
            startIndex={startIndex}
            endIndex={endIndex}
            itemLabel="machinery entries"
            onPageChange={setCurrentPage}
          />
        </div>
      </div>
    </div>
  );
};
export default MachineryTab;
