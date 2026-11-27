import { useState } from 'react';
import {
  CheckCircle2,
  Globe,
  Link2,
  ShieldAlert,
  ShieldOff,
  Smartphone,
  X,
} from 'lucide-react';
import { AnalystDisposition, EvaluatedTransaction } from '../types/fraud';
import { DispositionText, SeverityText } from './StatusIndicator';

interface TransactionInspectorProps {
  transaction: EvaluatedTransaction | null;
  allTransactions: EvaluatedTransaction[];
  onClose: () => void;
  onUpdateDisposition: (
    txId: string,
    disposition: AnalystDisposition,
    note: string
  ) => void;
  onSelectTransaction: (tx: EvaluatedTransaction) => void;
}

export function TransactionInspector({
  transaction,
  allTransactions,
  onClose,
  onUpdateDisposition,
  onSelectTransaction,
}: TransactionInspectorProps) {
  const [note, setNote] = useState('');

  if (!transaction) return null;

  const correlatedEntities = allTransactions.filter(
    (other) =>
      other.id !== transaction.id &&
      (other.deviceId === transaction.deviceId ||
        other.ipAddress === transaction.ipAddress)
  );

  // Spend distribution visual bounds
  const upperNormal = transaction.baselineMean + transaction.baselineStdDev * 2;
  const maxScale = Math.max(upperNormal * 1.4, transaction.amount * 1.15);
  const meanPct = Math.min(95, (transaction.baselineMean / maxScale) * 100);
  const upperPct = Math.min(96, (upperNormal / maxScale) * 100);
  const observedPct = Math.min(98, (transaction.amount / maxScale) * 100);

  const handleAction = (disposition: AnalystDisposition) => {
    const defaultNote =
      disposition === 'approved'
        ? 'Verified legitimacy with account telemetry.'
        : disposition === 'escalated'
          ? 'Escalated to senior fraud operations for outreach.'
          : 'Blocked transaction and flagged device fingerprint.';
    onUpdateDisposition(transaction.id, disposition, note.trim() || defaultNote);
    setNote('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/35 dark:bg-slate-950/65"
      role="dialog"
      aria-modal="true"
      aria-label={`Forensic inspection for ${transaction.id}`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 h-full overflow-y-auto flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="sticky top-0 z-10 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 py-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <span className="font-mono text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {transaction.id}
              </span>
              <SeverityText
                severity={transaction.severity}
                score={transaction.riskScore}
              />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
              {transaction.accountHolder} · {transaction.accountId} ·{' '}
              {new Date(transaction.timestamp).toLocaleString()}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Close inspector"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 flex-1">
          {/* Primary Financial & Telemetry Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Transaction Amount
              </div>
              <div className="font-mono text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                ${transaction.amount.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Z-Score Deviation
              </div>
              <div
                className={`font-mono text-lg font-semibold tabular-nums mt-0.5 ${
                  transaction.zScore >= 2.5
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {transaction.zScore >= 0 ? '+' : ''}
                {transaction.zScore.toFixed(2)}σ
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                60m Velocity
              </div>
              <div className="font-mono text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                {transaction.velocity1h} txns/hr
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Disposition
              </div>
              <div className="mt-1.5">
                <DispositionText disposition={transaction.analystDisposition} />
              </div>
            </div>
          </div>

          {/* Account Statistical Spend Baseline Bar */}
          <div>
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-medium text-slate-900 dark:text-slate-100">
                Spend Envelope vs. 90-Day Account Baseline
              </span>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                μ=${transaction.baselineMean.toLocaleString()} · σ=$
                {transaction.baselineStdDev.toLocaleString()}
              </span>
            </div>
            <div className="relative h-7 bg-slate-100 dark:bg-slate-800 rounded-md overflow-hidden border border-slate-200 dark:border-slate-700">
              {/* Normal 2-sigma band */}
              <div
                className="absolute inset-y-0 left-0 bg-emerald-500/15 dark:bg-emerald-500/20 border-r border-emerald-600/40"
                style={{ width: `${upperPct}%` }}
              />
              {/* Mean marker */}
              <div
                className="absolute inset-y-0 w-0.5 bg-slate-500 dark:bg-slate-400"
                style={{ left: `${meanPct}%` }}
              />
              {/* Observed Transaction marker */}
              <div
                className={`absolute top-1 bottom-1 w-1.5 rounded-sm ${
                  transaction.severity === 'critical'
                    ? 'bg-red-600 dark:bg-red-400'
                    : transaction.severity === 'elevated'
                      ? 'bg-amber-600 dark:bg-amber-400'
                      : 'bg-blue-600 dark:bg-blue-400'
                }`}
                style={{ left: `calc(${observedPct}% - 3px)` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-1.5">
              <span>$0</span>
              <span>Normal Upper (+2σ): ${Math.round(upperNormal).toLocaleString()}</span>
              <span>Observed: ${transaction.amount.toLocaleString()}</span>
            </div>
          </div>

          {/* Network & Device Telemetry */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 border-y border-slate-200 dark:border-slate-800 text-xs">
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 font-medium text-slate-900 dark:text-slate-100">
                <Globe className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                Geolocation &amp; Corridor
              </div>
              <div className="space-y-1 text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                <div>
                  Origin: {transaction.city}, {transaction.country} (Expected:{' '}
                  {transaction.expectedCountry})
                </div>
                <div>
                  IP: {transaction.ipAddress} · BIN: {transaction.binCountry}
                </div>
                <div>
                  Shift: {transaction.distanceKm.toLocaleString()} km in{' '}
                  {transaction.timeDeltaHours.toFixed(1)}h (
                  {transaction.travelSpeedKmh.toLocaleString()} km/h)
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-1.5 font-medium text-slate-900 dark:text-slate-100">
                <Smartphone className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                Device &amp; Settlement Rail
              </div>
              <div className="space-y-1 text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                <div>
                  Device: {transaction.deviceId} (
                  {transaction.isKnownDevice ? 'Known' : 'Unseen'})
                </div>
                <div>
                  Merchant: {transaction.merchant} · {transaction.merchantCategory}
                </div>
                <div>
                  Mode: {transaction.cardPresent ? 'Card Present' : 'Card-Not-Present'}
                </div>
              </div>
            </div>
          </div>

          {/* Signal Attribution Breakdown */}
          <div>
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-3">
              Rule Signal Attribution ({transaction.riskScore}/100 Composite)
            </h3>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md">
              {transaction.signals.map((sig) => (
                <div
                  key={sig.key}
                  className="px-3.5 py-2.5 flex items-start justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-900 dark:text-slate-100">
                      <span>{sig.label}</span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                        {sig.metricValue}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {sig.rationale}
                    </p>
                  </div>
                  <div
                    className={`font-mono text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                      sig.triggered
                        ? 'text-red-600 dark:text-red-400'
                        : sig.points > 0
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    +{sig.points} / {sig.maxPoints}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Correlated Entities (Shared IP or Device Ring Detection) */}
          {correlatedEntities.length > 0 && (
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                <Link2 className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                Correlated Network &amp; Device Overlap ({correlatedEntities.length})
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded-md divide-y divide-slate-200 dark:divide-slate-800">
                {correlatedEntities.map((rel) => {
                  const matchType =
                    rel.deviceId === transaction.deviceId &&
                    rel.ipAddress === transaction.ipAddress
                      ? 'Shared Device & IP'
                      : rel.deviceId === transaction.deviceId
                        ? `Shared Device (${rel.deviceId})`
                        : `Shared IP (${rel.ipAddress})`;

                  return (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() => onSelectTransaction(rel)}
                      className="w-full px-3.5 py-2 text-left flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          <span className="font-mono">{rel.id}</span> · {rel.accountHolder}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          {matchType}
                        </div>
                      </div>
                      <SeverityText severity={rel.severity} score={rel.riskScore} />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Audit Trail */}
          <div>
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
              Decision Audit Trail
            </h3>
            <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-2.5">
              {transaction.auditTrail.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {entry.action}
                    </span>{' '}
                    <span className="text-slate-500 dark:text-slate-400">
                      by {entry.actor} — {entry.note}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                    {new Date(entry.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Sticky Analyst Action Footer */}
        <div className="sticky bottom-0 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add analyst investigation note (optional)..."
            className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => handleAction('approved')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Approve
            </button>
            <button
              type="button"
              onClick={() => handleAction('escalated')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors whitespace-nowrap shrink-0"
            >
              <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              Escalate
            </button>
            <button
              type="button"
              onClick={() => handleAction('blocked')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-red-600 text-white hover:bg-red-700 transition-colors whitespace-nowrap shrink-0"
            >
              <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
              Block Transaction
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
