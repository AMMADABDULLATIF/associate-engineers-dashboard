import React, { useMemo, useState } from 'react';
import { DateInput } from '../../components/common/DateInput';
import { Pagination } from '../../components/common/Pagination';
import { PAGE_SIZES } from '../../constants/defaults';
import { useApp } from '../../context/AppContext';
import { usePagination } from '../../hooks/usePagination';
import type { MilestoneRecord } from '../../types';
import { MilestoneEditor } from './MilestoneEditor';

const MILESTONE_CHIPS = [
  'Foundation & Excavation',
  'Structural Framing / Columns',
  'Brick / Block Masonry',
  'Plastering & Finishing',
  'Roof Slab / Waterproofing',
  'Electrical & Plumbing Rough-in',
  'Flooring & Tiling',
  'Final Paint & Handover',
];

type GroupKey = 'In Progress' | 'Pending' | 'Completed';

export const MilestonesTab: React.FC = () => {
  const { milestones, saveMilestoneEntry, deleteMilestoneEntry, showToast } =
    useApp();

  const [editingMilestone, setEditingMilestone] =
    useState<MilestoneRecord | null>(null);

  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [progress, setProgress] = useState<number>(0);
  const [status, setStatus] = useState<string>('Pending');

  const [showAddForm, setShowAddForm] = useState(true);
  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<GroupKey, boolean>
  >({
    'In Progress': false,
    Pending: false,
    Completed: false,
  });

  const stats = useMemo(() => {
    let totalProgress = 0;
    let inProgress = 0;
    let completed = 0;
    milestones.forEach((m) => {
      totalProgress += Number(m.progress) || 0;
      if (m.status === 'In Progress') inProgress++;
      if (m.status === 'Completed') completed++;
    });
    const overall =
      milestones.length > 0 ? Math.round(totalProgress / milestones.length) : 0;
    return {
      overall,
      total: milestones.length,
      inProgress,
      completed,
    };
  }, [milestones]);

  const sortedMilestones = useMemo(() => {
    const statusOrder: Record<string, number> = {
      'In Progress': 0,
      Pending: 1,
      Completed: 2,
    };
    return [...milestones].sort(
      (a, b) => (statusOrder[a.status] ?? 0) - (statusOrder[b.status] ?? 0)
    );
  }, [milestones]);

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    totalItems,
    startIndex,
    endIndex,
    paginatedItems,
  } = usePagination(sortedMilestones, PAGE_SIZES.MILESTONES);

  const groupedMilestones = useMemo(() => {
    const groups: Record<GroupKey, MilestoneRecord[]> = {
      'In Progress': [],
      Pending: [],
      Completed: [],
    };
    paginatedItems.forEach((m) => {
      if (m.status === 'In Progress') groups['In Progress'].push(m);
      else if (m.status === 'Completed') groups.Completed.push(m);
      else groups.Pending.push(m);
    });
    return groups;
  }, [paginatedItems]);

  const handleProgressChange = (rawVal: number) => {
    const clamped = Math.max(0, Math.min(100, Number(rawVal) || 0));
    setProgress(clamped);
    if (clamped >= 100) setStatus('Completed');
    else if (clamped > 0) setStatus('In Progress');
    else setStatus('Pending');
  };

  const handleCreateMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      showToast('Please enter a milestone name.');
      return;
    }

    const docId = 'milestone_' + Date.now();
    await saveMilestoneEntry(docId, {
      name: cleanName,
      startDate,
      targetDate,
      progress: Math.max(0, Math.min(100, progress)),
      status,
      updatedAt: new Date().toISOString(),
    });

    setName('');
    setStartDate('');
    setTargetDate('');
    setProgress(0);
    setStatus('Pending');
  };

  const handleQuickProgress = async (
    milestone: MilestoneRecord,
    newProgress: number
  ) => {
    const nextStatus =
      newProgress >= 100
        ? 'Completed'
        : newProgress > 0
        ? 'In Progress'
        : 'Pending';
    await saveMilestoneEntry(milestone.id, {
      name: milestone.name,
      startDate: milestone.startDate || '',
      targetDate: milestone.targetDate || '',
      progress: newProgress,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    });
    showToast(`Milestone progress updated to ${newProgress}%!`);
  };

  const toggleGroup = (key: GroupKey) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  if (editingMilestone) {
    return (
      <div id="tab-content-milestones" className="space-y-6">
        <MilestoneEditor
          milestone={editingMilestone}
          onClose={() => {
            setEditingMilestone(null);
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
        />
      </div>
    );
  }

  const groupMeta: Array<{
    key: GroupKey;
    label: string;
    tagClass: string;
    icon: string;
  }> = [
    {
      key: 'In Progress',
      label: 'In Progress',
      tagClass: 'ae-tag-lavender-soft',
      icon: 'fa-spinner',
    },
    {
      key: 'Pending',
      label: 'To Do / Pending',
      tagClass: 'ae-tag-coral-soft',
      icon: 'fa-circle',
    },
    {
      key: 'Completed',
      label: 'Completed / Ready',
      tagClass: 'ae-tag-mint',
      icon: 'fa-circle-check',
    },
  ];

  return (
    <div id="tab-content-milestones" className="space-y-5">
      {/* Overall Project Completion Gauge */}
      <div className="ae-flow-card p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-full bg-[var(--ae-coral-soft)] text-[var(--ae-coral)] flex items-center justify-center shrink-0">
              <i className="fa-solid fa-chart-line text-base ae-icon-polished" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-[var(--ae-text)] text-base sm:text-lg leading-snug">
                Overall Project Completion
              </h3>
              <p className="text-xs text-[var(--ae-text-muted)] mt-0.5">
                Aggregate progress of all construction milestones
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="ae-btn-ink shrink-0 w-full sm:w-auto"
          >
            <i
              className={`fa-solid ${
                showAddForm ? 'fa-chevron-up' : 'fa-plus'
              } ae-icon-polished`}
            />
            <span>{showAddForm ? 'Hide Add Form' : 'Add Milestone'}</span>
          </button>
        </div>

        <div className="flex items-end gap-4 mt-5">
          <div className="shrink-0">
            <span
              id="overall-progress-percentage"
              className="text-4xl sm:text-5xl font-extrabold text-[var(--ae-coral-text)] tabular-nums"
            >
              {stats.overall}
            </span>
            <span className="text-xl sm:text-2xl font-bold text-[var(--ae-coral-text)]">
              %
            </span>
          </div>
          <div className="flex-grow pb-1.5 min-w-0">
            <div className="ae-progress-track !h-3">
              <div
                id="overall-progress-bar"
                className="ae-progress-fill"
                style={{ width: `${stats.overall}%` }}
              />
            </div>
            <div className="flex justify-between text-[10.5px] text-[var(--ae-text-muted)] font-medium mt-1.5 tabular-nums">
              <span>0%</span>
              <span>25%</span>
              <span>50%</span>
              <span>75%</span>
              <span>100%</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 mt-5">
          <div className="ae-sub-card p-3.5 text-center">
            <div
              className="text-xl font-bold text-[var(--ae-text)] tabular-nums"
              id="milestone-total-count"
            >
              {stats.total}
            </div>
            <div className="text-[11px] font-medium text-[var(--ae-text-muted)] mt-0.5">
              Total
            </div>
          </div>
          <div className="ae-sub-card p-3.5 text-center">
            <div
              className="text-xl font-bold text-[var(--ae-lavender-text)] tabular-nums"
              id="milestone-inprogress-count"
            >
              {stats.inProgress}
            </div>
            <div className="text-[11px] font-medium text-[var(--ae-lavender-text)] mt-0.5">
              In Progress
            </div>
          </div>
          <div className="ae-sub-card p-3.5 text-center">
            <div
              className="text-xl font-bold text-[var(--ae-mint)] tabular-nums"
              id="milestone-completed-count"
            >
              {stats.completed}
            </div>
            <div className="text-[11px] font-medium text-[var(--ae-mint)] mt-0.5">
              Completed
            </div>
          </div>
        </div>
      </div>

      {/* Add Milestone Form Card */}
      <div className="ae-flow-card p-5 sm:p-6">
        <div
          className={`flex items-center justify-between gap-3 ${
            showAddForm ? 'mb-4 pb-3 border-b border-[var(--ae-border)]' : ''
          }`}
        >
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
          >
            <i
              className={`fa-solid ${
                showAddForm ? 'fa-chevron-up' : 'fa-chevron-down'
              } text-xs text-[var(--ae-text-muted)]`}
            />
            <div>
              <h3 className="font-bold text-[var(--ae-text)] text-base flex items-center gap-2">
                Add New Milestone
              </h3>
              <p className="text-xs text-[var(--ae-text-muted)]">
                Define a major construction milestone and track its progress
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="ae-icon-circle-btn shrink-0"
            title={showAddForm ? 'Collapse form' : 'Expand form'}
          >
            <i className={`fa-solid ${showAddForm ? 'fa-minus' : 'fa-plus'} text-xs`} />
          </button>
        </div>

        {showAddForm && (
          <>
            <div className="space-y-2 mb-4">
              <span className="text-[11px] font-semibold text-[var(--ae-text-muted)] block">
                Quick suggestions (click to fill):
              </span>
              <div className="flex flex-wrap gap-2">
                {MILESTONE_CHIPS.map((chip) => {
                  const active =
                    name.trim().toLowerCase() === chip.toLowerCase();
                  return (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setName(chip)}
                      className={
                        active
                          ? 'ae-btn-coral !min-h-[30px] !px-3 text-[11.5px]'
                          : 'ae-btn-white !min-h-[30px] !px-3 text-[11.5px]'
                      }
                    >
                      {chip}
                    </button>
                  );
                })}
              </div>
            </div>

            <form
              id="milestone-form"
              onSubmit={handleCreateMilestone}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="milestone-name" className="ae-field-label">
                    <i className="fa-solid fa-flag-checkered text-[var(--ae-coral)] ae-icon-polished" />
                    Milestone Name *
                  </label>
                  <input
                    type="text"
                    id="milestone-name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Foundation & Excavation"
                    className="ae-input"
                  />
                </div>

                <div>
                  <label
                    htmlFor="milestone-start-date"
                    className="ae-field-label"
                  >
                    <i className="fa-solid fa-calendar-plus text-[var(--ae-coral)] ae-icon-polished" />
                    Start Date
                  </label>
                  <DateInput
                    id="milestone-start-date"
                    value={startDate}
                    onChange={setStartDate}
                    placeholder="Select start date"
                    className="ae-input"
                  />
                </div>

                <div>
                  <label
                    htmlFor="milestone-target-date"
                    className="ae-field-label"
                  >
                    <i className="fa-solid fa-calendar-check text-[var(--ae-coral)] ae-icon-polished" />
                    Target Completion Date
                  </label>
                  <DateInput
                    id="milestone-target-date"
                    value={targetDate}
                    onChange={setTargetDate}
                    placeholder="Select target date"
                    className="ae-input"
                  />
                </div>

                <div>
                  <label
                    htmlFor="milestone-progress-range"
                    className="ae-field-label"
                  >
                    <i className="fa-solid fa-chart-simple text-[var(--ae-coral)] ae-icon-polished" />
                    Progress (%)
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      id="milestone-progress-range"
                      min="0"
                      max="100"
                      value={progress}
                      onChange={(e) =>
                        handleProgressChange(Number(e.target.value))
                      }
                      className="ae-range-slider flex-grow"
                    />
                    <input
                      type="number"
                      id="milestone-progress-input"
                      min="0"
                      max="100"
                      value={progress}
                      onChange={(e) =>
                        handleProgressChange(Number(e.target.value))
                      }
                      className="ae-input !w-20 text-center font-bold tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="milestone-status" className="ae-field-label">
                    <i className="fa-solid fa-circle-half-stroke text-[var(--ae-coral)] ae-icon-polished" />
                    Status
                  </label>
                  <select
                    id="milestone-status"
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

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="submit"
                  id="milestone-submit-btn"
                  className="ae-btn-ink w-full sm:w-auto"
                >
                  <i className="fa-solid fa-plus ae-icon-polished" />
                  <span id="milestone-submit-text">Add Milestone</span>
                </button>
              </div>
            </form>
          </>
        )}
      </div>

      {/* Grouped Flowtask-Style Milestone Tracker */}
      <div id="milestones-list" className="space-y-4">
        {paginatedItems.length === 0 ? (
          <div className="ae-flow-card p-8 text-center text-[var(--ae-text-muted)]">
            <i className="fa-solid fa-list-check text-3xl mb-3 opacity-60 ae-icon-polished" />
            <p className="font-semibold text-sm text-[var(--ae-text)]">
              No milestones added yet.
            </p>
            <p className="text-xs mt-1">
              Use the form above to add your first construction milestone.
            </p>
          </div>
        ) : (
          groupMeta.map(({ key, label, tagClass, icon }) => {
            const list = groupedMilestones[key];
            if (list.length === 0) return null;
            const isCollapsed = collapsedGroups[key];

            return (
              <div key={key} className="ae-flow-card p-5 sm:p-6">
                <div
                  className={`flex items-center justify-between gap-3 ${
                    !isCollapsed
                      ? 'mb-4 pb-3 border-b border-[var(--ae-border)]'
                      : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleGroup(key)}
                    className="flex items-center gap-2.5 cursor-pointer"
                  >
                    <i
                      className={`fa-solid ${
                        isCollapsed ? 'fa-chevron-down' : 'fa-chevron-up'
                      } text-xs text-[var(--ae-text-muted)]`}
                    />
                    <h3 className="font-bold text-[var(--ae-text)] text-base">
                      {label}
                    </h3>
                    <span className="ae-count-badge">{list.length}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setStatus(key);
                      setShowAddForm(true);
                      document
                        .getElementById('milestone-name')
                        ?.focus({ preventScroll: false });
                    }}
                    className="ae-icon-circle-btn"
                    title={`Add ${label} milestone`}
                  >
                    <i className="fa-solid fa-plus text-xs" />
                  </button>
                </div>

                {!isCollapsed && (
                  <div className="space-y-3">
                    {list.map((milestone) => {
                      const prog = Number(milestone.progress) || 0;
                      const isOverdue = Boolean(
                        milestone.targetDate &&
                          milestone.status !== 'Completed' &&
                          new Date(milestone.targetDate) < new Date()
                      );

                      return (
                        <div
                          key={milestone.id}
                          className="ae-sub-card p-4 space-y-3 hover:border-[rgba(239,100,65,0.28)] transition"
                        >
                          <div className="flex flex-wrap justify-between items-start gap-2.5">
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="w-8 h-8 rounded-full bg-[var(--ae-surface-solid)] border border-[var(--ae-border)] flex items-center justify-center shrink-0 mt-0.5">
                                <i
                                  className={`fa-solid ${icon} text-xs ${
                                    milestone.status === 'Completed'
                                      ? 'text-[var(--ae-mint)]'
                                      : milestone.status === 'In Progress'
                                      ? 'text-[var(--ae-lavender-text)]'
                                      : 'text-[var(--ae-coral)]'
                                  } ae-icon-polished`}
                                />
                              </div>
                              <div className="min-w-0">
                                <h4 className="font-bold text-[var(--ae-text)] text-sm sm:text-[15px] break-words">
                                  {milestone.name}
                                </h4>
                                <div className="flex flex-wrap items-center gap-2 mt-1 text-[11.5px] text-[var(--ae-text-muted)]">
                                  {milestone.startDate && (
                                    <span className="tabular-nums">
                                      <i className="fa-solid fa-play mr-1 text-[var(--ae-coral)] ae-icon-polished" />
                                      {milestone.startDate}
                                    </span>
                                  )}
                                  {milestone.targetDate && (
                                    <span
                                      className={`tabular-nums ${
                                        isOverdue
                                          ? 'text-[var(--ae-rose)] font-semibold'
                                          : ''
                                      }`}
                                    >
                                      <i className="fa-solid fa-flag mr-1 ae-icon-polished" />
                                      {milestone.targetDate}
                                      {isOverdue ? ' · Overdue' : ''}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className={`ae-tag ${tagClass}`}>
                                <i
                                  className={`fa-solid ${icon} ae-icon-polished`}
                                />
                                {milestone.status}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMilestone(milestone);
                                  window.scrollTo({ top: 0, behavior: 'auto' });
                                }}
                                className="ae-icon-circle-btn ae-btn-edit"
                                title="Edit Milestone"
                              >
                                <i className="fa-solid fa-pen-to-square text-xs ae-icon-polished" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  deleteMilestoneEntry(milestone.id)
                                }
                                className="ae-icon-circle-btn ae-btn-delete hover:!text-[var(--ae-rose)]"
                                title="Delete Milestone"
                              >
                                <i className="fa-solid fa-trash-can text-xs ae-icon-polished" />
                              </button>
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex justify-between items-center text-xs">
                              <span className="text-[var(--ae-text-muted)] font-medium">
                                Progress
                              </span>
                              <span className="font-bold text-[var(--ae-text)] tabular-nums">
                                {prog}%
                              </span>
                            </div>
                            <div className="ae-progress-track">
                              <div
                                className={
                                  prog >= 100
                                    ? 'h-full rounded-full bg-[var(--ae-mint)] transition-all'
                                    : 'ae-progress-fill'
                                }
                                style={{ width: `${prog}%` }}
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {[25, 50, 75].map((pct) => (
                              <button
                                key={pct}
                                type="button"
                                disabled={prog >= pct}
                                onClick={() =>
                                  handleQuickProgress(milestone, pct)
                                }
                                className="ae-btn-white ae-quick-prog-btn !min-h-[28px] !px-3 text-[11px]"
                              >
                                +{pct}%
                              </button>
                            ))}
                            <button
                              type="button"
                              disabled={prog >= 100}
                              onClick={() =>
                                handleQuickProgress(milestone, 100)
                              }
                              className="ae-btn-mint ae-mark-complete-btn !min-h-[28px] !px-3 text-[11px]"
                            >
                              <i className="fa-solid fa-check text-[10px]" />
                              <span>Mark Complete</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}

        {totalPages > 1 && (
          <div className="ae-flow-card px-5 pb-5 pt-1">
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={totalItems}
              startIndex={startIndex}
              endIndex={endIndex}
              itemLabel="milestones"
              onPageChange={setCurrentPage}
            />
          </div>
        )}
      </div>
    </div>
  );
};
export default MilestonesTab;
