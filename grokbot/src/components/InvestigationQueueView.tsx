import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Link2,
  ShieldAlert,
  ShieldOff,
} from 'lucide-react';
import { AnalystDisposition, EvaluatedTransaction } from '../types/fraud';
import { DispositionText, SeverityText } from './StatusIndicator';

interface InvestigationQueueViewProps {
  transactions: EvaluatedTransaction[];
  onUpdateDisposition: (
    txId: string,
    disposition: AnalystDisposition,
    note: string
  ) => void;
}

export function InvestigationQueueView({
  transactions,
  onUpdateDisposition,
}: InvestigationQueueViewProps) {
  const [queueFilter, setQueueFilter] = useState<
    'pending' | 'escalated' | 'blocked' | 'approved'
  >('pending');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState('');

  // Queue includes all transactions with riskScore >= 40 OR manually escalated/blocked
  const flaggedCases = useMemo(
    () =>
      transactions.filter(
        (t) =>
          t.riskScore >= 40 ||
          t.analystDisposition === 'escalated' ||
          t.analystDisposition === 'blocked'
      ),
    [transactions]
  );

  const counts = useMemo(
    () => ({
      pending: flaggedCases.filter((t) => t.analystDisposition === 'pending').length,
      escalated: flaggedCases.filter((t) => t.analystDisposition === 'escalated').length,
      blocked: flaggedCases.filter((t) => t.analystDisposition === 'blocked').length,
      approved: flaggedCases.filter((t) => t.analystDisposition === 'approved').length,
    }),
    [flaggedCases]
  );

  const visibleCases = useMemo(
    () =>
      flaggedCases
        .filter((t) => t.analystDisposition === queueFilter)
        .sort((a, b) => b.riskScore - a.riskScore),
    [flaggedCases, queueFilter]
  );

  useEffect(() => {
    if (!visibleCases.some((c) => c.id === selectedId)) {
      setSelectedId(visibleCases[0]?.id ?? null);
    }
  }, [visibleCases, selectedId]);

  const activeCase = visibleCases.find((c) => c.id === selectedId) ?? null;

  const correlated = useMemo(() => {
    if (!activeCase) return [];
    return transactions.filter(
      (t) =>
        t.id !== activeCase.id &&
        (t.deviceId === activeCase.deviceId || t.ipAddress === activeCase.ipAddress)
    );
  }, [activeCase, transactions]);

  const handleDecision = (disposition: AnalystDisposition) => {
    if (!activeCase) return;
    const defaultNote =
      disposition === 'approved'
        ? 'Verified legitimacy during case triage.'
        : disposition === 'escalated'
          ? 'Escalated for cardholder verification and AML check.'
          : 'Confirmed fraud pattern; transaction blocked and device blacklisted.';
    onUpdateDisposition(activeCase.id, disposition, note.trim() || defaultNote);
    setNote('');
  };

  return (
    <div className="space-y-4">
      {/* Queue Segmented Tabs */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-4">
        <div
          className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md"
          role="tablist"
          aria-label="Investigation queue status"
        >
          {(
            [
              { id: 'pending', label: `Pending Triage (${counts.pending})` },
              { id: 'escalated', label: `Escalated (${counts.escalated})` },
              { id: 'blocked', label: `Blocked (${counts.blocked})` },
              { id: 'approved', label: `Approved (${counts.approved})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={queueFilter === tab.id}
              onClick={() => setQueueFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                queueFilter === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
          Total flagged exposure: $
          {flaggedCases
            .reduce((sum, c) => sum + c.amount, 0)
            .toLocaleString()}
        </div>
      </div>

      {/* Master-Detail Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Case List */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100">
            Case Queue
          </div>

          {visibleCases.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                No cases in {queueFilter} queue
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Switch queue tabs or inject a synthetic anomaly in the Live Ledger.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[620px] overflow-y-auto">
              {visibleCases.map((c) => {
                const isSelected = c.id === activeCase?.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors block ${
                      isSelected
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {c.id}
                      </span>
                      <SeverityText severity={c.severity} score={c.riskScore} />
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {c.accountHolder}
                      </span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                        ${c.amount.toLocaleString()}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {c.primaryTrigger} · {c.city}, {c.country}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Forensic Workbench */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          {!activeCase ? (
            <div className="p-12 text-center text-xs text-slate-500 dark:text-slate-400">
              Select a flagged case from the queue to inspect signal forensics and record an analyst decision.
            </div>
          ) : (
            <div>
              {/* Case Header */}
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-3">
                    <h2 className="font-mono text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      {activeCase.id}
                    </h2>
                    <SeverityText
                      severity={activeCase.severity}
                      score={activeCase.riskScore}
                    />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {activeCase.accountHolder} ({activeCase.accountId}) ·{' '}
                    {activeCase.merchant} · {activeCase.merchantCategory}
                  </p>
                </div>
                <DispositionText disposition={activeCase.analystDisposition} />
              </div>

              {/* Telemetry Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800">
                <div className="p-4">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Amount
                  </div>
                  <div className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                    ${activeCase.amount.toLocaleString()}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Baseline μ ± σ
                  </div>
                  <div className="font-mono text-sm font-medium text-slate-700 dark:text-slate-300 tabular-nums mt-0.5">
                    ${activeCase.baselineMean.toLocaleString()} ± $
                    {activeCase.baselineStdDev.toLocaleString()}
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Travel Velocity
                  </div>
                  <div className="font-mono text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                    {activeCase.travelSpeedKmh.toLocaleString()} km/h
                  </div>
                </div>
                <div className="p-4">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    60m Velocity
                  </div>
                  <div className="font-mono text-sm font-medium text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                    {activeCase.velocity1h} txns/hr
                  </div>
                </div>
              </div>

              <div className="p-5 space-y-5">
                {/* Signal Attribution Table */}
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2.5">
                    Triggered Signal Breakdown
                  </h3>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-200 dark:divide-slate-800">
                    {activeCase.signals.map((sig) => (
                      <div
                        key={sig.key}
                        className="px-3.5 py-2.5 flex items-start justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                            {sig.label}{' '}
                            <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                              ({sig.metricValue})
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {sig.rationale}
                          </div>
                        </div>
                        <span
                          className={`font-mono text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                            sig.triggered
                              ? 'text-red-600 dark:text-red-400'
                              : sig.points > 0
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          +{sig.points} pts
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Correlated Fraud Ring Entities */}
                {correlated.length > 0 && (
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                      <Link2 className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                      Entity Ring Overlap ({correlated.length} linked events)
                    </div>
                    <div className="border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                      {correlated.map((rel) => (
                        <div
                          key={rel.id}
                          className="px-3.5 py-2 flex items-center justify-between gap-3"
                        >
                          <div>
                            <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                              {rel.id}
                            </span>{' '}
                            <span className="text-slate-600 dark:text-slate-400">
                              · {rel.accountHolder} ({rel.accountId})
                            </span>
                            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {rel.deviceId === activeCase.deviceId
                                ? `Device ${rel.deviceId}`
                                : ''}{' '}
                              {rel.ipAddress === activeCase.ipAddress
                                ? `IP ${rel.ipAddress}`
                                : ''}
                            </div>
                          </div>
                          <SeverityText severity={rel.severity} score={rel.riskScore} />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Audit History */}
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                    Case Audit Log
                  </h3>
                  <div className="space-y-1.5 text-xs">
                    {activeCase.auditTrail.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-start justify-between gap-3 text-slate-600 dark:text-slate-400"
                      >
                        <div>
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {a.action}
                          </span>{' '}
                          ({a.actor}) — {a.note}
                        </div>
                        <span className="font-mono text-[11px] tabular-nums shrink-0">
                          {new Date(a.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Disposition Actions */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Resolution Note
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Document evidence, outreach confirmation, or rule override reason..."
                      className="mt-1.5 w-full px-3 py-2 text-xs font-normal bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </label>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => handleDecision('approved')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Approve &amp; Whitelist
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision('escalated')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors whitespace-nowrap shrink-0"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      Escalate
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision('blocked')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-red-600 text-white hover:bg-red-700 transition-colors whitespace-nowrap shrink-0"
                    >
                      <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                      Confirm Block
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
