import type { LucideIcon } from 'lucide-react';
import { AnimatedCounter } from './fx/ScrollReveal';
import { TiltCard } from './fx/TiltCard';

interface StatCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  icon: LucideIcon;
  accent?: 'cyan' | 'purple' | 'emerald' | 'amber' | 'rose';
}

const ACCENTS = {
  cyan: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/25',
  purple: 'text-violet-400 bg-violet-500/10 border-violet-500/25',
  emerald: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
  amber: 'text-amber-400 bg-amber-500/10 border-amber-500/25',
  rose: 'text-rose-400 bg-rose-500/10 border-rose-500/25',
};

export function StatCard({ label, value, sublabel, icon: Icon, accent = 'cyan' }: StatCardProps) {
  return (
    <TiltCard className="panel group relative overflow-hidden p-5" maxTilt={5}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="label-caps">{label}</p>
          <p className="mt-2 font-mono text-3xl font-semibold tracking-tight" style={{ color: 'var(--ink)' }}>
            {typeof value === 'number' ? <AnimatedCounter value={value} /> : value}
          </p>
          {sublabel && (
            <p className="mt-1 text-xs" style={{ color: 'var(--muted)' }}>
              {sublabel}
            </p>
          )}
        </div>
        <div className={`rounded-xl border p-2.5 ${ACCENTS[accent]}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </TiltCard>
  );
}
