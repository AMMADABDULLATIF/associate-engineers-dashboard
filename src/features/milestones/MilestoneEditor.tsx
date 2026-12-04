import React, { useEffect, useState } from 'react';
import { DateInput } from '../../components/common/DateInput';
import { useApp } from '../../context/AppContext';
import type { MilestoneRecord } from '../../types';

interface MilestoneEditorProps {
  milestone: MilestoneRecord;
  onClose: () => void;
}

export const MilestoneEditor: React.FC<MilestoneEditorProps> = ({
  milestone,
  onClose,
}) => {
  const { saveMilestoneEntry, showToast, setPageHeaderOverride } = useApp();

  const [name, setName] = useState(milestone.name || '');
  const [startDate, setStartDate] = useState(milestone.startDate || '');
  const [targetDate, setTargetDate] = useState(milestone.targetDate || '');
  const [progress, setProgress] = useState<number>(
    Math.max(0, Math.min(100, Number(milestone.progress) || 0))
  );
  const [status, setStatus] = useState<string>(milestone.status || 'Pending');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPageHeaderOverride({
      crumb: 'Project Milestones',
      title: 'Edit Milestone',
      subtitle: 'Update a saved construction milestone.',
    });
    return () => setPageHeaderOverride(null);
  }, [setPageHeaderOverride]);

  const handleProgressChange = (rawVal: number) => {
    const clamped = Math.max(0, Math.min(100, Number(rawVal) || 0));
    setProgress(clamped);
    if (clamped >= 100) setStatus('Completed');
    else if (clamped > 0) setStatus('In Progress');
    else setStatus('Pending');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      showToast('Please enter a milestone name.');
      return;
    }

    setSaving(true);
    try {
      await saveMilestoneEntry(milestone.id, {
        name: cleanName,
        startDate,
        targetDate,
        progress,
        status,
        updatedAt: new Date().toISOString(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      id="milestone-edit-screen"
      className="space-y-5"
      aria-labelledby="milestone-editor-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onClose} className="ae-btn-white">
          <i className="fa-solid fa-arrow-left text-[var(--ae-coral)] ae-icon-polished" />
          <span>Back to Milestones</span>
        </button>
        <span className="ae-tag ae-tag-coral-soft">
          <i className="fa-solid fa-pen-to-square ae-icon-polished" /> PROJECT
          MANAGEMENT
        </span>
      </div>

      <div className="ae-flow-card p-5 sm:p-6 flex items-center gap-4">
        <div className="w-12 h-12 rounded-full bg-[var(--ae-coral-soft)] text-[var(--ae-coral)] flex items-center justify-center shrink-0">
          <i className="fa-solid fa-flag-checkered text-lg ae-icon-polished" />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-[var(--ae-coral-text)] uppercase tracking-wider">
            Milestone Workspace
          </p>
          <h2
            id="milestone-editor-title"
            className="text-lg sm:text-xl font-bold text-[var(--ae-text)] mt-0.5"
          >
            Edit Milestone
          </h2>
          <p className="text-xs text-[var(--ae-text-muted)] mt-0.5">
            Update the saved milestone details below. Your changes will be saved
            to this site&apos;s milestone record.
          </p>
        </div>
      </div>

      <form
        id="milestone-edit-screen-form"
        onSubmit={handleSubmit}
        className="ae-flow-card p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-center gap-3 pb-3 border-b border-[var(--ae-border)]">
          <span className="ae-count-badge !w-7 !h-7">01</span>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-[var(--ae-text)]">
              Milestone details
            </h3>
            <p className="text-xs text-[var(--ae-text-muted)]">
              Review and update the activity information.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
          <div className="sm:col-span-2">
            <label htmlFor="milestone-screen-name" className="ae-field-label">
              Milestone Name <span className="text-[var(--ae-rose)]">*</span>
            </label>
            <input
              id="milestone-screen-name"
              type="text"
              required
              maxLength={180}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Foundation & Excavation"
              className="ae-input"
            />
          </div>

          <div>
            <label
              htmlFor="milestone-screen-start-date"
              className="ae-field-label"
            >
              Start Date
            </label>
            <DateInput
              id="milestone-screen-start-date"
              value={startDate}
              onChange={setStartDate}
              placeholder="Select start date"
              className="ae-input"
            />
          </div>

          <div>
            <label
              htmlFor="milestone-screen-target-date"
              className="ae-field-label"
            >
              Target Completion Date
            </label>
            <DateInput
              id="milestone-screen-target-date"
              value={targetDate}
              onChange={setTargetDate}
              placeholder="Select target date"
              className="ae-input"
            />
          </div>

          <div>
            <label
              htmlFor="milestone-screen-progress-range"
              className="ae-field-label justify-between"
            >
              <span>Progress</span>
              <span
                id="milestone-screen-progress-label"
                className="ae-tag ae-tag-coral-soft !py-0.5 !px-2 tabular-nums"
              >
                {progress}%
              </span>
            </label>
            <div className="pt-2">
              <input
                id="milestone-screen-progress-range"
                type="range"
                min="0"
                max="100"
                value={progress}
                onChange={(e) => handleProgressChange(Number(e.target.value))}
                className="ae-range-slider"
              />
              <div className="flex justify-between text-[11px] text-[var(--ae-text-muted)] mt-1.5">
                <span>0% · Not started</span>
                <span>100% · Complete</span>
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="milestone-screen-progress-input"
              className="ae-field-label"
            >
              Progress (%)
            </label>
            <input
              id="milestone-screen-progress-input"
              type="number"
              min="0"
              max="100"
              value={progress}
              onChange={(e) => handleProgressChange(Number(e.target.value))}
              className="ae-input font-bold tabular-nums"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="milestone-screen-status" className="ae-field-label">
              Current Status
            </label>
            <select
              id="milestone-screen-status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="ae-input"
            >
              <option value="Pending">Pending</option>
              <option value="In Progress">In Progress</option>
              <option value="Completed">Completed</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[var(--ae-border)]">
          <p className="text-xs text-[var(--ae-text-muted)] flex items-center gap-2">
            <i className="fa-solid fa-cloud-arrow-up text-[var(--ae-coral)] ae-icon-polished" />
            <span>
              Changes are saved to the active site&apos;s milestone record.
            </span>
          </p>
          <div className="flex items-center gap-2.5 justify-end">
            <button type="button" onClick={onClose} className="ae-btn-white">
              Cancel
            </button>
            <button
              type="submit"
              id="milestone-screen-save-btn"
              disabled={saving}
              className="ae-btn-ink"
            >
              <i
                className={`fa-solid ${
                  saving ? 'fa-circle-notch fa-spin' : 'fa-check'
                } ae-icon-polished`}
              />
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </div>
        </div>
      </form>
    </section>
  );
};
