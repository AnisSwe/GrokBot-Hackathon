import { ArrowRight } from 'lucide-react';
import { EvaluatedTransaction, HourlyBucket, RuleEngineConfig } from '../types/fraud';
import { AnomalyTimeChart } from './AnomalyTimeChart';
import { DispositionText, SeverityText } from './StatusIndicator';

interface OverviewViewProps {
  transactions: EvaluatedTransaction[];
  buckets: HourlyBucket[];
  rules: RuleEngineConfig;
  onInspectTransaction: (tx: EvaluatedTransaction) => void;
  onNavigate: (tab: 'transactions' | 'cases' | 'rules') => void;
}

export function OverviewView({
  transactions,
  buckets,
  rules,
  onInspectTransaction,
  onNavigate,
}: OverviewViewProps) {
  const totalCount = transactions.length;
  const totalVolume = transactions.reduce((sum, t) => sum + t.amount, 0);

  const flagged = transactions.filter((t) => t.riskScore >= rules.reviewCutoff);
  const critical = transactions.filter((t) => t.riskScore >= rules.criticalCutoff);
  const blockedExposure = transactions
    .filter((t) => t.systemDecision === 'blocked' || t.analystDisposition === 'blocked')
    .reduce((sum, t) => sum + t.amount, 0);
  const pendingReview = transactions.filter(
    (t) => t.analystDisposition === 'pending' || t.analystDisposition === 'escalated'
  );

  const anomalyRate = totalCount > 0 ? ((flagged.length / totalCount) * 100).toFixed(1) : '0.0';

  // Aggregate signal trigger counts
  const signalStats = [
    { key: 'amount_zscore', label: 'Amount Z-Score Deviation' },
    { key: 'velocity_burst', label: '60-Min Velocity Burst' },
    { key: 'geo_impossible_travel', label: 'Geo-Velocity & Corridor' },
    { key: 'device_identity_drift', label: 'Device Fingerprint Drift' },
    { key: 'high_risk_rail', label: 'Settlement Rail Exposure' },
  ].map((meta) => {
    const count = transactions.filter((t) =>
      t.signals.some((s) => s.key === meta.key && s.triggered)
    ).length;
    const share = flagged.length > 0 ? Math.min(100, Math.round((count / Math.max(1, flagged.length)) * 100)) : 0;
    return { ...meta, count, share };
  });

  const recentCritical = [...transactions]
    .filter((t) => t.riskScore >= rules.reviewCutoff)
    .sort((a, b) => b.riskScore - a.riskScore || new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 7);

  return (
    <div className="space-y-6">
      {/* 4-Column Hairline KPI Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Screened Volume (24h)
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            ${totalVolume.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {totalCount} transactions evaluated
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Flagged Anomalies
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
            {flagged.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {anomalyRate}% flag rate · {critical.length} critical
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Blocked Exposure
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-red-600 dark:text-red-400 tabular-nums">
            ${blockedExposure.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Prevented across high-risk rails
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Active Triage Queue
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
            {pendingReview.length}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('cases')}
            className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
          >
            Open investigation queue
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Primary Time-Series Chart Surface */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
        <AnomalyTimeChart
          buckets={buckets}
          reviewCutoff={rules.reviewCutoff}
          criticalCutoff={rules.criticalCutoff}
        />
      </div>

      {/* Bottom Split: Signal Attribution + Priority Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Signal Trigger Frequency (4 cols) */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Detector Signal Breakdown
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Triggers across {flagged.length} flagged events
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('rules')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              Tune rules
            </button>
          </div>

          <div className="space-y-4">
            {signalStats.map((item) => (
              <div key={item.key}>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {item.label}
                  </span>
                  <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {item.count} triggers ({item.share}%)
                  </span>
                </div>
                <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                  <div
                    className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-200"
                    style={{ width: `${item.share}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Priority Flagged Alerts Table (7 cols) */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Highest-Severity Anomalies
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Select any row to inspect Z-score telemetry and correlated entities
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              Full ledger
            </button>
          </div>

          {recentCritical.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No anomalies match current rule thresholds.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                    <th className="py-2.5 px-4">Transaction</th>
                    <th className="py-2.5 px-3">Account &amp; Merchant</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3">Risk Score</th>
                    <th className="py-2.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {recentCritical.map((tx) => (
                    <tr
                      key={tx.id}
                      onClick={() => onInspectTransaction(tx)}
                      className="h-11 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
                    >
                      <td className="py-2 px-4 font-mono text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                        {tx.id}
                      </td>
                      <td className="py-2 px-3 min-w-[180px]">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[210px]">
                          {tx.accountHolder}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[210px]">
                          {tx.merchant} · {tx.country}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-medium text-slate-900 dark:text-slate-100 tabular-nums whitespace-nowrap">
                        ${tx.amount.toLocaleString()}
                      </td>
                      <td className="py-2 px-3">
                        <SeverityText severity={tx.severity} score={tx.riskScore} />
                      </td>
                      <td className="py-2 px-4">
                        <DispositionText disposition={tx.analystDisposition} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
