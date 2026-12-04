import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DateInput } from '../../components/common/DateInput';
import { DEFAULT_TRADES, WEATHER_OPTIONS } from '../../constants/defaults';
import { useApp } from '../../context/AppContext';
import { compressImageFile } from '../../services/imageUtils';
import {
  clearDailyDraft,
  getDailyDraft,
  getLocalTodayDate,
  saveDailyDraft,
} from '../../services/storage';
import type {
  CompletedTaskRow,
  DelayTaskRow,
  LaborTradeDefinition,
  PendingTaskRow,
} from '../../types';

export const DailyLogTab: React.FC = () => {
  const {
    activeSite,
    logs,
    machinery,
    editingLogId,
    setEditingLogId,
    switchTab,
    saveDailyLogEntry,
    showToast,
    openLightbox,
    setFormDirty,
    adjustImageReads,
  } = useApp();

  const [date, setDate] = useState<string>(() => getLocalTodayDate());
  const [weather, setWeather] = useState<string>('Sunny / Clear');
  const [supervisorName, setSupervisorName] = useState<string>('');
  const [trades, setTrades] = useState<LaborTradeDefinition[]>(() => [
    ...DEFAULT_TRADES,
  ]);
  const [laborValues, setLaborValues] = useState<
    Record<string, { count: number | string; shift: string }>
  >({});
  const [newTradeInput, setNewTradeInput] = useState('');
  const [completedTasks, setCompletedTasks] = useState<CompletedTaskRow[]>([
    { task: '', location: '' },
  ]);
  const [pendingTasks, setPendingTasks] = useState<PendingTaskRow[]>([
    { task: '', targetDate: '' },
  ]);
  const [delays, setDelays] = useState<DelayTaskRow[]>([]);
  const [images, setImages] = useState<string[]>([]);

  // Collapsible section states matching the Flowtask section cards
  const [openSections, setOpenSections] = useState({
    basic: true,
    labour: true,
    completed: true,
    pending: true,
    delays: true,
    photos: true,
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const draftTimerRef = useRef<number | null>(null);
  const initializedSiteRef = useRef<string | null>(null);

  const toggleSection = (key: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const totalLabor = useMemo(() => {
    return trades.reduce((sum, t) => {
      const val = laborValues[t.label]?.count;
      return sum + (parseInt(String(val ?? 0), 10) || 0);
    }, 0);
  }, [trades, laborValues]);

  const completedCount = useMemo(
    () => completedTasks.filter((c) => c.task.trim()).length,
    [completedTasks]
  );

  const pendingCount = useMemo(
    () => pendingTasks.filter((p) => p.task.trim()).length,
    [pendingTasks]
  );

  const existingLogForDate = useMemo(() => {
    if (!date) return undefined;
    return logs.find((l) => l.date === date);
  }, [logs, date]);

  const resetFormFresh = useCallback(() => {
    if (activeSite) clearDailyDraft(activeSite.id);
    setEditingLogId(null);
    setDate(getLocalTodayDate());
    setWeather('Sunny / Clear');
    setSupervisorName('');
    setTrades([...DEFAULT_TRADES]);
    setLaborValues({});
    setNewTradeInput('');
    setCompletedTasks([{ task: '', location: '' }]);
    setPendingTasks([{ task: '', targetDate: '' }]);
    setDelays([]);
    setImages([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setFormDirty('daily-log-form', false);
  }, [activeSite, setEditingLogId, setFormDirty]);

  useEffect(() => {
    if (!activeSite) return;
    if (initializedSiteRef.current === activeSite.id) return;
    initializedSiteRef.current = activeSite.id;

    if (editingLogId) return;
    const draft = getDailyDraft(activeSite.id);
    if (draft) {
      if (draft.editingLogId) setEditingLogId(draft.editingLogId);
      setDate(draft.date || getLocalTodayDate());
      setWeather(draft.weather || 'Sunny / Clear');
      setSupervisorName(draft.supervisor || '');
      if (
        Array.isArray(draft.currentLaborTrades) &&
        draft.currentLaborTrades.length > 0
      ) {
        setTrades(draft.currentLaborTrades);
      }
      setLaborValues(draft.laborCounts || {});
      setCompletedTasks(
        draft.completedTasks?.length
          ? draft.completedTasks
          : [{ task: '', location: '' }]
      );
      setPendingTasks(
        draft.pendingTasks?.length
          ? draft.pendingTasks
          : [{ task: '', targetDate: '' }]
      );
      setDelays(draft.delays || []);
      setImages(draft.images || []);
    }
  }, [activeSite, editingLogId, setEditingLogId]);

  useEffect(() => {
    if (!editingLogId) return;
    const log = logs.find((l) => l.id === editingLogId);
    if (!log) return;

    setDate(log.date || getLocalTodayDate());
    setWeather(log.weather || 'Sunny / Clear');
    setSupervisorName(log.supervisor || '');

    const nextTrades = [...DEFAULT_TRADES];
    const nextValues: Record<string, { count: number | string; shift: string }> =
      {};
    if (log.laborBreakdown) {
      Object.entries(log.laborBreakdown).forEach(([label, d]) => {
        if (!nextTrades.some((t) => t.label === label)) {
          nextTrades.push({
            id: 'trade_' + Date.now() + Math.random().toString(36).slice(2, 6),
            label,
          });
        }
        if (typeof d === 'object' && d !== null) {
          nextValues[label] = {
            count: d.count !== undefined ? d.count : 0,
            shift: d.shift || 'Day',
          };
        } else {
          nextValues[label] = { count: Number(d) || 0, shift: 'Day' };
        }
      });
    }
    setTrades(nextTrades);
    setLaborValues(nextValues);

    setCompletedTasks(
      log.completedTasks && log.completedTasks.length > 0
        ? log.completedTasks.map((c) => ({
            task: c.task || '',
            location: c.location || '',
          }))
        : [{ task: '', location: '' }]
    );
    setPendingTasks(
      log.pendingTasks && log.pendingTasks.length > 0
        ? log.pendingTasks.map((p) => ({
            task: p.task || '',
            targetDate: p.targetDate || '',
          }))
        : [{ task: '', targetDate: '' }]
    );
    setDelays(
      log.delays && log.delays.length > 0
        ? log.delays.map((d) => ({
            task: d.task || '',
            reason: d.reason || '',
          }))
        : []
    );
    setImages(log.images ? [...log.images] : []);
  }, [editingLogId, logs]);

  const flushDraftSave = useCallback(() => {
    if (!activeSite) return;
    const laborCounts: Record<string, { count: number; shift: string }> = {};
    trades.forEach((trade) => {
      const entry = laborValues[trade.label];
      laborCounts[trade.label] = {
        count: parseInt(String(entry?.count ?? 0), 10) || 0,
        shift: entry?.shift || 'Day',
      };
    });

    const hasContent =
      Boolean(editingLogId) ||
      Boolean(supervisorName.trim()) ||
      totalLabor > 0 ||
      images.length > 0 ||
      completedTasks.some((c) => c.task.trim()) ||
      pendingTasks.some((p) => p.task.trim()) ||
      delays.some((d) => d.task.trim() || (d.reason || '').trim());

    setFormDirty('daily-log-form', hasContent);

    saveDailyDraft(activeSite.id, {
      editingLogId: editingLogId || null,
      date,
      weather,
      supervisor: supervisorName,
      currentLaborTrades: trades,
      laborCounts,
      totalLabor,
      completedTasks: completedTasks
        .map((c) => ({ task: c.task.trim(), location: (c.location || '').trim() }))
        .filter((c) => c.task),
      pendingTasks: pendingTasks
        .map((p) => ({ task: p.task.trim(), targetDate: p.targetDate || '' }))
        .filter((p) => p.task),
      delays: delays
        .map((d) => ({ task: d.task.trim(), reason: (d.reason || '').trim() }))
        .filter((d) => d.task || d.reason),
      images,
      savedAt: Date.now(),
    });
  }, [
    activeSite,
    completedTasks,
    date,
    delays,
    editingLogId,
    images,
    laborValues,
    pendingTasks,
    setFormDirty,
    supervisorName,
    totalLabor,
    trades,
    weather,
  ]);

  useEffect(() => {
    if (!activeSite) return;
    if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
    draftTimerRef.current = window.setTimeout(() => {
      const w = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      };
      if (typeof w.requestIdleCallback === 'function') {
        w.requestIdleCallback(() => flushDraftSave(), { timeout: 600 });
      } else {
        flushDraftSave();
      }
    }, 420);
    return () => {
      if (draftTimerRef.current) window.clearTimeout(draftTimerRef.current);
    };
  }, [activeSite, flushDraftSave]);

  useEffect(() => {
    const onVisChange = () => {
      if (!activeSite) return;
      if (document.visibilityState === 'hidden') {
        flushDraftSave();
      } else if (document.visibilityState === 'visible') {
        if (totalLabor === 0 && images.length === 0 && !supervisorName.trim()) {
          const draft = getDailyDraft(activeSite.id);
          if (
            draft &&
            (draft.totalLabor > 0 ||
              draft.images?.length > 0 ||
              Boolean(draft.supervisor?.trim()))
          ) {
            setDate(draft.date || getLocalTodayDate());
            setWeather(draft.weather || 'Sunny / Clear');
            setSupervisorName(draft.supervisor || '');
            if (draft.currentLaborTrades?.length) {
              setTrades(draft.currentLaborTrades);
            }
            setLaborValues(draft.laborCounts || {});
            setImages(draft.images || []);
          }
        }
      }
    };
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, [activeSite, flushDraftSave, images.length, supervisorName, totalLabor]);

  const handleAddCustomTrade = () => {
    const val = newTradeInput.trim();
    if (!val) return;
    if (trades.some((t) => t.label.toLowerCase() === val.toLowerCase())) {
      showToast('Trade category already exists!');
      return;
    }
    setTrades((prev) => [...prev, { id: 'trade_' + Date.now(), label: val }]);
    setNewTradeInput('');
    showToast(`Trade "${val}" added successfully!`);
  };

  const handleRemoveTrade = (trade: LaborTradeDefinition) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete the "${trade.label}" trade category from this form?`
    );
    if (!confirmed) return;
    setTrades((prev) => prev.filter((t) => t.id !== trade.id));
    setLaborValues((prev) => {
      const next = { ...prev };
      delete next[trade.label];
      return next;
    });
    showToast(`Trade "${trade.label}" removed successfully.`);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (!files.length) return;

    flushDraftSave();
    adjustImageReads(1);
    showToast(
      files.length === 1
        ? 'Optimizing site photo...'
        : `Optimizing ${files.length} site photos...`
    );

    try {
      for (let i = 0; i < files.length; i++) {
        try {
          const compressed = await compressImageFile(files[i], 1280, 1280, 0.75);
          if (compressed) {
            setImages((prev) => [...prev, compressed]);
          }
        } catch (err) {
          console.error('Photo compression error:', err);
        }
      }
    } finally {
      adjustImageReads(-1);
      if (e.target) e.target.value = '';
    }
  };

  const handleRemoveImage = (index: number) => {
    const confirmed = window.confirm(
      'Are you sure you want to remove this site photo?'
    );
    if (!confirmed) return;
    setImages((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleCancelEdit = () => {
    resetFormFresh();
    showToast('Edit cancelled.');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSite) return;

    if (!editingLogId && existingLogForDate) {
      showToast(
        `Log already exists for ${date}! Please edit it from History.`
      );
      return;
    }

    const laborBreakdown: Record<string, { count: number; shift: string }> = {};
    trades.forEach((trade) => {
      const entry = laborValues[trade.label];
      laborBreakdown[trade.label] = {
        count: parseInt(String(entry?.count ?? 0), 10) || 0,
        shift: entry?.shift || 'Day',
      };
    });

    const cleanCompleted = completedTasks
      .map((c) => ({
        task: c.task.trim(),
        location: (c.location || '').trim(),
      }))
      .filter((c) => c.task);

    const cleanPending = pendingTasks
      .map((p) => ({
        task: p.task.trim(),
        targetDate: p.targetDate || '',
      }))
      .filter((p) => p.task);

    const cleanDelays = delays
      .map((d) => ({
        task: d.task.trim(),
        reason: (d.reason || '').trim(),
      }))
      .filter((d) => d.task);

    const dayMachineryLogs = machinery.filter((m) => m.date === date);
    const isNewLog = !editingLogId;
    const docId = editingLogId || existingLogForDate?.id || 'log_' + date;

    saveDailyLogEntry(
      docId,
      {
        date,
        weather,
        supervisor: supervisorName.trim(),
        totalLabor,
        laborBreakdown,
        completedTasks: cleanCompleted,
        pendingTasks: cleanPending,
        delays: cleanDelays,
        machineryLogs: dayMachineryLogs,
        images,
        updatedAt: new Date().toISOString(),
      },
      isNewLog
    );

    resetFormFresh();
  };

  return (
    <div id="tab-content-entry" className="space-y-5">
      <form id="daily-log-form" onSubmit={handleSubmit} className="space-y-5">
        {/* 01 Basic Site Information Card */}
        <div className="ae-flow-card p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => toggleSection('basic')}
              className="flex items-center gap-2.5 text-left cursor-pointer group"
            >
              <i
                className={`fa-solid ${
                  openSections.basic ? 'fa-chevron-up' : 'fa-chevron-down'
                } text-xs text-[var(--ae-text-muted)] group-hover:text-[var(--ae-coral)] transition`}
              />
              <h3 className="font-bold text-[var(--ae-text)] text-base">
                Basic Site Information
              </h3>
            </button>

            <span
              id="form-mode-badge"
              className={
                editingLogId
                  ? 'ae-tag ae-tag-coral-soft'
                  : 'ae-tag ae-tag-neutral'
              }
            >
              {editingLogId ? 'Editing Mode' : 'New Entry'}
            </span>
          </div>

          {openSections.basic && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-4 pt-4 border-t border-[var(--ae-border)]">
              <div>
                <label htmlFor="log-date" className="ae-field-label">
                  <i className="fa-regular fa-calendar text-[var(--ae-coral)] ae-icon-polished" />
                  Select Date *
                </label>
                <DateInput
                  id="log-date"
                  value={date}
                  onChange={setDate}
                  required
                  className="ae-input"
                />
              </div>

              <div>
                <label htmlFor="log-weather" className="ae-field-label">
                  <i className="fa-solid fa-cloud-sun text-[var(--ae-coral)] ae-icon-polished" />
                  Weather Condition
                </label>
                <select
                  id="log-weather"
                  value={weather}
                  onChange={(e) => setWeather(e.target.value)}
                  className="ae-input"
                >
                  {WEATHER_OPTIONS.map((w) => (
                    <option key={w.value} value={w.value}>
                      {w.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="log-supervisor" className="ae-field-label">
                  <i className="fa-solid fa-user-check text-[var(--ae-coral)] ae-icon-polished" />
                  Supervisor Name
                </label>
                <input
                  type="text"
                  id="log-supervisor"
                  value={supervisorName}
                  onChange={(e) => setSupervisorName(e.target.value)}
                  placeholder="e.g. Engr. Ali Khan (Optional)"
                  className="ae-input"
                />
              </div>
            </div>
          )}
        </div>

        {/* 02 Daily Labour Count Card */}
        <div className="ae-flow-card p-5 sm:p-6">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <button
              type="button"
              onClick={() => toggleSection('labour')}
              className="flex items-center gap-2.5 text-left cursor-pointer group"
            >
              <i
                className={`fa-solid ${
                  openSections.labour ? 'fa-chevron-up' : 'fa-chevron-down'
                } text-xs text-[var(--ae-text-muted)] group-hover:text-[var(--ae-coral)] transition`}
              />
              <h3 className="font-bold text-[var(--ae-text)] text-base">
                Daily Labour Count
              </h3>
              <span id="total-labour-badge" className="ae-count-badge">
                {totalLabor}
              </span>
            </button>

            <span className="ae-tag ae-tag-lavender-soft">
              <i className="fa-solid fa-users ae-icon-polished" />
              {trades.length} Trades
            </span>
          </div>

          {openSections.labour && (
            <div className="mt-4 pt-4 border-t border-[var(--ae-border)] space-y-4">
              <div
                id="labour-fields-container"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
              >
                {trades.map((trade) => {
                  const entry = laborValues[trade.label] || {
                    count: 0,
                    shift: 'Day',
                  };
                  return (
                    <div
                      key={trade.id}
                      className="ae-sub-card p-3.5 flex flex-col justify-between relative group"
                    >
                      <div className="flex justify-between items-center mb-2.5 gap-2">
                        <label className="text-xs font-semibold text-[var(--ae-text)] truncate">
                          {trade.label}
                        </label>
                        <button
                          type="button"
                          onClick={() => handleRemoveTrade(trade)}
                          className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[var(--ae-text-muted)] hover:text-[var(--ae-rose)] hover:bg-[var(--ae-rose-soft)] transition cursor-pointer shrink-0"
                          title="Delete Trade Category"
                          aria-label={`Delete ${trade.label}`}
                        >
                          <i className="fa-solid fa-trash-can text-xs ae-icon-polished" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          min="0"
                          placeholder="Qty"
                          value={entry.count}
                          onChange={(e) =>
                            setLaborValues((prev) => ({
                              ...prev,
                              [trade.label]: {
                                count: e.target.value,
                                shift: prev[trade.label]?.shift || 'Day',
                              },
                            }))
                          }
                          className="ae-input !min-h-[38px] !py-1.5 font-bold tabular-nums"
                        />
                        <select
                          value={entry.shift}
                          onChange={(e) =>
                            setLaborValues((prev) => ({
                              ...prev,
                              [trade.label]: {
                                count: prev[trade.label]?.count ?? 0,
                                shift: e.target.value,
                              },
                            }))
                          }
                          className="ae-input !min-h-[38px] !py-1.5 !text-xs"
                        >
                          <option value="Day">Day Shift</option>
                          <option value="Night">Night Shift</option>
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-[var(--ae-border)] flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  id="new-trade-input"
                  value={newTradeInput}
                  onChange={(e) => setNewTradeInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomTrade();
                    }
                  }}
                  placeholder="Add custom trade (e.g. Scaffolder)"
                  className="ae-input flex-1 min-w-[200px] !min-h-[38px]"
                />
                <button
                  type="button"
                  onClick={handleAddCustomTrade}
                  className="ae-btn-white !min-h-[38px]"
                >
                  <i className="fa-solid fa-plus text-[var(--ae-coral)] ae-icon-polished" />
                  <span>Add Trade Category</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Work Progress Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {/* Work Completed Today */}
          <div className="ae-flow-card p-5 sm:p-6 min-w-0">
            <div className="flex justify-between items-center gap-2">
              <button
                type="button"
                onClick={() => toggleSection('completed')}
                className="flex items-center gap-2.5 text-left cursor-pointer group min-w-0"
              >
                <i
                  className={`fa-solid ${
                    openSections.completed ? 'fa-chevron-up' : 'fa-chevron-down'
                  } text-xs text-[var(--ae-text-muted)] group-hover:text-[var(--ae-coral)] transition`}
                />
                <h3 className="font-bold text-[var(--ae-text)] text-base truncate">
                  Work Completed Today
                </h3>
                <span className="ae-count-badge shrink-0">{completedCount}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setCompletedTasks((prev) => [
                    ...prev,
                    { task: '', location: '' },
                  ])
                }
                title="Add completed task"
                aria-label="Add completed task"
                className="ae-icon-circle-btn shrink-0"
              >
                <i className="fa-solid fa-plus text-xs" />
              </button>
            </div>

            {openSections.completed && (
              <div
                id="completed-tasks-container"
                className="space-y-2.5 mt-4 pt-4 border-t border-[var(--ae-border)]"
              >
                <div className="hidden sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,150px)_34px] gap-2 px-1 text-[11.5px] font-medium text-[var(--ae-text-muted)]">
                  <span>Task name</span>
                  <span>Zone / Location</span>
                  <span />
                </div>
                {completedTasks.map((row, idx) => (
                  <div
                    key={idx}
                    className="completed-row grid grid-cols-[minmax(0,1fr)_34px] sm:grid-cols-[minmax(0,1fr)_minmax(0,150px)_34px] items-center gap-2"
                  >
                    <input
                      type="text"
                      placeholder="Work task description..."
                      value={row.task}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCompletedTasks((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, task: val } : item
                          )
                        );
                      }}
                      className="comp-task ae-input !min-h-[38px] !py-1.5 !text-xs col-span-2 sm:col-span-1 min-w-0"
                    />
                    <input
                      type="text"
                      placeholder="Zone / Location"
                      value={row.location || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCompletedTasks((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, location: val } : item
                          )
                        );
                      }}
                      className="comp-loc ae-input !min-h-[38px] !py-1.5 !text-xs min-w-0"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setCompletedTasks((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      className="ae-icon-circle-btn shrink-0 hover:!text-[var(--ae-rose)] hover:!bg-[var(--ae-rose-soft)]"
                      aria-label="Remove task row"
                    >
                      <i className="fa-solid fa-trash-can text-xs ae-icon-polished" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Remaining Work / Pending Tasks */}
          <div className="ae-flow-card p-5 sm:p-6 min-w-0">
            <div className="flex justify-between items-center gap-2">
              <button
                type="button"
                onClick={() => toggleSection('pending')}
                className="flex items-center gap-2.5 text-left cursor-pointer group min-w-0"
              >
                <i
                  className={`fa-solid ${
                    openSections.pending ? 'fa-chevron-up' : 'fa-chevron-down'
                  } text-xs text-[var(--ae-text-muted)] group-hover:text-[var(--ae-coral)] transition`}
                />
                <h3 className="font-bold text-[var(--ae-text)] text-base truncate">
                  Remaining / Pending Work
                </h3>
                <span className="ae-count-badge shrink-0">{pendingCount}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setPendingTasks((prev) => [
                    ...prev,
                    { task: '', targetDate: '' },
                  ])
                }
                title="Add pending task"
                aria-label="Add pending task"
                className="ae-icon-circle-btn shrink-0"
              >
                <i className="fa-solid fa-plus text-xs" />
              </button>
            </div>

            {openSections.pending && (
              <div
                id="pending-tasks-container"
                className="space-y-2.5 mt-4 pt-4 border-t border-[var(--ae-border)]"
              >
                <div className="hidden sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,155px)_34px] gap-2 px-1 text-[11.5px] font-medium text-[var(--ae-text-muted)]">
                  <span>Task description</span>
                  <span>Target deadline</span>
                  <span />
                </div>
                {pendingTasks.map((row, idx) => (
                  <div
                    key={idx}
                    className="pending-row grid grid-cols-[minmax(0,1fr)_34px] sm:grid-cols-[minmax(0,1fr)_minmax(0,155px)_34px] items-center gap-2"
                  >
                    <input
                      type="text"
                      placeholder="Pending work description..."
                      value={row.task}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPendingTasks((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, task: val } : item
                          )
                        );
                      }}
                      className="pend-task ae-input !min-h-[38px] !py-1.5 !text-xs col-span-2 sm:col-span-1 min-w-0"
                    />
                    <DateInput
                      value={row.targetDate || ''}
                      onChange={(val) =>
                        setPendingTasks((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, targetDate: val } : item
                          )
                        )
                      }
                      placeholder="Target date"
                      wrapClassName="min-w-0"
                      className="pend-target ae-input !min-h-[38px] !py-1.5 !text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setPendingTasks((prev) =>
                          prev.filter((_, i) => i !== idx)
                        )
                      }
                      className="ae-icon-circle-btn shrink-0 hover:!text-[var(--ae-rose)] hover:!bg-[var(--ae-rose-soft)]"
                      aria-label="Remove pending task"
                    >
                      <i className="fa-solid fa-trash-can text-xs ae-icon-polished" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Delays & Issues Section */}
        <div className="ae-flow-card p-5 sm:p-6">
          <div className="flex justify-between items-center gap-3">
            <button
              type="button"
              onClick={() => toggleSection('delays')}
              className="flex items-center gap-2.5 text-left cursor-pointer group"
            >
              <i
                className={`fa-solid ${
                  openSections.delays ? 'fa-chevron-up' : 'fa-chevron-down'
                } text-xs text-[var(--ae-text-muted)] group-hover:text-[var(--ae-coral)] transition`}
              />
              <h3 className="font-bold text-[var(--ae-text)] text-base">
                Delays &amp; Issues
              </h3>
              <span className="ae-count-badge">{delays.length}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOpenSections((prev) => ({ ...prev, delays: true }));
                setDelays((prev) => [...prev, { task: '', reason: '' }]);
              }}
              className="ae-btn-white !min-h-[34px] !h-[34px] !px-3.5 text-xs"
            >
              <i className="fa-solid fa-plus text-[var(--ae-coral)] ae-icon-polished" />
              <span>Log Delay</span>
            </button>
          </div>

          {openSections.delays && (
            <div
              id="delay-tasks-container"
              className="space-y-3 mt-4 pt-4 border-t border-[var(--ae-border)]"
            >
              {delays.length === 0 ? (
                <p className="text-xs text-[var(--ae-text-muted)] py-1">
                  No delays or bottlenecks reported for this shift. Click{' '}
                  <strong className="text-[var(--ae-text)]">Log Delay</strong> to add
                  one if needed.
                </p>
              ) : (
                delays.map((row, idx) => (
                  <div
                    key={idx}
                    className="delay-row ae-sub-card p-3.5 space-y-2.5 relative"
                  >
                    <div className="flex justify-between items-center">
                      <span className="ae-tag ae-tag-rose">
                        <i className="fa-solid fa-triangle-exclamation ae-icon-polished" />
                        Delay / Bottleneck
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDelays((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="ae-btn-rose !min-h-[30px] !px-3 text-[11px]"
                      >
                        <i className="fa-solid fa-trash-can ae-icon-polished" />
                        <span>Remove</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        placeholder="Scheduled work task that was delayed..."
                        value={row.task}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDelays((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, task: val } : item
                            )
                          );
                        }}
                        className="delay-task ae-input !min-h-[38px] !py-1.5 !text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Reason for delay (e.g. Rain, Material short)..."
                        value={row.reason || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDelays((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, reason: val } : item
                            )
                          );
                        }}
                        className="delay-reason ae-input !min-h-[38px] !py-1.5 !text-xs"
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Site Images Upload Section */}
        <div className="ae-flow-card p-5 sm:p-6">
          <div className="flex justify-between items-center gap-3">
            <button
              type="button"
              onClick={() => toggleSection('photos')}
              className="flex items-center gap-2.5 text-left cursor-pointer group"
            >
              <i
                className={`fa-solid ${
                  openSections.photos ? 'fa-chevron-up' : 'fa-chevron-down'
                } text-xs text-[var(--ae-text-muted)] group-hover:text-[var(--ae-coral)] transition`}
              />
              <h3 className="font-bold text-[var(--ae-text)] text-base">
                Site Progress Photos
              </h3>
              <span className="ae-count-badge">{images.length}</span>
            </button>

            <label
              onClick={flushDraftSave}
              onTouchStart={flushDraftSave}
              className="ae-btn-white !min-h-[34px] !h-[34px] !px-3.5 text-xs cursor-pointer"
            >
              <i className="fa-solid fa-upload text-[var(--ae-coral)] ae-icon-polished" />
              <span>Select Photos</span>
              <input
                ref={fileInputRef}
                type="file"
                id="site-images-input"
                accept="image/*"
                multiple
                className="hidden"
                onClick={flushDraftSave}
                onChange={handleImageUpload}
              />
            </label>
          </div>

          {openSections.photos && (
            <div
              id="site-images-preview"
              className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 mt-4 pt-4 border-t border-[var(--ae-border)]"
            >
              {images.length === 0 ? (
                <p className="text-xs text-[var(--ae-text-muted)] col-span-full py-1">
                  No site photos attached yet.
                </p>
              ) : (
                images.map((imgSrc, idx) => (
                  <div
                    key={idx}
                    className="relative group ae-sub-card overflow-hidden h-28"
                  >
                    <img
                      src={imgSrc}
                      alt={`Site photo ${idx + 1}`}
                      decoding="async"
                      className="w-full h-full object-cover cursor-zoom-in"
                      role="button"
                      tabIndex={0}
                      aria-label={`Open photo ${idx + 1}`}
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

        {/* Save & Submit Controls */}
        <div className="ae-save-controls-row flex flex-wrap justify-between items-center gap-3 pt-1">
          {editingLogId && (
            <div className="ae-edit-status-bar flex flex-wrap items-center gap-2.5">
              <div
                id="editing-indicator"
                className="text-xs text-[var(--ae-coral-text)] bg-[var(--ae-coral-soft)] border border-[rgba(239,100,65,0.22)] px-4 py-2.5 rounded-xl flex items-center gap-2 font-medium"
              >
                <i className="fa-solid fa-pen-to-square ae-icon-polished" />
                Editing Log Entry for
                <span id="editing-date-display" className="font-bold text-[var(--ae-text)]">
                  {date}
                </span>
              </div>

              <button
                type="button"
                id="cancel-edit-btn"
                onClick={handleCancelEdit}
                className="ae-btn-white"
              >
                <i className="fa-solid fa-xmark ae-icon-polished" />
                <span>Cancel Edit</span>
              </button>
            </div>
          )}

          {!editingLogId && existingLogForDate && (
            <div
              id="log-exists-notice"
              className="text-xs text-[var(--ae-text)] bg-[var(--ae-mint-soft)] border border-[rgba(22,163,74,0.22)] px-4 py-2.5 rounded-xl flex flex-wrap items-center gap-1.5"
            >
              <i className="fa-solid fa-circle-check text-[var(--ae-mint)] ae-icon-polished" />
              Log already saved for this date. To modify it, go to
              <strong
                className="underline cursor-pointer text-[var(--ae-coral-text)] ml-1"
                onClick={() => switchTab('history')}
              >
                Log Archive
              </strong>
              and click &quot;Edit Log&quot;.
            </div>
          )}

          <div className="flex items-center gap-3 ml-auto w-full sm:w-auto">
            {!editingLogId ? (
              <button
                type="submit"
                id="save-log-btn"
                className="ae-btn-ink w-full sm:w-auto !min-h-[44px] !px-7 !text-[13px]"
              >
                <i className="fa-solid fa-cloud-arrow-up ae-icon-polished" />
                <span>Save Daily Site Log</span>
              </button>
            ) : (
              <button
                type="submit"
                id="update-log-btn"
                className="ae-btn-ink w-full sm:w-auto !min-h-[44px] !px-7 !text-[13px]"
              >
                <i className="fa-solid fa-arrows-rotate ae-icon-polished" />
                <span>Update Site Log</span>
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
};
export default DailyLogTab;
