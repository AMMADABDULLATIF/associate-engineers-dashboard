import React, { useEffect, useMemo, useState } from 'react';
import { DateInput } from '../../components/common/DateInput';
import {
  MATERIAL_NAME_SUGGESTIONS,
  QUICK_MATERIAL_PRESETS,
  SITE_STORAGE_CATEGORIES,
  SUPPLIER_SUGGESTIONS,
  UNIT_SUGGESTIONS,
} from '../../constants/defaults';
import { useApp } from '../../context/AppContext';
import {
  getCumulativeMaterialStats,
  getLocalTodayDate,
} from '../../services/storage';
import type { MaterialEntry } from '../../types';

interface MaterialEditorProps {
  entry: MaterialEntry | null;
  returnTo: 'main' | 'balance';
  onClose: () => void;
}

export const MaterialEditor: React.FC<MaterialEditorProps> = ({
  entry,
  returnTo,
  onClose,
}) => {
  const {
    materials,
    activeSite,
    saveMaterialEntry,
    setFormDirty,
    showToast,
  } = useApp();

  const [materialName, setMaterialName] = useState(entry?.materialName || '');
  const [category, setCategory] = useState(entry?.category || '');
  const [unit, setUnit] = useState(entry?.unit || '');
  const [date, setDate] = useState(entry?.date || getLocalTodayDate());
  const [openingStock, setOpeningStock] = useState(
    entry ? String(entry.openingStock ?? 0) : '0'
  );
  const [receivedQty, setReceivedQty] = useState(
    entry ? String(entry.receivedQty ?? 0) : '0'
  );
  const [usedQty, setUsedQty] = useState(
    entry ? String(entry.usedQty ?? 0) : '0'
  );
  const [minAlertLimit, setMinAlertLimit] = useState(
    entry ? String(entry.minAlertLimit ?? 0) : '0'
  );
  const [supplier, setSupplier] = useState(entry?.supplier || '');
  const [note, setNote] = useState(entry?.note || '');
  const [openingHint, setOpeningHint] = useState(
    entry ? 'Editing existing record' : 'Auto-calculated'
  );

  useEffect(() => {
    setFormDirty('material-form', true);
    return () => {
      setFormDirty('material-form', false);
    };
  }, [setFormDirty]);

  const cumulativeStats = useMemo(
    () => getCumulativeMaterialStats(materials),
    [materials]
  );

  const allMaterialSuggestions = useMemo(() => {
    const set = new Set<string>(MATERIAL_NAME_SUGGESTIONS);
    materials.forEach((m) => {
      if (m.materialName && m.materialName.trim()) {
        set.add(m.materialName.trim());
      }
    });
    return Array.from(set);
  }, [materials]);

  const allSupplierSuggestions = useMemo(() => {
    const set = new Set<string>(SUPPLIER_SUGGESTIONS);
    materials.forEach((m) => {
      if (m.supplier && m.supplier.trim()) {
        set.add(m.supplier.trim());
      }
    });
    return Array.from(set);
  }, [materials]);

  const applyPreviousMaterialDefaults = (nameVal: string) => {
    if (entry) return;
    const key = nameVal.trim().toLowerCase();
    if (!key) {
      setOpeningHint('Auto-calculated');
      return;
    }
    const existing = cumulativeStats.find((s) => s.key === key);
    if (existing) {
      setCategory((prev) => prev.trim() || existing.category || '');
      setUnit((prev) => prev.trim() || existing.unit || '');
      setOpeningStock((prev) => {
        const currentVal = parseFloat(prev);
        if (!prev || currentVal === 0) {
          setOpeningHint(
            `Carried from previous balance (${existing.currentBalance} ${existing.unit})`
          );
          return String(existing.currentBalance);
        }
        return prev;
      });
      setMinAlertLimit((prev) => {
        const currentVal = parseFloat(prev);
        if ((!prev || currentVal === 0) && existing.minAlertLimit > 0) {
          return String(existing.minAlertLimit);
        }
        return prev;
      });
    } else {
      setOpeningHint('Auto-calculated');
    }
  };

  const handleMaterialNameChange = (value: string) => {
    setMaterialName(value);
    applyPreviousMaterialDefaults(value);
  };

  const handleSelectPreset = (
    name: string,
    presetCat: string,
    presetUnit: string
  ) => {
    setMaterialName(name);
    setCategory(presetCat);
    setUnit(presetUnit);
    if (!entry) {
      const key = name.trim().toLowerCase();
      const existing = cumulativeStats.find((s) => s.key === key);
      if (existing) {
        setOpeningStock(String(existing.currentBalance));
        setOpeningHint(
          `Carried from previous balance (${existing.currentBalance} ${existing.unit})`
        );
        if (existing.minAlertLimit > 0) {
          setMinAlertLimit(String(existing.minAlertLimit));
        }
      } else {
        setOpeningHint('Auto-calculated');
      }
    }
  };

  const openingNum = parseFloat(openingStock) || 0;
  const receivedNum = parseFloat(receivedQty) || 0;
  const usedNum = parseFloat(usedQty) || 0;
  const minAlertNum = parseFloat(minAlertLimit) || 0;
  const liveBalance =
    Math.round((openingNum + receivedNum - usedNum) * 100) / 100;
  const isLiveLowStock = minAlertNum > 0 && liveBalance < minAlertNum;
  const displayUnit = unit.trim() || 'Bags';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = materialName.trim();
    const cleanUnit = unit.trim();
    if (!cleanName) {
      showToast('Please enter a material name.');
      return;
    }
    if (!cleanUnit) {
      showToast('Please enter a measurement unit.');
      return;
    }

    const docId = entry?.id || 'mat_' + Date.now();
    const payload: MaterialEntry = {
      id: docId,
      materialName: cleanName,
      category: category.trim() || 'Civil & Structural',
      unit: cleanUnit,
      date: date || getLocalTodayDate(),
      openingStock: Math.round(openingNum * 100) / 100,
      receivedQty: Math.round(receivedNum * 100) / 100,
      usedQty: Math.round(usedNum * 100) / 100,
      balance: liveBalance,
      minAlertLimit: Math.round(minAlertNum * 100) / 100,
      supplier: supplier.trim(),
      note: note.trim(),
      ...(activeSite?.id ? { siteId: activeSite.id } : {}),
      ...(activeSite?.name ? { siteName: activeSite.name } : {}),
      ...(entry?.supervisor ? { supervisor: entry.supervisor } : {}),
      updatedAt: new Date().toISOString(),
    };

    saveMaterialEntry(docId, payload);
    setFormDirty('material-form', false);
    onClose();
  };

  const backLabel =
    returnTo === 'balance' ? 'Back to Balance Sheet' : 'Back to Site Store';

  return (
    <section
      id="material-edit-screen"
      className="space-y-5"
      aria-labelledby="material-editor-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onClose} className="ae-btn-white">
          <i className="fa-solid fa-arrow-left text-[var(--ae-coral)] ae-icon-polished" />
          <span>{backLabel}</span>
        </button>
        <span className="ae-tag ae-tag-coral-soft">SITE STORE &amp; MATERIALS</span>
      </div>

      <div className="ae-flow-card p-5 sm:p-6 flex items-center gap-4">
        <div className="w-12 h-12 rounded-full bg-[var(--ae-coral-soft)] text-[var(--ae-coral)] flex items-center justify-center shrink-0">
          <i className="fa-solid fa-boxes-stacked text-lg ae-icon-polished" />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-[var(--ae-coral-text)] uppercase tracking-wider">
            Site Store Workspace
          </p>
          <h2
            id="material-editor-title"
            className="text-lg sm:text-xl font-bold text-[var(--ae-text)] mt-0.5"
          >
            {entry ? 'Edit Material' : 'Add Material'}
          </h2>
          <p className="text-xs text-[var(--ae-text-muted)] mt-0.5">
            Record incoming material deliveries, site consumption, and minimum
            stock safety thresholds.
          </p>
        </div>
      </div>

      <form
        id="material-form"
        onSubmit={handleSubmit}
        className="space-y-5"
      >
        {/* Section 01: Material Details */}
        <div className="ae-flow-card p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-3 pb-3 border-b border-[var(--ae-border)]">
            <span className="ae-count-badge !w-7 !h-7">01</span>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-[var(--ae-text)]">
                Material Details
              </h3>
              <p className="text-xs text-[var(--ae-text-muted)]">
                Identify the construction material, category, unit, and
                transaction date.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-[11px] font-semibold text-[var(--ae-text-muted)] block">
              Quick suggestions (click to fill):
            </span>
            <div className="flex flex-wrap gap-2">
              {QUICK_MATERIAL_PRESETS.map((preset) => {
                const active =
                  materialName.trim().toLowerCase() ===
                  preset.name.toLowerCase();
                return (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() =>
                      handleSelectPreset(
                        preset.name,
                        preset.category,
                        preset.unit
                      )
                    }
                    className={
                      active
                        ? 'ae-btn-coral !min-h-[30px] !px-3 text-[11.5px]'
                        : 'ae-btn-white !min-h-[30px] !px-3 text-[11.5px]'
                    }
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
            <div className="sm:col-span-2">
              <label
                htmlFor="mat-form-name"
                className="ae-field-label justify-between"
              >
                <span>
                  Material Name <span className="text-[var(--ae-rose)]">*</span>
                </span>
                <span className="ae-tag ae-tag-coral-soft !py-0.5 !px-2 text-[10px]">
                  Required
                </span>
              </label>
              <input
                type="text"
                id="mat-form-name"
                list="material-suggestions"
                required
                value={materialName}
                onChange={(e) => handleMaterialNameChange(e.target.value)}
                placeholder="Search or enter material name (e.g. Cement (OPC - 50kg Bags))"
                autoComplete="off"
                className="ae-input"
              />
              <datalist id="material-suggestions">
                {allMaterialSuggestions.map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="mat-form-category" className="ae-field-label">
                Material Category
              </label>
              <input
                type="text"
                id="mat-form-category"
                list="category-suggestions"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Select or enter category"
                className="ae-input"
              />
              <datalist id="category-suggestions">
                {SITE_STORAGE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="mat-form-unit"
                className="ae-field-label justify-between"
              >
                <span>
                  Measurement Unit{' '}
                  <span className="text-[var(--ae-rose)]">*</span>
                </span>
                <span className="ae-tag ae-tag-coral-soft !py-0.5 !px-2 text-[10px]">
                  Required
                </span>
              </label>
              <input
                type="text"
                id="mat-form-unit"
                list="unit-suggestions"
                required
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="Select or type unit (e.g. Bags, Tons, Cft)"
                className="ae-input"
              />
              <datalist id="unit-suggestions">
                {UNIT_SUGGESTIONS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="mat-form-date" className="ae-field-label">
                Material Date <span className="text-[var(--ae-rose)]">*</span>
              </label>
              <DateInput
                id="mat-form-date"
                required
                value={date}
                onChange={setDate}
                className="ae-input"
              />
            </div>
          </div>
        </div>

        {/* Section 02: Stock & Quantity */}
        <div className="ae-flow-card p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--ae-border)]">
            <div className="flex items-center gap-3">
              <span className="ae-count-badge !w-7 !h-7">02</span>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-[var(--ae-text)]">
                  Stock &amp; Quantity
                </h3>
                <p className="text-xs text-[var(--ae-text-muted)]">
                  Enter opening balance, incoming receipt, site consumption, and
                  alert threshold.
                </p>
              </div>
            </div>
            <span
              id="mat-auto-opening-hint"
              className="ae-tag ae-tag-lavender-soft"
            >
              {openingHint}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label htmlFor="mat-form-opening" className="ae-field-label">
                Opening Stock
              </label>
              <input
                type="number"
                id="mat-form-opening"
                step="any"
                min="0"
                value={openingStock}
                onChange={(e) => setOpeningStock(e.target.value)}
                placeholder="0"
                className="ae-input tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="mat-form-received"
                className="ae-field-label text-[var(--ae-mint)]"
              >
                Received (+In)
              </label>
              <input
                type="number"
                id="mat-form-received"
                step="any"
                min="0"
                value={receivedQty}
                onChange={(e) => setReceivedQty(e.target.value)}
                placeholder="0"
                className="ae-input tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="mat-form-used"
                className="ae-field-label text-[var(--ae-coral-text)]"
              >
                Used (-Out)
              </label>
              <input
                type="number"
                id="mat-form-used"
                step="any"
                min="0"
                value={usedQty}
                onChange={(e) => setUsedQty(e.target.value)}
                placeholder="0"
                className="ae-input tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="mat-form-min-alert"
                className="ae-field-label text-[var(--ae-rose)]"
              >
                Min Alert Limit
              </label>
              <input
                type="number"
                id="mat-form-min-alert"
                step="any"
                min="0"
                value={minAlertLimit}
                onChange={(e) => setMinAlertLimit(e.target.value)}
                placeholder="0"
                className="ae-input tabular-nums"
              />
            </div>
          </div>

          {/* Live Calculated Balance Bar */}
          <div className="ae-sub-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[var(--ae-text-muted)] flex flex-wrap items-center gap-2">
              <span>Balance Formula:</span>
              <code className="px-2.5 py-1 rounded-full bg-[var(--ae-surface-solid)] border border-[var(--ae-border)] text-[var(--ae-text)] font-medium text-[11px]">
                Opening + Received - Used
              </code>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="text-xs text-[var(--ae-text-muted)] font-semibold">
                Current Balance:
              </span>
              <span
                id="mat-live-balance-badge"
                className={`ae-tag text-sm !px-3.5 !py-1.5 font-bold tabular-nums ${
                  isLiveLowStock ? 'ae-tag-rose' : 'ae-tag-mint'
                }`}
              >
                {liveBalance} {displayUnit}
              </span>
            </div>
          </div>

          {isLiveLowStock && (
            <div
              id="mat-live-low-stock-warning"
              className="rounded-2xl px-4 py-3 text-xs text-[var(--ae-rose)] bg-[var(--ae-rose-soft)] border border-[rgba(225,29,72,0.2)] flex items-center gap-2.5"
            >
              <i className="fa-solid fa-triangle-exclamation ae-icon-polished" />
              <span>
                <strong>Low Stock Alert:</strong> Calculated balance is below
                the minimum safety threshold.
              </span>
            </div>
          )}
        </div>

        {/* Section 03: Supplier & Remarks */}
        <div className="ae-flow-card p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-3 pb-3 border-b border-[var(--ae-border)]">
            <span className="ae-count-badge !w-7 !h-7">03</span>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-[var(--ae-text)]">
                Supplier &amp; Remarks
              </h3>
              <p className="text-xs text-[var(--ae-text-muted)]">
                Optional supplier details and site delivery or consumption
                notes.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
            <div>
              <label htmlFor="mat-form-supplier" className="ae-field-label">
                Supplier / Vendor Name
              </label>
              <input
                type="text"
                id="mat-form-supplier"
                list="supplier-suggestions"
                autoComplete="off"
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                placeholder="Select or type supplier (e.g. Bestway Cement)"
                className="ae-input"
              />
              <datalist id="supplier-suggestions">
                {allSupplierSuggestions.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>
            <div>
              <label htmlFor="mat-form-note" className="ae-field-label">
                Note / Delivery Remarks
              </label>
              <input
                type="text"
                id="mat-form-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Batch 4 for 3rd floor slab casting"
                className="ae-input"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[var(--ae-border)]">
            <p className="text-xs text-[var(--ae-text-muted)] flex items-center gap-2">
              <i className="fa-solid fa-cloud-arrow-up text-[var(--ae-coral)] ae-icon-polished" />
              <span>
                Changes are saved to the active site&apos;s store inventory
                record.
              </span>
            </p>
            <div className="flex items-center gap-2.5 justify-end">
              <button type="button" onClick={onClose} className="ae-btn-white">
                Cancel
              </button>
              <button
                type="submit"
                id="mat-form-save-btn"
                className="ae-btn-ink"
              >
                <i className="fa-solid fa-check ae-icon-polished" />
                <span>{entry ? 'Update Material' : 'Save Material'}</span>
              </button>
            </div>
          </div>
        </div>
      </form>
    </section>
  );
};
