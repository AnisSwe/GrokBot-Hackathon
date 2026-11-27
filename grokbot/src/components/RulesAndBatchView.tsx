import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Play, RotateCcw, Upload } from 'lucide-react';
import {
  DEFAULT_RULE_CONFIG,
  evaluateTransaction,
  exportTransactionsCsv,
  parseAndScoreBatchCsv,
  SAMPLE_BATCH_CSV,
} from '../engine/anomalyEngine';
import { EvaluatedTransaction, RuleEngineConfig } from '../types/fraud';
import { SeverityText } from './StatusIndicator';

interface RulesAndBatchViewProps {
  rules: RuleEngineConfig;
  transactions: EvaluatedTransaction[];
  onApplyRules: (nextRules: RuleEngineConfig) => void;
  onInspectTransaction: (tx: EvaluatedTransaction) => void;
}

export function RulesAndBatchView({
  rules,
  transactions,
  onApplyRules,
  onInspectTransaction,
}: RulesAndBatchViewProps) {
  const [draft, setDraft] = useState<RuleEngineConfig>(rules);
  const [savedNotice, setSavedNotice] = useState(false);

  // Batch CSV scanner state
  const [csvInput, setCsvInput] = useState<string>(SAMPLE_BATCH_CSV);
  const [batchResults, setBatchResults] = useState<EvaluatedTransaction[]>(() =>
    parseAndScoreBatchCsv(SAMPLE_BATCH_CSV, rules).results
  );
  const [batchErrors, setBatchErrors] = useState<string[]>([]);

  // Live portfolio impact simulation before saving
  const impactPreview = useMemo(() => {
    const simulated = transactions.map((tx) =>
      evaluateTransaction(tx, draft, tx.analystDisposition, tx.auditTrail)
    );
    const currentCritical = transactions.filter((t) => t.severity === 'critical').length;
    const currentReview = transactions.filter((t) => t.severity === 'elevated').length;
    const nextCritical = simulated.filter((t) => t.severity === 'critical').length;
    const nextReview = simulated.filter((t) => t.severity === 'elevated').length;

    return {
      currentCritical,
      currentReview,
      nextCritical,
      nextReview,
      deltaCritical: nextCritical - currentCritical,
      deltaReview: nextReview - currentReview,
    };
  }, [transactions, draft]);

  const isDirty = JSON.stringify(draft) !== JSON.stringify(rules);

  const handleApply = () => {
    onApplyRules(draft);
    setBatchResults(parseAndScoreBatchCsv(csvInput, draft).results);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleReset = () => {
    setDraft(DEFAULT_RULE_CONFIG);
    onApplyRules(DEFAULT_RULE_CONFIG);
    setBatchResults(parseAndScoreBatchCsv(csvInput, DEFAULT_RULE_CONFIG).results);
  };

  const handleRunBatch = () => {
    const { results, errors } = parseAndScoreBatchCsv(csvInput, draft);
    setBatchResults(results);
    setBatchErrors(errors);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setCsvInput(text);
      const { results, errors } = parseAndScoreBatchCsv(text, draft);
      setBatchResults(results);
      setBatchErrors(errors);
    };
    reader.readAsText(file);
  };

  const handleDownloadBatchCsv = () => {
    if (batchResults.length === 0) return;
    const csv = exportTransactionsCsv(batchResults);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sentinel-batch-scored-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Section 1: Rule Engine Calibration */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Detection Threshold &amp; Weight Calibration
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Adjust statistical bounds and signal weights; changes re-score all transactions immediately upon apply
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset Defaults
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={!isDirty && !savedNotice}
              className="px-4 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {savedNotice ? 'Calibration Applied' : 'Apply Calibration'}
            </button>
          </div>
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Threshold Controls */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="zscore-slider" className="font-medium text-slate-800 dark:text-slate-200">
                  Amount Z-Score Cutoff
                </label>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {draft.zScoreThreshold.toFixed(1)}σ
                </span>
              </div>
              <input
                id="zscore-slider"
                type="range"
                min="1.5"
                max="5.0"
                step="0.1"
                value={draft.zScoreThreshold}
                onChange={(e) =>
                  setDraft({ ...draft, zScoreThreshold: Number(e.target.value) })
                }
                className="w-full accent-blue-600"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Standard deviations above account 90-day mean
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="velocity-slider" className="font-medium text-slate-800 dark:text-slate-200">
                  60-Min Velocity Burst Limit
                </label>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {draft.velocity1hLimit} txns/hr
                </span>
              </div>
              <input
                id="velocity-slider"
                type="range"
                min="2"
                max="10"
                step="1"
                value={draft.velocity1hLimit}
                onChange={(e) =>
                  setDraft({ ...draft, velocity1hLimit: Number(e.target.value) })
                }
                className="w-full accent-blue-600"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Authorizations within trailing 60 minutes
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="travel-slider" className="font-medium text-slate-800 dark:text-slate-200">
                  Impossible Travel Speed
                </label>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {draft.travelSpeedLimitKmh} km/h
                </span>
              </div>
              <input
                id="travel-slider"
                type="range"
                min="500"
                max="1400"
                step="50"
                value={draft.travelSpeedLimitKmh}
                onChange={(e) =>
                  setDraft({ ...draft, travelSpeedLimitKmh: Number(e.target.value) })
                }
                className="w-full accent-blue-600"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Physical transit threshold between consecutive geos
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="cnp-slider" className="font-medium text-slate-800 dark:text-slate-200">
                  High-Value CNP Threshold
                </label>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  ${draft.highValueCnpUsd.toLocaleString()}
                </span>
              </div>
              <input
                id="cnp-slider"
                type="range"
                min="500"
                max="6000"
                step="250"
                value={draft.highValueCnpUsd}
                onChange={(e) =>
                  setDraft({ ...draft, highValueCnpUsd: Number(e.target.value) })
                }
                className="w-full accent-blue-600"
              />
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Floor for card-not-present device &amp; rail escalation
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="review-cutoff" className="font-medium text-slate-800 dark:text-slate-200">
                  Review Queue Cutoff
                </label>
                <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                  Score ≥ {draft.reviewCutoff}
                </span>
              </div>
              <input
                id="review-cutoff"
                type="range"
                min="25"
                max="60"
                step="5"
                value={draft.reviewCutoff}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setDraft({
                    ...draft,
                    reviewCutoff: val,
                    criticalCutoff: Math.max(val + 10, draft.criticalCutoff),
                  });
                }}
                className="w-full accent-amber-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="critical-cutoff" className="font-medium text-slate-800 dark:text-slate-200">
                  Auto-Block Critical Cutoff
                </label>
                <span className="font-mono font-semibold text-red-600 dark:text-red-400 tabular-nums">
                  Score ≥ {draft.criticalCutoff}
                </span>
              </div>
              <input
                id="critical-cutoff"
                type="range"
                min="55"
                max="90"
                step="5"
                value={draft.criticalCutoff}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    criticalCutoff: Math.max(draft.reviewCutoff + 10, Number(e.target.value)),
                  })
                }
                className="w-full accent-red-600"
              />
            </div>
          </div>

          {/* Right: Signal Weight Mix + Live Portfolio Impact Preview */}
          <div className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 pt-5 lg:pt-0 lg:pl-6 space-y-5">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Portfolio Backtest Impact ({transactions.length} txns)
              </h3>
              <div className="grid grid-cols-2 gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Critical Alerts
                  </div>
                  <div className="font-mono text-lg font-semibold text-red-600 dark:text-red-400 tabular-nums mt-0.5">
                    {impactPreview.nextCritical}{' '}
                    <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                      ({impactPreview.deltaCritical >= 0 ? '+' : ''}
                      {impactPreview.deltaCritical})
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Review Queue
                  </div>
                  <div className="font-mono text-lg font-semibold text-amber-600 dark:text-amber-400 tabular-nums mt-0.5">
                    {impactPreview.nextReview}{' '}
                    <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                      ({impactPreview.deltaReview >= 0 ? '+' : ''}
                      {impactPreview.deltaReview})
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Signal Weight Allocation (Max Points)
              </h3>
              {(
                [
                  { key: 'amountZScore', label: 'Amount Z-Score' },
                  { key: 'geoImpossibleTravel', label: 'Geo-Velocity' },
                  { key: 'velocityBurst', label: '60m Velocity Burst' },
                  { key: 'deviceIdentityDrift', label: 'Device Drift' },
                  { key: 'highRiskRail', label: 'High-Risk Rail' },
                ] as const
              ).map((w) => (
                <div key={w.key} className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-700 dark:text-slate-300 w-36 shrink-0">
                    {w.label}
                  </span>
                  <input
                    type="range"
                    min="5"
                    max="40"
                    step="1"
                    value={draft.weights[w.key]}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        weights: {
                          ...draft.weights,
                          [w.key]: Number(e.target.value),
                        },
                      })
                    }
                    aria-label={`${w.label} weight`}
                    className="flex-1 accent-blue-600"
                  />
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100 w-10 text-right">
                    {draft.weights[w.key]} pt
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: Batch CSV Transaction Scanner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Batch CSV Anomaly Scanner
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Upload or paste transaction CSV records to score against active rules and export flagged findings
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition-colors whitespace-nowrap shrink-0">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Upload CSV
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                setCsvInput(SAMPLE_BATCH_CSV);
                const { results, errors } = parseAndScoreBatchCsv(SAMPLE_BATCH_CSV, draft);
                setBatchResults(results);
                setBatchErrors(errors);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              Load Sample
            </button>
            <button
              type="button"
              onClick={handleRunBatch}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Run Anomaly Scan
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <textarea
            value={csvInput}
            onChange={(e) => setCsvInput(e.target.value)}
            rows={5}
            aria-label="Batch CSV input"
            className="w-full p-3 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />

          {batchErrors.length > 0 && (
            <div className="p-3 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-md text-xs text-red-700 dark:text-red-300">
              {batchErrors.join(' · ')}
            </div>
          )}

          {batchResults.length > 0 && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 text-xs">
                <div className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  Scored {batchResults.length} rows ·{' '}
                  <span className="text-red-600 dark:text-red-400 font-semibold">
                    {batchResults.filter((r) => r.severity === 'critical').length} critical
                  </span>{' '}
                  ·{' '}
                  <span className="text-amber-600 dark:text-amber-400 font-semibold">
                    {batchResults.filter((r) => r.severity === 'elevated').length} review
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadBatchCsv}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Download Scored CSV
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2 px-4">Batch ID</th>
                      <th className="py-2 px-3">Account</th>
                      <th className="py-2 px-3">Merchant</th>
                      <th className="py-2 px-3 text-right">Amount</th>
                      <th className="py-2 px-3 text-right">Z-Score</th>
                      <th className="py-2 px-3">Risk Score</th>
                      <th className="py-2 px-4">Primary Signal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {batchResults.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => onInspectTransaction(row)}
                        className="h-10 hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
                      >
                        <td className="py-2 px-4 font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                          {row.id}
                        </td>
                        <td className="py-2 px-3 text-slate-800 dark:text-slate-200">
                          {row.accountHolder}
                        </td>
                        <td className="py-2 px-3 text-slate-600 dark:text-slate-400">
                          {row.merchant}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          ${row.amount.toLocaleString()}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {row.zScore >= 0 ? '+' : ''}
                          {row.zScore.toFixed(2)}σ
                        </td>
                        <td className="py-2 px-3">
                          <SeverityText severity={row.severity} score={row.riskScore} />
                        </td>
                        <td className="py-2 px-4 text-slate-600 dark:text-slate-400 truncate max-w-[240px]">
                          {row.primaryTrigger}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
