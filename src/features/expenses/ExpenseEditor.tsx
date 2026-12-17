import React, { useEffect, useState } from 'react';
import { DateInput } from '../../components/common/DateInput';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_MODES,
  EXPENSE_TITLE_SUGGESTIONS,
  QUICK_EXPENSE_PRESETS,
} from '../../constants/defaults';
import { useApp } from '../../context/AppContext';
import { getLocalTodayDate } from '../../services/storage';
import type { ExpenseRecord } from '../../types';

interface ExpenseEditorProps {
  entry: ExpenseRecord | null;
  onClose: () => void;
}

export const ExpenseEditor: React.FC<ExpenseEditorProps> = ({
  entry,
  onClose,
}) => {
  const {
    activeSite,
    saveExpenseEntry,
    setFormDirty,
    setPageHeaderOverride,
    showToast,
  } = useApp();
  const isEditing = Boolean(entry);

  const [date, setDate] = useState<string>(
    () => entry?.date || getLocalTodayDate()
  );
  const [title, setTitle] = useState<string>(() => entry?.title || '');
  const [category, setCategory] = useState<string>(
    () => entry?.category || EXPENSE_CATEGORIES[0]
  );
  const [amount, setAmount] = useState<string>(() =>
    entry?.amount !== undefined ? String(entry.amount) : ''
  );
  const [paymentMode, setPaymentMode] = useState<string>(
    () => entry?.paymentMode || EXPENSE_PAYMENT_MODES[0]
  );
  const [paidBy, setPaidBy] = useState<string>(() => entry?.paidBy || '');
  const [remarks, setRemarks] = useState<string>(() => entry?.remarks || '');

  useEffect(() => {
    setFormDirty('expense-form', true);
    return () => {
      setFormDirty('expense-form', false);
    };
  }, [setFormDirty]);

  useEffect(() => {
    setPageHeaderOverride({
      crumb: 'SITE CASH & KHARCH',
      title: isEditing ? 'Edit Expense Entry' : 'Add Site Expense',
      subtitle: isEditing
        ? 'Update expense details, amount, payment mode, or remarks.'
        : 'Record daily petty cash spending, transport kiraya, fuel, or small site purchases.',
    });
    return () => setPageHeaderOverride(null);
  }, [isEditing, setPageHeaderOverride]);

  const parsedAmount = Number(amount);
  const displayAmount =
    Number.isFinite(parsedAmount) && parsedAmount > 0
      ? Math.round(parsedAmount * 100) / 100
      : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      showToast('Please enter expense description or item name.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      showToast('Please enter a valid expense amount greater than 0.');
      return;
    }

    const docId = entry?.id || 'exp_' + Date.now();
    const payload: ExpenseRecord = {
      id: docId,
      date: date || getLocalTodayDate(),
      title: cleanTitle,
      category: category.trim() || 'Miscellaneous',
      amount: Math.round(parsedAmount * 100) / 100,
      paymentMode: paymentMode.trim() || 'Cash',
      paidBy: paidBy.trim(),
      remarks: remarks.trim(),
      ...(activeSite?.id ? { siteId: activeSite.id } : {}),
      ...(activeSite?.name ? { siteName: activeSite.name } : {}),
      ...(entry?.supervisor ? { supervisor: entry.supervisor } : {}),
      updatedAt: new Date().toISOString(),
    };

    saveExpenseEntry(docId, payload);
    setFormDirty('expense-form', false);
    onClose();
  };

  return (
    <section
      id="expense-edit-screen"
      className="space-y-5"
      aria-labelledby="expense-editor-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onClose} className="ae-btn-white">
          <i className="fa-solid fa-arrow-left text-[var(--ae-coral)] ae-icon-polished" />
          <span>Back to Site Cash</span>
        </button>
        <span className="ae-tag ae-tag-coral-soft">SITE CASH &amp; KHARCH</span>
      </div>

      <div className="ae-flow-card p-5 sm:p-6 flex items-center gap-4">
        <div className="w-12 h-12 rounded-full bg-[var(--ae-coral-soft)] text-[var(--ae-coral)] flex items-center justify-center shrink-0">
          <i className="fa-solid fa-wallet text-lg ae-icon-polished" />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-[var(--ae-coral-text)] uppercase tracking-wider">
            Site Cash Workspace
          </p>
          <h2
            id="expense-editor-title"
            className="text-lg sm:text-xl font-bold text-[var(--ae-text)] mt-0.5"
          >
            {isEditing ? 'Edit Expense Entry' : 'Add Site Expense'}
          </h2>
          <p className="text-xs text-[var(--ae-text-muted)] mt-0.5">
            Log daily site kharch with category, payment method, and bill notes —
            works online and offline.
          </p>
        </div>
      </div>

      <form
        id="expense-form"
        onSubmit={handleSubmit}
        className="ae-flow-card p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--ae-border)]">
          <div className="flex items-center gap-3">
            <span className="ae-count-badge !w-7 !h-7">01</span>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-[var(--ae-text)]">
                Expense Details
              </h3>
              <p className="text-xs text-[var(--ae-text-muted)]">
                Choose a quick preset or enter custom kharch details below.
              </p>
            </div>
          </div>
          {displayAmount > 0 && (
            <span className="ae-tag ae-tag-coral-soft tabular-nums font-bold">
              Rs. {displayAmount.toLocaleString()}
            </span>
          )}
        </div>

        <div className="space-y-2">
          <span className="text-[11px] font-semibold text-[var(--ae-text-muted)] block">
            Quick kharch presets (click to fill):
          </span>
          <div className="flex flex-wrap gap-2">
            {QUICK_EXPENSE_PRESETS.map((preset) => {
              const active =
                title.trim().toLowerCase() === preset.title.toLowerCase();
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setTitle(preset.title);
                    setCategory(preset.category);
                  }}
                  className={
                    active
                      ? 'ae-btn-coral !min-h-[32px] !px-3.5 text-xs'
                      : 'ae-btn-white !min-h-[32px] !px-3.5 text-xs'
                  }
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
          <div>
            <label
              htmlFor="exp-form-date"
              className="ae-field-label justify-between"
            >
              <span>
                Date <span className="text-[var(--ae-rose)]">*</span>
              </span>
              <span className="ae-tag ae-tag-coral-soft !py-0.5 !px-2 text-[10px]">
                Required
              </span>
            </label>
            <DateInput
              id="exp-form-date"
              required
              value={date}
              onChange={setDate}
              className="ae-input"
            />
          </div>

          <div>
            <label
              htmlFor="exp-form-amount"
              className="ae-field-label justify-between"
            >
              <span>
                Amount (Rs.) <span className="text-[var(--ae-rose)]">*</span>
              </span>
              <span className="ae-tag ae-tag-coral-soft !py-0.5 !px-2 text-[10px]">
                Required
              </span>
            </label>
            <input
              type="number"
              id="exp-form-amount"
              required
              min="1"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g. 1500"
              className="ae-input tabular-nums"
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="exp-form-title"
              className="ae-field-label justify-between"
            >
              <span>
                Expense Title / Description{' '}
                <span className="text-[var(--ae-rose)]">*</span>
              </span>
              <span className="ae-tag ae-tag-coral-soft !py-0.5 !px-2 text-[10px]">
                Required
              </span>
            </label>
            <input
              type="text"
              id="exp-form-title"
              list="expense-title-suggestions"
              required
              autoComplete="off"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Site Chai & Snacks / Generator Diesel / Loader Kiraya"
              className="ae-input"
            />
            <datalist id="expense-title-suggestions">
              {EXPENSE_TITLE_SUGGESTIONS.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>

          <div>
            <label htmlFor="exp-form-category" className="ae-field-label">
              Category
            </label>
            <select
              id="exp-form-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="ae-input"
            >
              {EXPENSE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="exp-form-mode" className="ae-field-label">
              Payment Mode
            </label>
            <select
              id="exp-form-mode"
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value)}
              className="ae-input"
            >
              {EXPENSE_PAYMENT_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {mode}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="exp-form-paidby" className="ae-field-label">
              Paid By / Vendor
            </label>
            <input
              type="text"
              id="exp-form-paidby"
              value={paidBy}
              onChange={(e) => setPaidBy(e.target.value)}
              placeholder="e.g. Supervisor Ali / Hardware Store"
              className="ae-input"
            />
          </div>

          <div>
            <label htmlFor="exp-form-remarks" className="ae-field-label">
              Remarks / Bill Note
            </label>
            <input
              type="text"
              id="exp-form-remarks"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="e.g. Receipt #14 / 10L diesel for mixer"
              className="ae-input"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[var(--ae-border)]">
          <p className="text-xs text-[var(--ae-text-muted)] flex items-center gap-2">
            <i className="fa-solid fa-cloud-arrow-up text-[var(--ae-coral)] ae-icon-polished" />
            <span>
              Saved instantly on this device and synced live with Firebase when
              online.
            </span>
          </p>
          <div className="flex items-center gap-2.5 justify-end">
            <button type="button" onClick={onClose} className="ae-btn-white">
              Cancel
            </button>
            <button
              type="submit"
              id="expense-save-btn"
              className="ae-btn-ink"
            >
              <i className="fa-solid fa-check ae-icon-polished" />
              <span>{isEditing ? 'Save Changes' : 'Save Expense'}</span>
            </button>
          </div>
        </div>
      </form>
    </section>
  );
};
