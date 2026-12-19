import { AlertCircle, CheckCircle2, HelpCircle, ShieldAlert } from 'lucide-react';
import type { TimestampStatus } from '../api/types';

export function TimestampStatusBadge({ status }: { status: TimestampStatus | string }) {
  switch (status) {
    case 'normalized':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
          <CheckCircle2 className="h-3 w-3" />
          normalized
        </span>
      );
    case 'missing_timezone':
    case 'ambiguous_timezone':
    case 'ambiguous':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
          <HelpCircle className="h-3 w-3" />
          {status.replace(/_/g, ' ')}
        </span>
      );
    case 'invalid':
    case 'unsupported':
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300">
          <AlertCircle className="h-3 w-3" />
          {status}
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300">
          {status}
        </span>
      );
  }
}

export function SeverityBadge({ severity }: { severity: string }) {
  const level = severity.toLowerCase();
  if (level === 'high' || level === 'critical') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-rose-300">
        <ShieldAlert className="h-3 w-3" />
        {severity}
      </span>
    );
  }
  if (level === 'medium') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-300">
        {severity}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-cyan-300">
      {severity}
    </span>
  );
}

export function ConfidenceBadge({ confidence }: { confidence: string }) {
  const c = confidence.toLowerCase();
  const styles =
    c === 'high'
      ? 'border-violet-500/40 bg-violet-500/15 text-violet-300'
      : c === 'medium'
        ? 'border-cyan-500/35 bg-cyan-500/10 text-cyan-300'
        : 'border-slate-700 bg-slate-800 text-slate-300';
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium capitalize ${styles}`}>
      {confidence} confidence
    </span>
  );
}
