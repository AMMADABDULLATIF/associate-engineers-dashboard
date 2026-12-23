import React, { useMemo } from 'react';
import { Pagination } from '../../components/common/Pagination';
import { DEFAULT_TRADES, PAGE_SIZES } from '../../constants/defaults';
import { useApp } from '../../context/AppContext';
import { usePagination } from '../../hooks/usePagination';

export const AnalyticsTab: React.FC = () => {
  const { logs, machinery, materials, expenses, showToast } = useApp();

  const summary = useMemo(() => {
    let totalLabor = 0;
    let totalDelays = 0;
    const tradeTotals: Record<string, number> = {};
    const materialTotals: Record<string, { totalQty: number; unit: string }> =
      {};
    const expenseTotals: Record<string, number> = {};
    let totalExpenseAmount = 0;

    DEFAULT_TRADES.forEach((t) => {
      tradeTotals[t.label] = 0;
    });

    logs.forEach((log) => {
      totalLabor += Number(log.totalLabor) || 0;
      if (Array.isArray(log.delays)) {
        totalDelays += log.delays.length;
      }
      if (log.laborBreakdown) {
        Object.entries(log.laborBreakdown).forEach(([tradeName, data]) => {
          const count =
            typeof data === 'object' && data !== null
              ? parseInt(String(data.count), 10) || 0
              : parseInt(String(data), 10) || 0;
          if (tradeTotals[tradeName] === undefined) {
            tradeTotals[tradeName] = 0;
          }
          tradeTotals[tradeName] += count;
        });
      }
    });

    materials.forEach((mat) => {
      const itemName = (mat.materialName || '').trim();
      if (!itemName) return;
      const recQty = Number(mat.receivedQty) || 0;
      if (!materialTotals[itemName]) {
        materialTotals[itemName] = { totalQty: 0, unit: mat.unit || '' };
      }
      materialTotals[itemName].totalQty += recQty;
    });

    expenses.forEach((ex) => {
      if (ex.recordType === 'photo') return;
      const amt = Number(ex.amount) || 0;
      totalExpenseAmount += amt;
      const cat = (ex.category || 'Miscellaneous').trim();
      expenseTotals[cat] = (expenseTotals[cat] || 0) + amt;
    });

    const totalMachHours = machinery.reduce(
      (sum, m) => sum + (Number(m.hours) || 0),
      0
    );

    const sortedMaterials = Object.entries(materialTotals).sort(
      (a, b) => b[1].totalQty - a[1].totalQty
    );
    const sortedTrades = Object.entries(tradeTotals).sort(
      (a, b) => b[1] - a[1]
    );
    const sortedExpenses = Object.entries(expenseTotals).sort(
      (a, b) => b[1] - a[1]
    );

    return {
      totalLogs: logs.length,
      totalLabor,
      totalDelays,
      totalMachHours: Math.round(totalMachHours * 100) / 100,
      totalExpenseAmount: Math.round(totalExpenseAmount * 100) / 100,
      sortedMaterials,
      sortedTrades,
      sortedExpenses,
    };
  }, [logs, machinery, materials, expenses]);

  const materialsPagination = usePagination(
    summary.sortedMaterials,
    PAGE_SIZES.ANALYTICS
  );
  const tradesPagination = usePagination(
    summary.sortedTrades,
    PAGE_SIZES.ANALYTICS
  );

  return (
    <div id="tab-content-analytics" className="space-y-5">
      {/* Top Overview & KPIs */}
      <div className="ae-flow-card p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-full bg-[var(--ae-coral-soft)] text-[var(--ae-coral)] flex items-center justify-center shrink-0">
              <i className="fa-solid fa-chart-pie text-base ae-icon-polished" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-[var(--ae-text)] text-base sm:text-lg leading-snug">
                Site Analytics &amp; Summary
              </h3>
              <p className="text-xs text-[var(--ae-text-muted)] mt-0.5">
                Real-time calculated totals for labour deployment, material
                consumption, and project delays
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => showToast('Analytics refreshed')}
            className="ae-btn-white shrink-0 w-full sm:w-auto"
          >
            <i className="fa-solid fa-arrows-rotate text-[var(--ae-coral)] ae-icon-polished" />
            <span>Refresh Analytics</span>
          </button>
        </div>

        {/* Top Summary Cards Grid (aligned with Archive & Store KPI cards) */}
        <div
          id="analytics-kpi-grid"
          className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5"
        >
          <div className="ae-sub-card p-4 flex flex-col justify-between">
            <span className="text-xs text-[var(--ae-text-muted)] font-medium">
              Total Logs
            </span>
            <div
              id="stat-total-logs"
              className="text-2xl font-bold text-[var(--ae-text)] mt-1 tabular-nums"
            >
              {summary.totalLogs}
            </div>
            <span className="text-[11px] text-[var(--ae-mint)] font-medium inline-flex items-center gap-1">
              <i className="fa-solid fa-circle-check ae-icon-polished" />
              <span>Synced to cloud</span>
            </span>
          </div>

          <div className="ae-sub-card p-4 flex flex-col justify-between">
            <span className="text-xs text-[var(--ae-text-muted)] font-medium">
              Total Labour
            </span>
            <div
              id="stat-total-labour"
              className="text-2xl font-bold text-[var(--ae-coral-text)] mt-1 tabular-nums"
            >
              {summary.totalLabor}
            </div>
            <span className="text-[11px] text-[var(--ae-coral-text)] font-medium">
              Workers deployed
            </span>
          </div>

          <div className="ae-sub-card p-4 flex flex-col justify-between">
            <span className="text-xs text-[var(--ae-text-muted)] font-medium">
              Total Delays
            </span>
            <div
              id="stat-total-delays"
              className="text-2xl font-bold text-[var(--ae-rose)] mt-1 tabular-nums"
            >
              {summary.totalDelays}
            </div>
            <span className="text-[11px] text-[var(--ae-rose)] font-medium">
              Issues recorded
            </span>
          </div>

          <div className="ae-sub-card p-4 flex flex-col justify-between">
            <span className="text-xs text-[var(--ae-text-muted)] font-medium">
              Machine Hours
            </span>
            <div
              id="stat-total-machinery-hrs"
              className="text-2xl font-bold text-[var(--ae-lavender-text)] mt-1 tabular-nums"
            >
              {summary.totalMachHours} Hrs
            </div>
            <span className="text-[11px] text-[var(--ae-lavender-text)] font-medium">
              Total runtime
            </span>
          </div>
        </div>
      </div>

      {/* Detailed Breakdown Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="ae-flow-card p-5 sm:p-6 space-y-4 min-w-0">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--ae-border)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <h4 className="font-bold text-[var(--ae-text)] text-base truncate">
                Top Consumed Materials
              </h4>
              <span className="ae-count-badge">
                {summary.sortedMaterials.length}
              </span>
            </div>
            <span className="ae-tag ae-tag-coral-soft">Materials</span>
          </div>

          <div id="analytics-materials-list" className="space-y-2.5">
            {materialsPagination.paginatedItems.length === 0 ? (
              <div className="ae-sub-card p-6 text-center text-xs text-[var(--ae-text-muted)]">
                No material delivery logs recorded yet.
              </div>
            ) : (
              materialsPagination.paginatedItems.map(([name, data]) => (
                <div
                  key={name}
                  className="ae-sub-card px-4 py-3 flex justify-between items-center gap-3 text-xs min-w-0"
                >
                  <span className="font-semibold text-[var(--ae-text)] truncate">
                    {name}
                  </span>
                  <span className="ae-tag ae-tag-coral-soft shrink-0 tabular-nums">
                    {data.totalQty} {data.unit}
                  </span>
                </div>
              ))
            )}
          </div>

          <Pagination
            currentPage={materialsPagination.currentPage}
            totalPages={materialsPagination.totalPages}
            totalItems={materialsPagination.totalItems}
            startIndex={materialsPagination.startIndex}
            endIndex={materialsPagination.endIndex}
            itemLabel="materials"
            onPageChange={materialsPagination.setCurrentPage}
          />
        </div>

        <div className="ae-flow-card p-5 sm:p-6 space-y-4 min-w-0">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--ae-border)]">
            <div className="flex items-center gap-2.5 min-w-0">
              <h4 className="font-bold text-[var(--ae-text)] text-base truncate">
                Labour Distribution by Trade
              </h4>
              <span className="ae-count-badge">
                {summary.sortedTrades.length}
              </span>
            </div>
            <span className="ae-tag ae-tag-lavender-soft">Workforce</span>
          </div>

          <div id="analytics-trades-list" className="space-y-2.5">
            {tradesPagination.paginatedItems.length === 0 ? (
              <div className="ae-sub-card p-6 text-center text-xs text-[var(--ae-text-muted)]">
                No labour counts recorded yet.
              </div>
            ) : (
              tradesPagination.paginatedItems.map(([trade, count]) => (
                <div
                  key={trade}
                  className="ae-sub-card px-4 py-3 flex justify-between items-center gap-3 text-xs min-w-0"
                >
                  <span className="font-semibold text-[var(--ae-text)] truncate">
                    {trade}
                  </span>
                  <span className="ae-tag ae-tag-lavender-soft shrink-0 tabular-nums">
                    {count} Total Workers
                  </span>
                </div>
              ))
            )}
          </div>

          <Pagination
            currentPage={tradesPagination.currentPage}
            totalPages={tradesPagination.totalPages}
            totalItems={tradesPagination.totalItems}
            startIndex={tradesPagination.startIndex}
            endIndex={tradesPagination.endIndex}
            itemLabel="trades"
            onPageChange={tradesPagination.setCurrentPage}
          />
        </div>
      </div>

      {/* Site Cash & Kharch Breakdown */}
      <div className="ae-flow-card p-5 sm:p-6 space-y-4 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--ae-border)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <h4 className="font-bold text-[var(--ae-text)] text-base truncate">
              Site Cash &amp; Kharch by Category
            </h4>
            <span className="ae-count-badge">
              {summary.sortedExpenses.length}
            </span>
          </div>
          <span className="ae-tag ae-tag-mint tabular-nums font-bold">
            Total: Rs. {summary.totalExpenseAmount.toLocaleString()}
          </span>
        </div>

        <div
          id="analytics-expenses-list"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5"
        >
          {summary.sortedExpenses.length === 0 ? (
            <div className="ae-sub-card p-6 text-center text-xs text-[var(--ae-text-muted)] sm:col-span-2 lg:col-span-3">
              No site cash expenses recorded yet.
            </div>
          ) : (
            summary.sortedExpenses.map(([cat, totalAmt]) => (
              <div
                key={cat}
                className="ae-sub-card px-4 py-3 flex justify-between items-center gap-3 text-xs min-w-0"
              >
                <span className="font-semibold text-[var(--ae-text)] truncate">
                  {cat}
                </span>
                <span className="ae-tag ae-tag-coral-soft shrink-0 tabular-nums font-bold">
                  Rs. {Math.round(totalAmt).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
export default AnalyticsTab;
