import React, { useMemo, useState } from 'react';
import { DateInput } from '../../components/common/DateInput';
import { Pagination } from '../../components/common/Pagination';
import { PAGE_SIZES } from '../../constants/defaults';
import { useApp } from '../../context/AppContext';
import { usePagination } from '../../hooks/usePagination';
import { exportSiteLogsExcel } from '../../services/exports';
import { LogReportView } from './LogReportView';

export const LogArchiveTab: React.FC = () => {
  const {
    activeSite,
    logs,
    machinery,
    materials,
    viewingLogId,
    setViewingLogId,
    startEditLog,
    deleteDailyLogEntry,
    showToast,
  } = useApp();

  const [filterDate, setFilterDate] = useState('');

  const totalLabourCount = useMemo(
    () => logs.reduce((sum, l) => sum + (Number(l.totalLabor) || 0), 0),
    [logs]
  );

  const totalPhotoCount = useMemo(
    () =>
      logs.reduce(
        (sum, l) => sum + (Array.isArray(l.images) ? l.images.length : 0),
        0
      ),
    [logs]
  );

  const machineryCountByDate = useMemo(() => {
    const map = new Map<string, number>();
    machinery.forEach((m) => {
      if (!m.date) return;
      map.set(m.date, (map.get(m.date) || 0) + 1);
    });
    return map;
  }, [machinery]);

  const materialEntriesByDate = useMemo(() => {
    const grouped = new Map<string, string[]>();
    materials.forEach((m) => {
      if (!m.date) return;
      const name = m.materialName || 'Material';
      const unit = m.unit || '';
      const rec = Number(m.receivedQty) || 0;
      const used = Number(m.usedQty) || 0;
      const parts: string[] = [];
      if (rec > 0) parts.push(`+${rec} In`);
      if (used > 0) parts.push(`-${used} Out`);
      if (parts.length === 0) {
        parts.push(`Bal: ${m.balance ?? 0}`);
      }
      const entry = `${name} (${parts.join(', ')}${unit ? ' ' + unit : ''})`;
      const arr = grouped.get(m.date);
      if (arr) arr.push(entry);
      else grouped.set(m.date, [entry]);
    });
    return grouped;
  }, [materials]);

  const filteredLogs = useMemo(() => {
    let list = [...logs];
    if (filterDate) {
      list = list.filter((l) => l.date === filterDate);
    }
    list.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
    return list;
  }, [logs, filterDate]);

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    totalItems,
    startIndex,
    endIndex,
    paginatedItems,
  } = usePagination(filteredLogs, PAGE_SIZES.HISTORY, [filterDate]);

  if (viewingLogId) {
    return (
      <div id="tab-content-history" className="space-y-6">
        <LogReportView
          logId={viewingLogId}
          onClose={() => {
            setViewingLogId(null);
            window.scrollTo({ top: 0, behavior: 'auto' });
          }}
        />
      </div>
    );
  }

  return (
    <div id="tab-content-history" className="space-y-5">
      <div id="history-main-view" className="space-y-5">
        {/* Hero Header & KPI Overview */}
        <div className="ae-flow-card p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-full bg-[var(--ae-coral-soft)] text-[var(--ae-coral)] flex items-center justify-center shrink-0">
                <i className="fa-solid fa-clock-rotate-left text-base ae-icon-polished" />
              </div>
              <div className="min-w-0">
                <h3 className="font-bold text-[var(--ae-text)] text-base sm:text-lg leading-snug">
                  Site Activity Logs Archive
                </h3>
                <p className="text-xs text-[var(--ae-text-muted)] mt-0.5 truncate">
                  Real-time synced records for site:{' '}
                  <strong
                    id="history-site-title"
                    className="text-[var(--ae-coral-text)]"
                  >
                    {activeSite?.name || '--'}
                  </strong>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2 min-w-0 flex-1 sm:flex-initial">
                <DateInput
                  id="history-filter-date"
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

              <button
                type="button"
                onClick={() =>
                  activeSite &&
                  exportSiteLogsExcel(activeSite, logs, materials, showToast)
                }
                className="ae-btn-ink !min-h-[38px] !px-4"
              >
                <i className="fa-solid fa-file-excel ae-icon-polished" />
                <span>Export Excel</span>
              </button>
            </div>
          </div>

          <div
            id="history-kpi-grid"
            className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5"
          >
            <div className="ae-sub-card p-4 flex flex-col justify-between">
              <span className="text-xs text-[var(--ae-text-muted)] font-medium">
                Total Logs
              </span>
              <div
                id="hist-stat-total-logs"
                className="text-2xl font-bold text-[var(--ae-text)] mt-1 tabular-nums"
              >
                {logs.length}
              </div>
              <span className="text-[11px] text-[var(--ae-text-muted)] font-medium">
                Recorded reports
              </span>
            </div>

            <div className="ae-sub-card p-4 flex flex-col justify-between">
              <span className="text-xs text-[var(--ae-text-muted)] font-medium">
                Workers Logged
              </span>
              <div
                id="hist-stat-total-labour"
                className="text-2xl font-bold text-[var(--ae-mint)] mt-1 tabular-nums"
              >
                {totalLabourCount}
              </div>
              <span className="text-[11px] text-[var(--ae-mint)] font-medium">
                Total manpower
              </span>
            </div>

            <div className="ae-sub-card p-4 flex flex-col justify-between">
              <span className="text-xs text-[var(--ae-text-muted)] font-medium">
                Machines Logged
              </span>
              <div
                id="hist-stat-total-machinery"
                className="text-2xl font-bold text-[var(--ae-coral-text)] mt-1 tabular-nums"
              >
                {machinery.length}
              </div>
              <span className="text-[11px] text-[var(--ae-coral-text)] font-medium">
                Equipment entries
              </span>
            </div>

            <div className="ae-sub-card p-4 flex flex-col justify-between">
              <span className="text-xs text-[var(--ae-text-muted)] font-medium">
                Site Photos
              </span>
              <div
                id="hist-stat-total-photos"
                className="text-2xl font-bold text-[var(--ae-lavender-text)] mt-1 tabular-nums"
              >
                {totalPhotoCount}
              </div>
              <span className="text-[11px] text-[var(--ae-lavender-text)] font-medium">
                Progress media
              </span>
            </div>
          </div>
        </div>

        {/* Daily Log Tracker — List View Only */}
        <div className="ae-flow-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--ae-border)]">
            <div className="flex items-center gap-2.5">
              <h3 className="font-bold text-[var(--ae-text)] text-base">
                Daily Log Tracker
              </h3>
              <span id="history-records-count-label" className="ae-count-badge">
                {filteredLogs.length}
              </span>
            </div>
            <span className="ae-tag ae-tag-neutral">
              <i className="fa-solid fa-list text-[11px]" />
              List View
            </span>
          </div>

          {paginatedItems.length === 0 ? (
            <div className="ae-sub-card p-8 text-center text-[var(--ae-text-muted)]">
              <i className="fa-solid fa-folder-open text-3xl mb-3 opacity-60 ae-icon-polished" />
              <p className="font-semibold text-sm text-[var(--ae-text)]">
                No daily logs found in history.
              </p>
              <p className="text-xs mt-1">
                Add a log from the &quot;Daily Site Log&quot; tab to sync across
                devices.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop List Table */}
              <div
                id="history-records-list"
                className="ae-table-wrap custom-scrollbar hidden md:block"
              >
                <table className="ae-table min-w-[820px]">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Weather</th>
                      <th>Work &amp; Store Summary</th>
                      <th>Workers</th>
                      <th>Machines</th>
                      <th className="text-center">Photos</th>
                      <th>Status</th>
                      <th>Supervisor</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedItems.map((log) => {
                      const machCount = machineryCountByDate.get(log.date) || 0;
                      const imagesCount = log.images ? log.images.length : 0;
                      const delayCount = log.delays ? log.delays.length : 0;
                      const matEntries =
                        materialEntriesByDate.get(log.date) || [];
                      const completedText =
                        log.completedTasks && log.completedTasks.length > 0
                          ? log.completedTasks.map((c) => c.task).join(', ')
                          : 'None logged';

                      return (
                        <tr key={log.id}>
                          <td className="font-bold whitespace-nowrap tabular-nums">
                            {log.date}
                          </td>
                          <td className="text-[var(--ae-text-muted)] whitespace-nowrap">
                            {log.weather || 'Clear'}
                          </td>
                          <td className="max-w-[260px]">
                            <div className="text-xs font-medium text-[var(--ae-text)] truncate">
                              {completedText}
                            </div>
                            {matEntries.length > 0 && (
                              <div className="text-[11px] text-[var(--ae-text-muted)] truncate mt-0.5">
                                {matEntries.join(' · ')}
                              </div>
                            )}
                          </td>
                          <td>
                            <span className="ae-tag ae-tag-coral-soft">
                              {log.totalLabor} Workers
                            </span>
                          </td>
                          <td>
                            <span className="ae-tag ae-tag-lavender-soft">
                              {machCount} Machines
                            </span>
                          </td>
                          <td className="text-center tabular-nums">
                            {imagesCount}
                          </td>
                          <td>
                            {delayCount > 0 ? (
                              <span className="ae-tag ae-tag-rose">
                                {delayCount} Delays
                              </span>
                            ) : (
                              <span className="ae-tag ae-tag-mint">
                                No Delays
                              </span>
                            )}
                          </td>
                          <td className="text-[var(--ae-text-muted)] whitespace-nowrap">
                            {log.supervisor?.trim() || '—'}
                          </td>
                          <td className="text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5 justify-end">
                              <button
                                type="button"
                                onClick={() => startEditLog(log.id)}
                                className="ae-btn-white !min-h-[30px] !px-2.5 text-[11px]"
                              >
                                <i className="fa-solid fa-pen-to-square text-[var(--ae-coral)] ae-icon-polished" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setViewingLogId(log.id);
                                  window.scrollTo({ top: 0, behavior: 'auto' });
                                }}
                                className="ae-btn-white !min-h-[30px] !px-2.5 text-[11px]"
                              >
                                <i className="fa-solid fa-eye ae-icon-polished" />
                                <span>View</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteDailyLogEntry(log.id)}
                                className="ae-btn-rose !min-h-[30px] !px-2.5 text-[11px]"
                              >
                                <i className="fa-solid fa-trash-can ae-icon-polished" />
                                <span>Delete</span>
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
                {paginatedItems.map((log) => {
                  const machCount = machineryCountByDate.get(log.date) || 0;
                  const imagesCount = log.images ? log.images.length : 0;
                  const delayCount = log.delays ? log.delays.length : 0;
                  const completedText =
                    log.completedTasks && log.completedTasks.length > 0
                      ? log.completedTasks.map((c) => c.task).join(', ')
                      : 'None logged';

                  return (
                    <div key={log.id} className="p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-[var(--ae-text)] tabular-nums">
                            {log.date}
                          </span>
                          <span className="ae-tag ae-tag-neutral">
                            {log.weather || 'Clear'}
                          </span>
                        </div>
                        {delayCount > 0 ? (
                          <span className="ae-tag ae-tag-rose">
                            {delayCount} Delays
                          </span>
                        ) : (
                          <span className="ae-tag ae-tag-mint">No Delays</span>
                        )}
                      </div>

                      <p className="text-xs text-[var(--ae-text)] line-clamp-2">
                        {completedText}
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="ae-tag ae-tag-coral-soft">
                          {log.totalLabor} Workers
                        </span>
                        <span className="ae-tag ae-tag-lavender-soft">
                          {machCount} Machines
                        </span>
                        {imagesCount > 0 && (
                          <span className="ae-tag ae-tag-neutral">
                            {imagesCount} Photos
                          </span>
                        )}
                        {log.supervisor?.trim() && (
                          <span className="text-[var(--ae-text-muted)] ml-auto">
                            {log.supervisor.trim()}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-end gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => startEditLog(log.id)}
                          className="ae-btn-white !min-h-[30px] !px-3 text-[11px]"
                        >
                          <i className="fa-solid fa-pen-to-square text-[var(--ae-coral)] ae-icon-polished" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setViewingLogId(log.id);
                            window.scrollTo({ top: 0, behavior: 'auto' });
                          }}
                          className="ae-btn-white !min-h-[30px] !px-3 text-[11px]"
                        >
                          <i className="fa-solid fa-eye ae-icon-polished" />
                          <span>View</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteDailyLogEntry(log.id)}
                          className="ae-btn-rose !min-h-[30px] !px-3 text-[11px]"
                        >
                          <i className="fa-solid fa-trash-can ae-icon-polished" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={totalItems}
            startIndex={startIndex}
            endIndex={endIndex}
            itemLabel="logs"
            onPageChange={setCurrentPage}
          />
        </div>
      </div>
    </div>
  );
};
export default LogArchiveTab;
