import React, { useEffect, useState } from 'react';
import { DateInput } from '../../components/common/DateInput';
import { useApp } from '../../context/AppContext';
import { getLocalTodayDate } from '../../services/storage';
import type { MachineryRecord } from '../../types';

const EQUIPMENT_CHIPS = [
  'Excavator',
  'Tower Crane',
  'Concrete Mixer',
  'Diesel Generator',
  'Wheel Loader / Dumper',
];

const EQUIPMENT_DATALIST = [
  'Excavator',
  'Tower Crane',
  'Mobile Crane',
  'Concrete Mixer',
  'Concrete Pump',
  'Diesel Generator',
  'Wheel Loader / Dumper',
  'Vibrator Roller / Compactor',
  'Transit Mixer Truck',
];

interface MachineryEditorProps {
  entry: MachineryRecord | null;
  onClose: () => void;
}

export const MachineryEditor: React.FC<MachineryEditorProps> = ({
  entry,
  onClose,
}) => {
  const { saveMachineryEntry, setPageHeaderOverride } = useApp();
  const isEditing = Boolean(entry);

  const [date, setDate] = useState<string>(
    () => entry?.date || getLocalTodayDate()
  );
  const [name, setName] = useState<string>(() => entry?.name || '');
  const [hours, setHours] = useState<string>(() =>
    entry?.hours !== undefined ? String(entry.hours) : ''
  );
  const [fuel, setFuel] = useState<string>(() =>
    entry?.fuel !== undefined ? String(entry.fuel) : ''
  );
  const [remarks, setRemarks] = useState<string>(() => entry?.remarks || '');

  useEffect(() => {
    setPageHeaderOverride({
      crumb: 'Plant & Machinery',
      title: isEditing ? 'Edit Machinery Entry' : 'Add Machinery Entry',
      subtitle: isEditing
        ? 'Update equipment hours, fuel consumption, or operator notes.'
        : 'Record heavy equipment runtime, diesel usage, and operator notes.',
    });
    return () => setPageHeaderOverride(null);
  }, [isEditing, setPageHeaderOverride]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName || !date) return;

    const docId = entry?.id || 'mach_' + Date.now();
    const oldDate = entry?.date || null;

    saveMachineryEntry(
      docId,
      {
        date,
        name: cleanName,
        hours: parseFloat(hours) || 0,
        fuel: parseFloat(fuel) || 0,
        remarks: remarks.trim(),
        supervisor: entry?.supervisor || '',
        updatedAt: new Date().toISOString(),
      },
      oldDate
    );

    onClose();
  };

  return (
    <section
      id="machinery-edit-screen"
      className="space-y-5"
      aria-labelledby="machinery-editor-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onClose} className="ae-btn-white">
          <i className="fa-solid fa-arrow-left text-[var(--ae-coral)] ae-icon-polished" />
          <span>Back to Plant &amp; Machinery</span>
        </button>
        <span className="ae-tag ae-tag-coral-soft">PLANT &amp; MACHINERY</span>
      </div>

      <div className="ae-flow-card p-5 sm:p-6 flex items-center gap-4">
        <div className="w-12 h-12 rounded-full bg-[var(--ae-coral-soft)] text-[var(--ae-coral)] flex items-center justify-center shrink-0">
          <i className="fa-solid fa-truck-monster text-lg ae-icon-polished" />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-[var(--ae-coral-text)] uppercase tracking-wider">
            Machinery Workspace
          </p>
          <h2
            id="machinery-editor-title"
            className="text-lg sm:text-xl font-bold text-[var(--ae-text)] mt-0.5"
          >
            {isEditing ? 'Edit Machinery Entry' : 'Add Machinery Entry'}
          </h2>
          <p className="text-xs text-[var(--ae-text-muted)] mt-0.5">
            Record heavy equipment runtime hours, diesel or fuel consumption,
            and operator notes.
          </p>
        </div>
      </div>

      <form
        id="machinery-form"
        onSubmit={handleSubmit}
        className="ae-flow-card p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-center gap-3 pb-3 border-b border-[var(--ae-border)]">
          <span className="ae-count-badge !w-7 !h-7">01</span>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[var(--ae-text)]">
              Equipment &amp; Fuel Details
            </h3>
            <p className="text-xs text-[var(--ae-text-muted)]">
              Select equipment type, working date, operating hours, and fuel
              usage.
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-[11px] font-semibold text-[var(--ae-text-muted)] block">
            Quick equipment suggestions (click to fill):
          </span>
          <div className="flex flex-wrap gap-2">
            {EQUIPMENT_CHIPS.map((eq) => {
              const active = name.trim().toLowerCase() === eq.toLowerCase();
              return (
                <button
                  key={eq}
                  type="button"
                  onClick={() => setName(eq)}
                  className={
                    active
                      ? 'ae-btn-coral !min-h-[32px] !px-3.5 text-xs'
                      : 'ae-btn-white !min-h-[32px] !px-3.5 text-xs'
                  }
                >
                  {eq}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
          <div>
            <label htmlFor="mach-date" className="ae-field-label justify-between">
              <span>
                Date <span className="text-[var(--ae-rose)]">*</span>
              </span>
              <span className="ae-tag ae-tag-coral-soft !py-0.5 !px-2 text-[10px]">
                Required
              </span>
            </label>
            <DateInput
              id="mach-date"
              required
              value={date}
              onChange={setDate}
              className="ae-input"
            />
          </div>

          <div>
            <label htmlFor="mach-name" className="ae-field-label justify-between">
              <span>
                Equipment Name / Type <span className="text-[var(--ae-rose)]">*</span>
              </span>
              <span className="ae-tag ae-tag-coral-soft !py-0.5 !px-2 text-[10px]">
                Required
              </span>
            </label>
            <input
              type="text"
              id="mach-name"
              list="machinery-suggestions"
              required
              autoComplete="off"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Excavator / Crane / Concrete Mixer / Generator"
              className="ae-input"
            />
            <datalist id="machinery-suggestions">
              {EQUIPMENT_DATALIST.map((eq) => (
                <option key={eq} value={eq} />
              ))}
            </datalist>
          </div>

          <div>
            <label htmlFor="mach-hours" className="ae-field-label">
              Working Hours (Hrs)
            </label>
            <input
              type="number"
              step="0.5"
              min="0"
              id="mach-hours"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
              placeholder="e.g. 8"
              className="ae-input"
            />
          </div>

          <div>
            <label htmlFor="mach-fuel" className="ae-field-label">
              Fuel Consumed (Liters)
            </label>
            <input
              type="number"
              step="0.1"
              min="0"
              id="mach-fuel"
              value={fuel}
              onChange={(e) => setFuel(e.target.value)}
              placeholder="e.g. 45"
              className="ae-input"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="mach-remarks" className="ae-field-label">
              Operator Name &amp; Remarks
            </label>
            <input
              type="text"
              id="mach-remarks"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="e.g. Operator Ahmed / Main foundation digging"
              className="ae-input"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[var(--ae-border)]">
          <p className="text-xs text-[var(--ae-text-muted)] flex items-center gap-2">
            <i className="fa-solid fa-cloud-arrow-up text-[var(--ae-coral)] ae-icon-polished" />
            <span>
              Changes are saved to the active site&apos;s machinery log record.
            </span>
          </p>
          <div className="flex items-center gap-2.5 justify-end">
            <button type="button" onClick={onClose} className="ae-btn-white">
              Cancel
            </button>
            <button
              type="submit"
              id="machinery-save-btn"
              className="ae-btn-ink"
            >
              <i className="fa-solid fa-check ae-icon-polished" />
              <span>{isEditing ? 'Save Changes' : 'Save Entry'}</span>
            </button>
          </div>
        </div>
      </form>
    </section>
  );
};
