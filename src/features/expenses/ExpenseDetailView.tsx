import React, { useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import type { ExpenseRecord } from '../../types';

interface ExpenseDetailViewProps {
  entry: ExpenseRecord;
  onClose: () => void;
  onEdit: (entry: ExpenseRecord) => void;
  onDelete: (expenseId: string) => void;
}

export const ExpenseDetailView: React.FC<ExpenseDetailViewProps> = ({
  entry,
  onClose,
  onEdit,
  onDelete,
}) => {
  const { activeSite, openLightbox, setPageHeaderOverride } = useApp();

  useEffect(() => {
    setPageHeaderOverride({
      crumb: 'SITE CASH & KHARCH',
      title: 'Expense Details',
      subtitle:
        'Complete breakdown, payment details, remarks, and attached bill photos.',
    });
    return () => setPageHeaderOverride(null);
  }, [setPageHeaderOverride]);

  const mode = entry.paymentMode || 'Cash';
  const isCash = mode.toLowerCase() === 'cash';
  const billImages = Array.isArray(entry.images) ? entry.images : [];
  const formattedAmount = (Number(entry.amount) || 0).toLocaleString();
  const updatedDisplay = entry.updatedAt
    ? (() => {
        const d = new Date(entry.updatedAt);
        return Number.isNaN(d.getTime()) ? entry.updatedAt : d.toLocaleString();
      })()
    : '—';

  return (
    <section
      id="expense-detail-screen"
      className="space-y-5"
      aria-labelledby="expense-detail-title"
    >
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onClose} className="ae-btn-white">
          <i className="fa-solid fa-arrow-left text-[var(--ae-coral)] ae-icon-polished" />
          <span>Back to Site Cash</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onEdit(entry)}
            className="ae-btn-white"
          >
            <i className="fa-solid fa-pen-to-square text-[var(--ae-coral)] ae-icon-polished" />
            <span>Edit</span>
          </button>
          <button
            type="button"
            onClick={() => onDelete(entry.id)}
            className="ae-btn-rose"
          >
            <i className="fa-solid fa-trash-can ae-icon-polished" />
            <span>Delete</span>
          </button>
        </div>
      </div>

      {/* Hero Summary Card */}
      <div className="ae-flow-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-full bg-[var(--ae-coral-soft)] text-[var(--ae-coral)] flex items-center justify-center shrink-0">
            <i className="fa-solid fa-wallet text-lg ae-icon-polished" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[var(--ae-coral-text)] uppercase tracking-wider">
              Site Cash Entry
            </p>
            <h2
              id="expense-detail-title"
              className="text-lg sm:text-xl font-bold text-[var(--ae-text)] break-words mt-0.5"
            >
              {entry.title || 'Untitled Expense'}
            </h2>
            <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
              <span className="ae-tag ae-tag-lavender-soft">
                {entry.category || 'Miscellaneous'}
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
        </div>

        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1.5 shrink-0 pt-3 sm:pt-0 border-t sm:border-t-0 border-[var(--ae-border)]">
          <div className="text-2xl sm:text-3xl font-bold text-[var(--ae-coral-text)] tabular-nums">
            Rs. {formattedAmount}
          </div>
          <span className="ae-tag ae-tag-coral !text-xs !px-3 !py-1 tabular-nums">
            {entry.date}
          </span>
        </div>
      </div>

      {/* Full Expense Breakdown */}
      <div className="ae-flow-card p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-3 pb-3 border-b border-[var(--ae-border)]">
          <span className="ae-count-badge !w-7 !h-7">01</span>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[var(--ae-text)]">
              Expense Information
            </h3>
            <p className="text-xs text-[var(--ae-text-muted)]">
              Recorded payment details, remarks, and attached receipts
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="ae-sub-card p-4">
            <div className="text-[11px] font-medium text-[var(--ae-text-muted)]">
              Expense Date
            </div>
            <div className="text-sm font-bold text-[var(--ae-text)] mt-1 tabular-nums">
              {entry.date || '—'}
            </div>
          </div>

          <div className="ae-sub-card p-4">
            <div className="text-[11px] font-medium text-[var(--ae-text-muted)]">
              Category
            </div>
            <div className="text-sm font-bold text-[var(--ae-text)] mt-1">
              {entry.category || 'Miscellaneous'}
            </div>
          </div>

          <div className="ae-sub-card p-4">
            <div className="text-[11px] font-medium text-[var(--ae-text-muted)]">
              Payment Mode
            </div>
            <div className="text-sm font-bold text-[var(--ae-text)] mt-1">
              {mode}
            </div>
          </div>

          <div className="ae-sub-card p-4">
            <div className="text-[11px] font-medium text-[var(--ae-text-muted)]">
              Paid By / Vendor
            </div>
            <div className="text-sm font-bold text-[var(--ae-text)] mt-1">
              {entry.paidBy?.trim() || 'Site Cash'}
            </div>
          </div>

          <div className="ae-sub-card p-4">
            <div className="text-[11px] font-medium text-[var(--ae-text-muted)]">
              Construction Site
            </div>
            <div className="text-sm font-bold text-[var(--ae-text)] mt-1">
              {entry.siteName || activeSite?.name || '—'}
            </div>
          </div>

          <div className="ae-sub-card p-4">
            <div className="text-[11px] font-medium text-[var(--ae-text-muted)]">
              Last Updated
            </div>
            <div className="text-sm font-bold text-[var(--ae-text)] mt-1 tabular-nums">
              {updatedDisplay}
            </div>
          </div>
        </div>

        {/* Remarks / Bill Note */}
        <div className="ae-sub-card p-4 space-y-1.5">
          <div className="text-[11px] font-medium text-[var(--ae-text-muted)]">
            Remarks / Bill Note
          </div>
          <p className="text-sm text-[var(--ae-text)] leading-relaxed whitespace-pre-wrap">
            {entry.remarks?.trim() || 'No remarks or bill note recorded.'}
          </p>
        </div>

        {/* Attached Bill / Receipt Photos */}
        <div className="ae-sub-card p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <i className="fa-solid fa-images text-[var(--ae-coral)] ae-icon-polished" />
              <h4 className="font-bold text-sm text-[var(--ae-text)]">
                Bill / Receipt Photos
              </h4>
              <span className="ae-count-badge">{billImages.length}</span>
            </div>
            {billImages.length > 0 && (
              <span className="text-[11px] text-[var(--ae-text-muted)]">
                Tap any photo to zoom
              </span>
            )}
          </div>

          {billImages.length === 0 ? (
            <p className="text-xs text-[var(--ae-text-muted)] pt-1">
              No bill photos attached to this expense.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 pt-2 border-t border-[var(--ae-border)]">
              {billImages.map((imgSrc, idx) => (
                <div
                  key={idx}
                  className="relative group ae-flow-card overflow-hidden h-32"
                >
                  <img
                    src={imgSrc}
                    alt={`Bill photo ${idx + 1}`}
                    decoding="async"
                    loading="lazy"
                    className="w-full h-full object-cover cursor-zoom-in"
                    role="button"
                    tabIndex={0}
                    aria-label={`Open bill photo ${idx + 1}`}
                    onClick={() => openLightbox(billImages, idx)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openLightbox(billImages, idx);
                      }
                    }}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
