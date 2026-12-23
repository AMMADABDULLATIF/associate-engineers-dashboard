import React, { useEffect, useRef, useState } from 'react';
import { DateInput } from '../../components/common/DateInput';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_PAYMENT_MODES,
  EXPENSE_TITLE_SUGGESTIONS,
  QUICK_EXPENSE_PRESETS,
} from '../../constants/defaults';
import { useApp } from '../../context/AppContext';
import { compressImageFile } from '../../services/imageUtils';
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
    openLightbox,
    adjustImageReads,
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
  const [images, setImages] = useState<string[]>(() =>
    Array.isArray(entry?.images) ? [...entry.images] : []
  );
  const [photosOpen, setPhotosOpen] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (!files.length) return;

    const remainingSlots = Math.max(0, 4 - images.length);
    if (remainingSlots === 0) {
      showToast('Maximum 4 bill photos per expense entry.');
      if (e.target) e.target.value = '';
      return;
    }

    const batch = files.slice(0, remainingSlots);
    adjustImageReads(1);
    showToast(
      batch.length === 1
        ? 'Optimizing bill photo...'
        : `Optimizing ${batch.length} bill photos...`
    );

    try {
      for (let i = 0; i < batch.length; i++) {
        try {
          const compressed = await compressImageFile(batch[i], 1280, 1280, 0.75);
          if (compressed) {
            setImages((prev) => [...prev, compressed]);
          }
        } catch (err) {
          console.error('Expense photo compression error:', err);
        }
      }
      setPhotosOpen(true);
    } finally {
      adjustImageReads(-1);
      if (e.target) e.target.value = '';
    }
  };

  const handleRemoveImage = (index: number) => {
    const confirmed = window.confirm(
      'Are you sure you want to remove this bill photo?'
    );
    if (!confirmed) return;
    setImages((prev) => prev.filter((_, idx) => idx !== index));
  };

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
      recordType: 'expense',
      images,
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

        {/* Receipt / Bill Photos Section */}
        <div className="ae-sub-card p-4 sm:p-5">
          <div className="flex justify-between items-center gap-3">
            <button
              type="button"
              onClick={() => setPhotosOpen((prev) => !prev)}
              className="flex items-center gap-2.5 text-left cursor-pointer group"
            >
              <i
                className={`fa-solid ${
                  photosOpen ? 'fa-chevron-up' : 'fa-chevron-down'
                } text-xs text-[var(--ae-text-muted)] group-hover:text-[var(--ae-coral)] transition`}
              />
              <h3 className="font-bold text-[var(--ae-text)] text-sm sm:text-base">
                Bill / Receipt Photos
              </h3>
              <span className="ae-count-badge">{images.length}</span>
            </button>

            <label className="ae-btn-white !min-h-[34px] !h-[34px] !px-3.5 text-xs cursor-pointer">
              <i className="fa-solid fa-upload text-[var(--ae-coral)] ae-icon-polished" />
              <span>Select Photos</span>
              <input
                ref={fileInputRef}
                type="file"
                id="expense-form-images-input"
                accept="image/*"
                multiple
                className="hidden"
                onChange={handleImageUpload}
              />
            </label>
          </div>

          {photosOpen && (
            <div
              id="expense-form-images-preview"
              className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 mt-4 pt-4 border-t border-[var(--ae-border)]"
            >
              {images.length === 0 ? (
                <p className="text-xs text-[var(--ae-text-muted)] col-span-full py-1">
                  No bill photos attached yet.
                </p>
              ) : (
                images.map((imgSrc, idx) => (
                  <div
                    key={idx}
                    className="relative group ae-flow-card overflow-hidden h-28"
                  >
                    <img
                      src={imgSrc}
                      alt={`Bill photo ${idx + 1}`}
                      decoding="async"
                      className="w-full h-full object-cover cursor-zoom-in"
                      role="button"
                      tabIndex={0}
                      aria-label={`Open bill photo ${idx + 1}`}
                      onClick={() => openLightbox(images, idx)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openLightbox(images, idx);
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveImage(idx);
                      }}
                      className="ae-btn-delete absolute top-1.5 right-1.5 bg-[var(--ae-rose)] hover:brightness-110 text-white w-6 h-6 rounded-full text-xs flex items-center justify-center shadow transition cursor-pointer"
                      title="Remove Photo"
                      aria-label="Remove Photo"
                    >
                      <i className="fa-solid fa-xmark ae-icon-polished" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[var(--ae-border)]">
          <p className="text-xs text-[var(--ae-text-muted)] flex items-center gap-2">
            <i className="fa-solid fa-cloud-arrow-up text-[var(--ae-coral)] ae-icon-polished" />
            <span>
              Saved instantly on this device and synced live with the cloud when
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
