import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Clock,
  Compass,
  Laptop,
  Loader2,
  LogOut,
  Mail,
  Monitor,
  Moon,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  UploadCloud,
} from 'lucide-react';
import { api } from '../api/client';
import type { AnalysisResponse } from '../api/types';
import { ChronosCore3D } from '../components/fx/ChronosCore3D';
import { AnimatedCounter } from '../components/fx/ScrollReveal';
import { ErrorBanner } from '../components/StateViews';
import { useAuth } from '../context/AuthContext';
import { useCases } from '../context/CaseContext';
import { type ThemePreference, useTheme } from '../context/ThemeContext';
import { formatLocalShort } from '../utils/eventHelpers';

function detectDeviceLabel(): string {
  const ua = navigator.userAgent;
  const browser = ua.includes('Edg')
    ? 'Edge'
    : ua.includes('Chrome')
      ? 'Chrome'
      : ua.includes('Firefox')
        ? 'Firefox'
        : ua.includes('Safari')
          ? 'Safari'
          : 'Browser';
  const os = ua.includes('Windows')
    ? 'Windows'
    : ua.includes('Mac')
      ? 'macOS'
      : ua.includes('Linux')
        ? 'Linux'
        : 'Device';
  return `${browser} on ${os}`;
}

export function DashboardPage() {
  const { user, logout } = useAuth();
  const { preference, setPreference } = useTheme();
  const {
    cases,
    activeCase,
    loadingCases,
    error: casesError,
    refreshCases,
    setActiveCaseId,
    loadDemo,
  } = useCases();

  const [analysesByCase, setAnalysesByCase] = useState<Record<string, AnalysisResponse>>({});
  const [loadingStats, setLoadingStats] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);
  const navigate = useNavigate();

  const fetchAnalyses = useCallback(async () => {
    if (cases.length === 0) {
      setAnalysesByCase({});
      return;
    }
    setLoadingStats(true);
    setStatsError(null);
    try {
      const results = await Promise.all(
        cases.slice(0, 12).map(async (c) => {
          const data = await api.getAnalysis(c.case_id);
          return [c.case_id, data] as const;
        })
      );
      setAnalysesByCase(Object.fromEntries(results));
    } catch (err) {
      setStatsError(err instanceof Error ? err.message : 'Failed to load case analytics');
    } finally {
      setLoadingStats(false);
    }
  }, [cases]);

  useEffect(() => {
    fetchAnalyses();
  }, [fetchAnalyses]);

  const handleLoadDemo = async () => {
    setDemoLoading(true);
    setStatsError(null);
    try {
      await loadDemo('checkpoint4');
    } catch (err) {
      setStatsError(err instanceof Error ? err.message : 'Failed to load demo dataset');
    } finally {
      setDemoLoading(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/');
  };

  // Real aggregated metrics from FastAPI backend
  const totalCases = cases.length;
  const totalEvidence = cases.reduce((sum, c) => sum + c.evidence_count, 0);
  const totalEvents = cases.reduce((sum, c) => sum + c.event_count, 0);
  const totalAnomalies = Object.values(analysesByCase).reduce((sum, a) => sum + (a.anomalies?.length || 0), 0);

  const riskMix = useMemo(() => {
    const counts = { high: 0, medium: 0, low: 0, normalized: 0, unresolved: 0 };
    Object.values(analysesByCase).forEach((a) => {
      (a.anomalies || []).forEach((an) => {
        const s = an.severity.toLowerCase();
        if (s === 'high' || s === 'critical') counts.high += 1;
        else if (s === 'medium') counts.medium += 1;
        else counts.low += 1;
      });
      counts.normalized += a.ordered_events || 0;
      counts.unresolved += a.unresolved_events || 0;
    });
    return counts;
  }, [analysesByCase]);

  const totalMix = Math.max(
    1,
    riskMix.high + riskMix.medium + riskMix.low + riskMix.normalized + riskMix.unresolved
  );

  // Last 14 days real activity buckets based on case created/updated dates
  const activityDays = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const buckets = Array.from({ length: 14 }, (_, i) => {
      const d = new Date(today);
      d.setDate(today.getDate() - (13 - i));
      const key = d.toISOString().slice(0, 10);
      return {
        key,
        label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        count: 0,
      };
    });
    cases.forEach((c) => {
      const k = (c.updated_at || c.created_at).slice(0, 10);
      const b = buckets.find((item) => item.key === k);
      if (b) b.count += Math.max(1, c.event_count);
    });
    return buckets;
  }, [cases]);

  const maxActivity = Math.max(1, ...activityDays.map((d) => d.count));

  const memberSince = user?.created_at
    ? new Date(user.created_at).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
    : 'Recent';

  const initials = (user?.name || 'IN')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const deviceLabel = useMemo(() => detectDeviceLabel(), []);

  return (
    <div className="space-y-5 animate-fade-in">
      {(casesError || statsError) && (
        <ErrorBanner
          message={casesError || statsError || ''}
          onRetry={() => {
            refreshCases();
            fetchAnalyses();
          }}
        />
      )}

      {/* ============================================================
          ROW 1 — PROFILE HERO CARD + LATEST RECONSTRUCTION 3D CARD
         ============================================================ */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left: YOUR PROFILE */}
        <div className="panel flex flex-col justify-center rounded-[24px] p-6 sm:p-8 xl:col-span-8">
          <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
            {/* Avatar */}
            <div className="relative flex h-24 w-24 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 via-[#4a68ff] to-violet-600 text-2xl font-bold text-white shadow-lg ring-4 ring-[var(--surface-2)]">
              {initials}
              <span className="absolute bottom-1 right-1 h-4 w-4 rounded-full border-2 border-[var(--surface)] bg-emerald-400" />
            </div>

            <div className="min-w-0 space-y-2.5">
              <p className="eyebrow text-[10px]">Your Profile</p>
              <h1 className="display-title truncate text-3xl font-bold sm:text-5xl" style={{ color: 'var(--ink)' }}>
                {user?.name || 'Investigator'}
              </h1>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[11px]"
                  style={{ background: 'var(--surface-2)', color: 'var(--ink-2)', border: '1px solid var(--line)' }}
                >
                  <Mail className="h-3 w-3 opacity-70" />
                  {user?.email || '—'}
                </span>
                <span
                  className="inline-flex items-center rounded-full px-3 py-1 font-mono text-[11px]"
                  style={{ background: 'var(--surface-2)', color: 'var(--muted)', border: '1px solid var(--line)' }}
                >
                  Member since {memberSince}
                </span>
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[11px] font-medium text-emerald-400"
                  style={{ background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.28)' }}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Live
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: LATEST RECONSTRUCTION (Dark 3D Stage Card) */}
        <div className="chronos-stage flex min-h-[210px] flex-col justify-between p-6 xl:col-span-4">
          <div className="pointer-events-none absolute -top-6 left-1/2 h-36 w-56 -translate-x-1/2 opacity-90">
            <ChronosCore3D variant="core" />
          </div>

          <div className="relative z-10 mt-auto space-y-3 pt-20">
            <p className="eyebrow text-[10px] text-slate-400">Latest Investigation</p>
            <h2 className="display-title truncate text-2xl font-bold text-white">
              {activeCase ? activeCase.name : 'No investigations yet'}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {activeCase ? (
                <button
                  onClick={() => navigate('/timeline')}
                  className="liquid-btn inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#07080c]"
                >
                  Open Timeline <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  onClick={() => navigate('/cases/new')}
                  className="liquid-btn inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#07080c]"
                >
                  Start One <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              )}
              {!activeCase && (
                <button
                  onClick={handleLoadDemo}
                  disabled={demoLoading}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-cyan-200 transition hover:bg-white/20 disabled:opacity-50"
                >
                  {demoLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                  Demo
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ============================================================
          ROW 2 — 4 BIG EDITORIAL KPI CARDS
         ============================================================ */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: 'Investigations', value: totalCases },
          { label: 'Anomalies Found', value: totalAnomalies },
          { label: 'Verified Artifacts', value: totalEvidence },
          { label: 'Reconstructed Events', value: totalEvents },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="panel flex flex-col justify-between rounded-[22px] p-5 transition hover:-translate-y-0.5 sm:p-6"
          >
            <p className="eyebrow text-[10px]">{kpi.label}</p>
            <p className="display-title mt-5 text-4xl font-semibold sm:text-5xl" style={{ color: 'var(--ink)' }}>
              <AnimatedCounter value={kpi.value} />
            </p>
          </div>
        ))}
      </div>

      {/* ============================================================
          ROW 3 — ASYMMETRIC BENTO (8 cols Analytics / 4 cols Settings)
         ============================================================ */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* LEFT COLUMN */}
        <div className="space-y-5 xl:col-span-8">
          {/* Risk & Timestamp Mix */}
          <div className="panel rounded-[22px] p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold tracking-tight" style={{ color: 'var(--ink)' }}>
                Risk & signal mix
              </h2>
              <span className="font-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                All time
              </span>
            </div>

            {/* Segmented proportion bar */}
            <div className="mt-4 flex h-2.5 w-full overflow-hidden rounded-full" style={{ background: 'var(--surface-2)' }}>
              {totalEvents > 0 && (
                <>
                  <div style={{ width: `${(riskMix.high / totalMix) * 100}%`, background: '#f43f5e' }} />
                  <div style={{ width: `${(riskMix.medium / totalMix) * 100}%`, background: '#f59e0b' }} />
                  <div style={{ width: `${(riskMix.low / totalMix) * 100}%`, background: '#22d3ee' }} />
                  <div style={{ width: `${(riskMix.normalized / totalMix) * 100}%`, background: '#10b981' }} />
                  <div style={{ width: `${(riskMix.unresolved / totalMix) * 100}%`, background: '#64748b' }} />
                </>
              )}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {[
                { label: 'High Severity', value: riskMix.high, color: '#f43f5e' },
                { label: 'Medium Risk', value: riskMix.medium, color: '#f59e0b' },
                { label: 'Low Observation', value: riskMix.low, color: '#22d3ee' },
                { label: 'Normalized UTC', value: riskMix.normalized, color: '#10b981' },
                { label: 'Unresolved', value: riskMix.unresolved, color: '#64748b' },
              ].map((item) => (
                <span
                  key={item.label}
                  className="inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium"
                  style={{ background: 'var(--surface-2)', border: '1px solid var(--line)', color: 'var(--ink-2)' }}
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: item.color }} />
                  {item.label}
                  <span className="font-mono font-bold" style={{ color: 'var(--ink)' }}>
                    {item.value}
                  </span>
                </span>
              ))}
            </div>
          </div>

          {/* 14-Day Activity */}
          <div className="panel rounded-[22px] p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold tracking-tight" style={{ color: 'var(--ink)' }}>
                Activity
              </h2>
              <span className="font-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                Last 14 days
              </span>
            </div>

            <div className="mt-6 grid grid-cols-14 gap-1.5" style={{ gridTemplateColumns: 'repeat(14, minmax(0, 1fr))' }}>
              {activityDays.map((day) => {
                const heightPct = day.count === 0 ? 4 : Math.max(18, Math.round((day.count / maxActivity) * 100));
                return (
                  <div
                    key={day.key}
                    title={`${day.label}: ${day.count} events`}
                    className="flex h-20 flex-col items-center justify-end"
                  >
                    <div
                      className="w-full rounded-sm transition-all duration-500"
                      style={{
                        height: `${heightPct}%`,
                        background:
                          day.count > 0
                            ? 'linear-gradient(180deg, #22d3ee, #4a68ff)'
                            : 'var(--surface-3)',
                        opacity: day.count > 0 ? 0.95 : 0.45,
                      }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-2 flex items-center justify-between font-mono text-[10px]" style={{ color: 'var(--muted)' }}>
              <span>{activityDays[0]?.label}</span>
              <span>Today</span>
            </div>
          </div>

          {/* Your Investigations */}
          <div className="panel rounded-[22px] p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-bold tracking-tight" style={{ color: 'var(--ink)' }}>
                Your investigations
              </h2>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    refreshCases();
                    fetchAnalyses();
                  }}
                  className="btn-secondary px-3.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider"
                >
                  <RefreshCw className={`h-3 w-3 ${loadingStats ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <Link
                  to="/cases/new"
                  className="btn-primary px-3.5 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider"
                >
                  New
                </Link>
              </div>
            </div>

            {loadingCases ? (
              <div className="mt-4 flex items-center justify-center py-10 text-xs" style={{ color: 'var(--muted)' }}>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading investigations...
              </div>
            ) : cases.length === 0 ? (
              <div
                className="mt-4 flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed py-12 text-center"
                style={{ borderColor: 'var(--line-strong)', background: 'var(--bg)' }}
              >
                <p className="text-xs" style={{ color: 'var(--muted)' }}>
                  Investigations you create while signed in appear here.
                </p>
                <button
                  onClick={handleLoadDemo}
                  disabled={demoLoading}
                  className="btn-secondary py-1.5 text-xs"
                >
                  {demoLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  Load Checkpoint 4 Demo Dataset
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-2">
                {cases.map((c) => {
                  const selected = activeCase?.case_id === c.case_id;
                  const an = analysesByCase[c.case_id];
                  return (
                    <div
                      key={c.case_id}
                      onClick={() => setActiveCaseId(c.case_id)}
                      className="flex cursor-pointer flex-col justify-between gap-3 rounded-2xl p-4 transition sm:flex-row sm:items-center"
                      style={{
                        background: selected ? 'var(--surface-2)' : 'var(--bg)',
                        border: selected ? '1px solid var(--signal)' : '1px solid var(--line)',
                      }}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          {selected && <span className="h-2 w-2 rounded-full bg-[var(--signal)]" />}
                          <p className="truncate text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                            {c.name}
                          </p>
                        </div>
                        <p className="mt-0.5 font-mono text-[10px]" style={{ color: 'var(--muted)' }}>
                          {c.evidence_count} files · {c.event_count} events · {an ? an.anomalies.length : '—'} anomalies · {formatLocalShort(c.updated_at)}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveCaseId(c.case_id);
                            navigate('/timeline');
                          }}
                          className="btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          <Clock className="h-3 w-3" /> Timeline
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveCaseId(c.case_id);
                            navigate('/replay');
                          }}
                          className="btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          <Play className="h-3 w-3" /> Replay
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveCaseId(c.case_id);
                            navigate('/what-if');
                          }}
                          className="btn-secondary px-2.5 py-1 text-[11px]"
                        >
                          <Compass className="h-3 w-3" /> What-If
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN */}
        <div className="space-y-5 xl:col-span-4">
          {/* Sign-in methods */}
          <div className="panel rounded-[22px] p-6">
            <h2 className="text-lg font-bold tracking-tight" style={{ color: 'var(--ink)' }}>
              Sign-in methods
            </h2>
            <div
              className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs"
              style={{ color: 'var(--ink-2)' }}
            >
              <div className="flex items-center gap-2 font-semibold text-emerald-400">
                <ShieldCheck className="h-4 w-4" />
                Secured with scrypt hashing
              </div>
              <p className="mt-1 text-[11px]" style={{ color: 'var(--muted)' }}>
                Your password is salted and hashed on the FastAPI backend. Only an opaque session token is stored locally.
              </p>
            </div>

            <div className="mt-3 space-y-2">
              <div
                className="flex items-center justify-between rounded-xl px-3.5 py-2.5 text-xs"
                style={{ background: 'var(--surface-2)', border: '1px solid var(--line)' }}
              >
                <span className="inline-flex items-center gap-2 font-medium" style={{ color: 'var(--ink)' }}>
                  <Mail className="h-3.5 w-3.5 opacity-70" />
                  Email & password
                </span>
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-400">
                  Connected
                </span>
              </div>
            </div>
          </div>

          {/* Devices */}
          <div className="panel rounded-[22px] p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold tracking-tight" style={{ color: 'var(--ink)' }}>
                Devices
              </h2>
              <span className="font-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                1 signed in
              </span>
            </div>

            <div
              className="mt-4 flex items-center justify-between gap-3 rounded-xl px-3.5 py-3"
              style={{ background: 'var(--surface-2)', border: '1px solid var(--line)' }}
            >
              <div className="flex min-w-0 items-center gap-3">
                <Laptop className="h-4 w-4 shrink-0" style={{ color: 'var(--signal)' }} />
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                    {deviceLabel}
                  </p>
                  <p className="font-mono text-[10px] text-emerald-400">
                    This device · active now
                  </p>
                </div>
              </div>
              <button
                onClick={handleSignOut}
                className="btn-secondary shrink-0 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider"
              >
                <LogOut className="h-3 w-3" />
                Sign out
              </button>
            </div>
          </div>

          {/* Appearance */}
          <div className="panel rounded-[22px] p-6">
            <h2 className="text-lg font-bold tracking-tight" style={{ color: 'var(--ink)' }}>
              Appearance
            </h2>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'system', label: 'System', icon: Monitor },
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'dark', label: 'Dark', icon: Moon },
                ] as Array<{ id: ThemePreference; label: string; icon: typeof Sun }>
              ).map(({ id, label, icon: Icon }) => {
                const active = preference === id;
                return (
                  <button
                    key={id}
                    onClick={() => setPreference(id)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full py-2 font-mono text-[11px] font-semibold transition"
                    style={
                      active
                        ? { background: 'var(--inverse)', color: 'var(--on-inverse)' }
                        : { background: 'var(--surface-2)', color: 'var(--muted)', border: '1px solid var(--line)' }
                    }
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Forensic Launchpad */}
          <div className="panel rounded-[22px] p-6">
            <h2 className="text-lg font-bold tracking-tight" style={{ color: 'var(--ink)' }}>
              Quick tools
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {[
                { to: '/upload', label: 'Upload Vault', icon: UploadCloud },
                { to: '/timeline', label: 'Timeline', icon: Clock },
                { to: '/replay', label: 'Replay Mode', icon: Play },
                { to: '/what-if', label: 'What-If Mode', icon: Compass },
              ].map(({ to, label, icon: Icon }) => (
                <Link
                  key={to}
                  to={to}
                  className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-medium transition hover:border-[var(--signal)]"
                  style={{ background: 'var(--surface-2)', border: '1px solid var(--line)', color: 'var(--ink)' }}
                >
                  <Icon className="h-3.5 w-3.5" style={{ color: 'var(--signal)' }} />
                  {label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
