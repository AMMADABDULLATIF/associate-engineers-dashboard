import React, { useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { downloadLogPDF } from '../../services/exports';

interface LogReportViewProps {
  logId: string;
  onClose: () => void;
}

export const LogReportView: React.FC<LogReportViewProps> = ({
  logId,
  onClose,
}) => {
  const {
    activeSite,
    logs,
    machinery,
    materials,
    openLightbox,
    showToast,
    setPageHeaderOverride,
  } = useApp();

  const log = logs.find((l) => l.id === logId);

  useEffect(() => {
    setPageHeaderOverride({
      crumb: 'Daily Site Report',
      title: 'Daily Site Report',
      subtitle: 'Detailed daily construction log, materials, and machinery report.',
    });
    return () => setPageHeaderOverride(null);
  }, [setPageHeaderOverride]);

  if (!log || !activeSite) return null;

  const laborChips: Array<{ trade: string; count: number; shift: string }> = [];
  if (log.laborBreakdown) {
    Object.entries(log.laborBreakdown).forEach(([trade, data]) => {
      const count =
        typeof data === 'object' && data !== null
          ? Number(data.count) || 0
          : Number(data) || 0;
      const shift =
        typeof data === 'object' && data !== null ? data.shift || 'Day' : 'Day';
      if (count > 0) {
        laborChips.push({ trade, count, shift });
      }
    });
  }

  const dayMaterials = materials.filter((m) => m.date === log.date);
  const dayMachinery = machinery.filter((m) => m.date === log.date);
  const completedTasks = Array.isArray(log.completedTasks)
    ? log.completedTasks
    : [];
  const pendingTasks = Array.isArray(log.pendingTasks)
    ? log.pendingTasks
    : [];
  const delays = Array.isArray(log.delays) ? log.delays : [];
  const logImages = Array.isArray(log.images) ? log.images : [];

  return (
    <section
      id="modal-log-detail"
      className="space-y-5 print-card"
      aria-labelledby="modal-site-title"
    >
      <div className="flex items-center justify-between gap-3 flex-wrap no-print">
        <button type="button" onClick={onClose} className="ae-btn-white">
          <i className="fa-solid fa-arrow-left text-[var(--ae-coral)] ae-icon-polished" />
          <span>Back to Log Archive</span>
        </button>

        <button
          type="button"
          onClick={() =>
            downloadLogPDF(log, activeSite, materials, machinery, showToast)
          }
          className="ae-btn-ink"
          title="Download complete PDF with Daily Log, Materials, and Machinery Log"
        >
          <i className="fa-solid fa-file-pdf ae-icon-polished" />
          <span>Download PDF</span>
        </button>
      </div>

      {/* Report Hero */}
      <div className="ae-flow-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-full bg-[var(--ae-coral-soft)] text-[var(--ae-coral)] flex items-center justify-center shrink-0">
            <i className="fa-solid fa-clipboard-check text-xl ae-icon-polished" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[var(--ae-coral-text)] uppercase tracking-wider">
              Associate Engineers · Site Report
            </p>
            <h2
              id="modal-site-title"
              className="text-xl sm:text-2xl font-bold text-[var(--ae-text)] truncate"
            >
              {activeSite.name}
            </h2>
            <p className="text-xs text-[var(--ae-text-muted)]">
              Daily construction site activity, materials &amp; machinery report
            </p>
          </div>
        </div>

        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--ae-border)]">
          <span
            id="modal-log-date"
            className="ae-tag ae-tag-coral !text-xs !px-3.5 !py-1.5 tabular-nums"
          >
            {log.date}
          </span>
          <p
            id="modal-log-weather"
            className="text-xs text-[var(--ae-text-muted)] m-0 font-medium"
          >
            Weather: {log.weather || 'Clear'}
          </p>
        </div>
      </div>

      {/* Report Sections Grid */}
      <div className="ae-flow-card p-5 sm:p-6">
        <div
          id="modal-detail-content"
          className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs text-[var(--ae-text)]"
        >
          {/* 01 Labour Deployment */}
          <div className="ae-sub-card p-4 sm:p-5 lg:col-span-2 space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap pb-3 border-b border-[var(--ae-border)]">
              <div className="flex items-center gap-2.5">
                <span className="ae-count-badge">01</span>
                <div>
                  <h3 className="font-bold text-sm text-[var(--ae-text)]">
                    Labour Deployment Summary
                  </h3>
                  <p className="text-[11px] text-[var(--ae-text-muted)]">
                    Workforce trades and shifts recorded for this date
                  </p>
                </div>
              </div>
              <span className="ae-tag ae-tag-coral-soft">
                Total: {log.totalLabor} Workers
              </span>
            </div>

            <div className="flex flex-wrap gap-2">
              {laborChips.length === 0 ? (
                <span className="text-[var(--ae-text-muted)] text-xs">
                  No labor counted
                </span>
              ) : (
                laborChips.map((item) => (
                  <span
                    key={item.trade}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--ae-surface-solid)] border border-[var(--ae-border)] text-xs"
                  >
                    <span className="font-medium text-[var(--ae-text)]">
                      {item.trade}{' '}
                      <small className="text-[var(--ae-text-muted)]">
                        ({item.shift})
                      </small>
                    </span>
                    <strong className="text-[var(--ae-coral)] font-bold tabular-nums">
                      {item.count}
                    </strong>
                  </span>
                ))
              )}
            </div>
          </div>

          {/* 02 Site Store & Materials */}
          <div className="ae-sub-card p-4 sm:p-5 lg:col-span-2 space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap pb-3 border-b border-[var(--ae-border)]">
              <div className="flex items-center gap-2.5">
                <span className="ae-count-badge">02</span>
                <div>
                  <h3 className="font-bold text-sm text-[var(--ae-text)]">
                    Site Store &amp; Materials ({log.date})
                  </h3>
                  <p className="text-[11px] text-[var(--ae-text-muted)]">
                    Material deliveries, consumption, and stock status
                  </p>
                </div>
              </div>
              <span className="ae-tag ae-tag-neutral">
                {dayMaterials.length}{' '}
                {dayMaterials.length === 1 ? 'Entry' : 'Entries'}
              </span>
            </div>

            {dayMaterials.length === 0 ? (
              <p className="text-[var(--ae-text-muted)] text-xs italic py-1">
                No materials logged for this date.
              </p>
            ) : (
              <div className="ae-table-wrap">
                <table className="ae-table min-w-[680px]">
                  <thead>
                    <tr>
                      <th>Material Name</th>
                      <th>Category</th>
                      <th className="text-right">Opening</th>
                      <th className="text-right">Received (+In)</th>
                      <th className="text-right">Used (-Out)</th>
                      <th className="text-right">Balance</th>
                      <th className="text-center">Unit</th>
                      <th>Supplier / Note</th>
                      <th className="text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dayMaterials.map((m) => {
                      const isLow =
                        (Number(m.minAlertLimit) || 0) > 0 &&
                        (Number(m.balance) || 0) <
                          (Number(m.minAlertLimit) || 0);
                      const supplierNote =
                        [m.supplier, m.note].filter(Boolean).join(' — ') ||
                        '-';
                      return (
                        <tr key={m.id}>
                          <td className="font-semibold">
                            {m.materialName || ''}
                          </td>
                          <td className="whitespace-nowrap">
                            <span className="ae-tag ae-tag-lavender-soft">
                              {m.category || 'General'}
                            </span>
                          </td>
                          <td className="text-right text-[var(--ae-text-muted)] tabular-nums">
                            {m.openingStock ?? 0}
                          </td>
                          <td className="text-right text-[var(--ae-mint)] font-semibold tabular-nums">
                            +{m.receivedQty ?? 0}
                          </td>
                          <td className="text-right text-[var(--ae-coral)] font-semibold tabular-nums">
                            -{m.usedQty ?? 0}
                          </td>
                          <td
                            className={`text-right font-bold tabular-nums ${
                              isLow
                                ? 'text-[var(--ae-rose)]'
                                : 'text-[var(--ae-text)]'
                            }`}
                          >
                            {m.balance ?? 0}
                          </td>
                          <td className="text-center text-[var(--ae-text-muted)]">
                            {m.unit || 'Units'}
                          </td>
                          <td className="text-[var(--ae-text-muted)]">
                            {supplierNote}
                          </td>
                          <td className="text-center">
                            {isLow ? (
                              <span className="ae-tag ae-tag-rose">
                                <i className="fa-solid fa-triangle-exclamation ae-icon-polished" />
                                Low Stock
                              </span>
                            ) : (
                              <span className="ae-tag ae-tag-mint">
                                <i className="fa-solid fa-circle-check ae-icon-polished" />
                                In Stock
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 03 Machinery & Heavy Equipment */}
          <div className="ae-sub-card p-4 sm:p-5 lg:col-span-2 space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap pb-3 border-b border-[var(--ae-border)]">
              <div className="flex items-center gap-2.5">
                <span className="ae-count-badge">03</span>
                <div>
                  <h3 className="font-bold text-sm text-[var(--ae-text)]">
                    Machinery &amp; Heavy Equipment ({dayMachinery.length})
                  </h3>
                  <p className="text-[11px] text-[var(--ae-text-muted)]">
                    Equipment run-hours, fuel consumed, and operator remarks
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              {dayMachinery.length === 0 ? (
                <p className="text-[var(--ae-text-muted)] text-xs italic">
                  No machinery logged for this date.
                </p>
              ) : (
                dayMachinery.map((mach) => (
                  <div
                    key={mach.id}
                    className="flex flex-wrap justify-between items-center gap-2 p-3 rounded-xl bg-[var(--ae-surface-solid)] border border-[var(--ae-border)]"
                  >
                    <div>
                      <strong className="text-[var(--ae-text)] text-xs">
                        {mach.name || ''}
                      </strong>
                      {mach.remarks && (
                        <span className="text-[var(--ae-text-muted)] text-[11px] block mt-0.5">
                          Operator/Note: {mach.remarks}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="ae-tag ae-tag-coral-soft tabular-nums">
                        {mach.hours || 0} Hrs
                      </span>
                      <span className="ae-tag ae-tag-lavender-soft tabular-nums">
                        {mach.fuel || 0} Ltr Fuel
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* 04 Work Completed */}
          <div className="ae-sub-card p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--ae-border)]">
              <span className="ae-count-badge">04</span>
              <div>
                <h3 className="font-bold text-sm text-[var(--ae-text)]">
                  Work Completed Today
                </h3>
                <p className="text-[11px] text-[var(--ae-text-muted)]">
                  Executed tasks and site zones
                </p>
              </div>
            </div>

            {completedTasks.length === 0 ? (
              <p className="text-[var(--ae-text-muted)] text-xs italic">
                No completed tasks logged.
              </p>
            ) : (
              <div className="space-y-2">
                {completedTasks.map((c, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-[var(--ae-surface-solid)] border border-[var(--ae-border)] text-xs"
                  >
                    <strong className="text-[var(--ae-text)]">
                      {c.task || ''}
                    </strong>
                    {c.location && (
                      <span className="text-[var(--ae-text-muted)] block mt-0.5">
                        Zone: {c.location}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 05 Remaining / Pending Work */}
          <div className="ae-sub-card p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--ae-border)]">
              <span className="ae-count-badge">05</span>
              <div>
                <h3 className="font-bold text-sm text-[var(--ae-text)]">
                  Remaining / Pending Work
                </h3>
                <p className="text-[11px] text-[var(--ae-text-muted)]">
                  Scheduled follow-up items &amp; target dates
                </p>
              </div>
            </div>

            {pendingTasks.length === 0 ? (
              <p className="text-[var(--ae-text-muted)] text-xs italic">
                No pending work logged.
              </p>
            ) : (
              <div className="space-y-2">
                {pendingTasks.map((p, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-[var(--ae-surface-solid)] border border-[var(--ae-border)] text-xs"
                  >
                    <strong className="text-[var(--ae-text)]">
                      {p.task || ''}
                    </strong>
                    {p.targetDate && (
                      <span className="text-[var(--ae-text-muted)] block mt-0.5">
                        Target Date: {p.targetDate}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 06 Delays & Reasons Analysis */}
          <div className="ae-sub-card p-4 sm:p-5 lg:col-span-2 space-y-3">
            <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--ae-border)]">
              <span className="ae-count-badge">06</span>
              <div>
                <h3 className="font-bold text-sm text-[var(--ae-text)]">
                  Delays &amp; Reasons Analysis
                </h3>
                <p className="text-[11px] text-[var(--ae-text-muted)]">
                  Schedule blockers and root causes documented for this shift
                </p>
              </div>
            </div>

            {delays.length === 0 ? (
              <p className="text-[var(--ae-text-muted)] text-xs italic">
                No work delays reported today.
              </p>
            ) : (
              <div className="space-y-2">
                {delays.map((d, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-xl bg-[var(--ae-rose-soft)] border border-[rgba(225,29,72,0.18)] text-xs"
                  >
                    <div className="font-semibold text-[var(--ae-rose)]">
                      Scheduled Work: {d.task || ''}
                    </div>
                    <div className="text-[var(--ae-text-muted)] mt-1">
                      <strong className="text-[var(--ae-text)]">
                        Reason for Delay:
                      </strong>{' '}
                      {d.reason || ''}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 07 Site Progress Photos */}
          {logImages.length > 0 && (
            <div className="ae-sub-card p-4 sm:p-5 lg:col-span-2 space-y-3">
              <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--ae-border)]">
                <span className="ae-count-badge">07</span>
                <div>
                  <h3 className="font-bold text-sm text-[var(--ae-text)]">
                    Site Progress Photos ({logImages.length})
                  </h3>
                  <p className="text-[11px] text-[var(--ae-text-muted)]">
                    Click any photo thumbnail to inspect in full screen
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                {logImages.map((src, imgIdx) => (
                  <img
                    key={imgIdx}
                    src={src}
                    alt={`Site progress photo ${imgIdx + 1}`}
                    decoding="async"
                    loading="lazy"
                    className="w-20 h-20 object-cover rounded-xl border border-[var(--ae-border-strong)] cursor-zoom-in hover:opacity-85 transition"
                    onClick={() => openLightbox(logImages, imgIdx)}
                    title="Click to preview photo"
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 mt-5 pt-4 border-t border-[var(--ae-border)] no-print">
          {log.supervisor && log.supervisor.trim() ? (
            <p className="text-xs text-[var(--ae-text-muted)] flex items-center gap-2 m-0">
              <i className="fa-solid fa-user-check text-[var(--ae-coral)] ae-icon-polished" />
              <span id="modal-log-author">
                Supervisor:{' '}
                <strong className="text-[var(--ae-text)]">
                  {log.supervisor.trim()}
                </strong>
              </span>
            </p>
          ) : null}
          <div className="flex items-center gap-2.5 ml-auto">
            <button type="button" onClick={onClose} className="ae-btn-white">
              Close
            </button>
            <button
              type="button"
              onClick={() =>
                downloadLogPDF(log, activeSite, materials, machinery, showToast)
              }
              className="ae-btn-ink"
              title="Download complete PDF with Daily Log, Materials, and Machinery Log"
            >
              <i className="fa-solid fa-file-pdf ae-icon-polished" />
              <span>Download PDF</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
