import { AlertTriangle, FolderPlus, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';

export function LoadingView({ message = 'Loading forensic data...' }: { message?: string }) {
  return (
    <div className="panel flex flex-col items-center justify-center gap-3 py-16 text-center">
      <Loader2 className="h-7 w-7 animate-spin text-cyan-400" />
      <p className="text-sm text-slate-400">{message}</p>
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 sm:flex-row sm:items-center">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
        <div>
          <p className="text-sm font-medium text-rose-200">Backend Communication Error</p>
          <p className="mt-0.5 text-xs text-rose-300/90">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button onClick={onRetry} className="btn-secondary shrink-0 border-rose-500/40 text-xs">
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="panel flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <div className="rounded-full border border-slate-700/80 bg-slate-800/60 p-3 text-slate-400">
        <Sparkles className="h-5 w-5" />
      </div>
      <h3 className="text-base font-semibold text-slate-100">{title}</h3>
      <p className="max-w-md text-sm text-slate-400">{description}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function NoCaseSelected({ onLoadDemo }: { onLoadDemo?: () => void }) {
  return (
    <EmptyState
      title="No Active Investigation Selected"
      description="Create a new forensic investigation or load one of the synthetic datasets through the FastAPI backend to inspect timelines, correlations, anomalies, and reports."
      action={
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link to="/cases/new" className="btn-primary">
            <FolderPlus className="h-4 w-4" />
            Create Investigation
          </Link>
          {onLoadDemo && (
            <button onClick={onLoadDemo} className="btn-secondary">
              <Sparkles className="h-4 w-4 text-violet-300" />
              Load Demo Dataset
            </button>
          )}
        </div>
      }
    />
  );
}
