import { AlertTriangle, CheckCircle2, Clock, ShieldAlert, ShieldOff } from 'lucide-react';
import { AnalystDisposition, SeverityLevel } from '../types/fraud';

export function SeverityText({
  severity,
  score,
}: {
  severity: SeverityLevel;
  score: number;
}) {
  if (severity === 'critical') {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold tabular-nums text-red-600 dark:text-red-400 whitespace-nowrap">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{score}</span>
        <span className="font-sans font-medium">Critical</span>
      </span>
    );
  }

  if (severity === 'elevated') {
    return (
      <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold tabular-nums text-amber-600 dark:text-amber-400 whitespace-nowrap">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{score}</span>
        <span className="font-sans font-medium">Review</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-medium tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{score}</span>
      <span className="font-sans font-medium">Cleared</span>
    </span>
  );
}

export function DispositionText({ disposition }: { disposition: AnalystDisposition }) {
  switch (disposition) {
    case 'blocked':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400 whitespace-nowrap">
          <ShieldOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Blocked
        </span>
      );
    case 'escalated':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400 whitespace-nowrap">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Escalated
        </span>
      );
    case 'approved':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Approved
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Pending Triage
        </span>
      );
  }
}
