import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileStack,
  GitFork,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';

interface ReplaySummaryModalProps {
  totalReplayed: number;
  sourceCount: number;
  anomaliesEncountered: number;
  correlationsEncountered: number;
  uncertainTimestamps: number;
  durationText: string;
  onReplayAgain: () => void;
  onReturnToTimeline: () => void;
  onClose: () => void;
}

export function ReplaySummaryModal({
  totalReplayed,
  sourceCount,
  anomaliesEncountered,
  correlationsEncountered,
  uncertainTimestamps,
  durationText,
  onReplayAgain,
  onReturnToTimeline,
  onClose,
}: ReplaySummaryModalProps) {
  const stats = [
    { label: 'Events Replayed', value: totalReplayed, icon: CheckCircle2, color: 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10' },
    { label: 'Evidence Sources', value: sourceCount, icon: FileStack, color: 'text-cyan-300 border-cyan-500/30 bg-cyan-500/10' },
    { label: 'Potential Anomalies', value: anomaliesEncountered, icon: ShieldAlert, color: 'text-rose-300 border-rose-500/30 bg-rose-500/10' },
    { label: 'Correlated Links', value: correlationsEncountered, icon: GitFork, color: 'text-violet-300 border-violet-500/30 bg-violet-500/10' },
    { label: 'Uncertain Timestamps', value: uncertainTimestamps, icon: AlertTriangle, color: 'text-amber-300 border-amber-500/30 bg-amber-500/10' },
    { label: 'Investigation Span', value: durationText, icon: Clock, color: 'text-cyan-200 border-slate-700 bg-slate-800/70' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-fade-in">
      <div className="panel w-full max-w-2xl overflow-hidden border-cyan-500/40 shadow-glowCyan">
        <div className="border-b border-slate-800 bg-gradient-to-r from-cyan-500/10 via-[#101624] to-violet-500/10 px-6 py-5">
          <p className="label-caps text-cyan-400">Playback Complete</p>
          <h2 className="mt-1 text-xl font-bold text-white">Investigation Replay Summary</h2>
          <p className="mt-1 text-xs text-slate-400">
            Chronological reconstruction finished across all normalized UTC events returned by the backend.
          </p>
        </div>

        <div className="p-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            {stats.map(({ label, value, icon: Icon, color }) => (
              <div key={label} className={`rounded-xl border p-4 ${color}`}>
                <Icon className="h-4 w-4 opacity-90" />
                <p className="mt-2 font-mono text-2xl font-bold text-white">{value}</p>
                <p className="mt-0.5 text-[11px] font-medium opacity-85">{label}</p>
              </div>
            ))}
          </div>

          <p className="mt-4 rounded-lg border border-slate-800 bg-[#0b1120] p-3 text-[11px] text-slate-400">
            Note: Potential anomalies reflect deterministic rule matches only and do not represent confirmed criminal activity. Events with missing or invalid timestamps were excluded from chronological playback and preserved without mutation.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
            <button onClick={onClose} className="btn-ghost text-xs">
              Stay in Replay
            </button>
            <button onClick={onReplayAgain} className="btn-secondary text-xs">
              <RotateCcw className="h-3.5 w-3.5" />
              Replay Again
            </button>
            <button onClick={onReturnToTimeline} className="btn-primary text-xs">
              <ArrowLeft className="h-3.5 w-3.5" />
              Return to Full Timeline
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
