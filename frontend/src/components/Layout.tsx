import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Loader2,
  LogOut,
  Menu,
  Moon,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCases } from '../context/CaseContext';
import { useTheme } from '../context/ThemeContext';
import { ChronosLogo } from './ChronosLogo';

const WORKFLOW_STEPS = [
  { step: '01', to: '/cases/new', label: 'Create' },
  { step: '02', to: '/upload', label: 'Upload' },
  { step: '03', to: '/timeline', label: 'Timeline' },
  { step: '04', to: '/replay', label: 'Replay' },
  { step: '05', to: '/what-if', label: 'What-If' },
  { step: '06', to: '/correlations', label: 'Correlations' },
  { step: '07', to: '/anomalies', label: 'Anomalies' },
  { step: '08', to: '/integrity', label: 'Integrity' },
  { step: '09', to: '/reports', label: 'Reports' },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { cases, activeCaseId, setActiveCaseId, health, loadDemo } = useCases();
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);
  const location = useLocation();
  const navigate = useNavigate();

  // Pure Veriq-style profile dashboard has NO sidebar and NO step bar
  const isProfileDashboard = location.pathname === '/dashboard';

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const handleLoadDemo = async () => {
    setLoadingDemo(true);
    setDemoError(null);
    try {
      await loadDemo('checkpoint4');
      setMenuOpen(false);
      navigate('/timeline');
    } catch (err) {
      setDemoError(err instanceof Error ? err.message : 'Failed to load demo dataset');
    } finally {
      setLoadingDemo(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setMenuOpen(false);
    navigate('/');
  };

  const initials = (user?.name || 'U')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 1)
    .toUpperCase();

  const healthColor =
    health?.status === 'ok'
      ? 'bg-emerald-400'
      : health?.status === 'degraded'
        ? 'bg-amber-400'
        : 'bg-rose-500';

  const healthLabel =
    health?.status === 'ok'
      ? 'API · Redis'
      : health?.status === 'degraded'
        ? 'API · Memory Mode'
        : 'API Offline';

  return (
    <div className="flex min-h-screen flex-col" style={{ background: 'var(--bg)', color: 'var(--ink)' }}>
      {/* ============================================================
          SINGLE SLEEK TOP HEADER (Veriq exact replica — NO sidebar!)
         ============================================================ */}
      <header
        className="no-print sticky top-0 z-40 px-4 py-3.5 backdrop-blur-xl sm:px-8"
        style={{ background: 'var(--glass-light)', borderBottom: '1px solid var(--line)' }}
      >
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4">
          {/* Left: Chronos Logo */}
          <NavLink to="/dashboard" className="inline-flex shrink-0 items-center">
            <ChronosLogo size="md" />
          </NavLink>

          {/* Right: Veriq-style floating action cluster */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              onClick={toggleTheme}
              aria-label="Toggle light or dark theme"
              className="liquid-btn liquid-btn-ghost flex h-10 w-10 items-center justify-center rounded-full"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <NavLink
              to={isProfileDashboard ? '/cases/new' : '/dashboard'}
              className="liquid-btn liquid-btn-inverse hidden h-10 items-center gap-2 rounded-full px-5 font-mono text-[11px] font-semibold uppercase tracking-widest sm:inline-flex"
            >
              {isProfileDashboard ? 'Investigate' : 'Profile'}
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-pulse" />
            </NavLink>

            <NavLink
              to="/dashboard"
              title={user?.name || 'Profile'}
              aria-label="Open profile dashboard"
              className="liquid-btn flex h-10 w-10 items-center justify-center rounded-full bg-[#4a68ff] font-mono text-xs font-bold text-white shadow-sm"
            >
              {initials}
            </NavLink>

            <button
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label="Open menu"
              className="liquid-btn liquid-btn-ghost inline-flex h-10 items-center gap-2 rounded-full px-4 font-mono text-[11px] font-semibold uppercase tracking-widest"
            >
              Menu
              {menuOpen ? <X className="h-3.5 w-3.5" /> : <Menu className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </header>

      {/* ============================================================
          FLOATING 3-CARD MENU DRAWER (Quick Navigation + Case Switcher)
         ============================================================ */}
      {menuOpen && (
        <div className="no-print fixed inset-0 z-50">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-sm"
            onClick={() => setMenuOpen(false)}
          />
          <div className="fixed right-4 top-20 z-50 flex w-[calc(100vw-2rem)] max-w-[340px] flex-col gap-3 animate-fade-in sm:right-8">
            {/* Card 1: Profile + Step-by-Step Links */}
            <nav
              className="max-h-[55vh] overflow-y-auto rounded-[22px] p-4 shadow-2xl"
              style={{ background: 'var(--surface)', border: '1px solid var(--line)' }}
            >
              <NavLink
                to="/dashboard"
                className="mb-1 flex items-center justify-between rounded-xl px-3 py-2 font-mono text-xs font-semibold tracking-widest transition hover:bg-[var(--surface-2)]"
                style={{
                  color: location.pathname === '/dashboard' ? 'var(--signal)' : 'var(--ink)',
                }}
              >
                <span>PROFILE DASHBOARD</span>
                {location.pathname === '/dashboard' && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--signal)]" />
                )}
              </NavLink>
              <div className="my-2 border-t" style={{ borderColor: 'var(--line)' }} />
              {WORKFLOW_STEPS.map((item) => {
                const active = location.pathname === item.to;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className="flex items-center justify-between rounded-xl px-3 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider transition hover:bg-[var(--surface-2)]"
                    style={{ color: active ? 'var(--signal)' : 'var(--ink-2)' }}
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="opacity-50">{item.step}</span>
                      <span>{item.label}</span>
                    </span>
                    {active && <span className="h-1.5 w-1.5 rounded-full bg-[var(--signal)]" />}
                  </NavLink>
                );
              })}
            </nav>

            {/* Card 2: Case Switcher + Demo Loader */}
            <div
              className="space-y-3 rounded-[22px] p-4 shadow-2xl"
              style={{ background: 'var(--surface)', border: '1px solid var(--line)' }}
            >
              <div className="flex items-center justify-between">
                <p className="eyebrow text-[9px]">Active Case</p>
                <span className="inline-flex items-center gap-1.5 font-mono text-[9px]" style={{ color: 'var(--muted)' }}>
                  <span className={`h-1.5 w-1.5 rounded-full ${healthColor}`} />
                  {healthLabel}
                </span>
              </div>
              <select
                value={activeCaseId || ''}
                onChange={(e) => setActiveCaseId(e.target.value || null)}
                aria-label="Select active investigation"
                className="input-field py-2 text-xs"
              >
                {cases.length === 0 ? (
                  <option value="">No investigations yet</option>
                ) : (
                  cases.map((c) => (
                    <option key={c.case_id} value={c.case_id}>
                      {c.name} ({c.event_count} events)
                    </option>
                  ))
                )}
              </select>
              <button
                onClick={handleLoadDemo}
                disabled={loadingDemo}
                className="liquid-btn liquid-btn-ghost flex w-full items-center justify-center gap-2 rounded-full py-2 font-mono text-[11px] font-semibold"
              >
                {loadingDemo ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                {loadingDemo ? 'Ingesting...' : 'Load Demo Dataset'}
              </button>
              {demoError && <p className="text-[11px] text-rose-500">{demoError}</p>}
            </div>

            {/* Card 3: Inverted Account Sign Out Card */}
            <div
              className="flex items-center justify-between rounded-[22px] p-4 shadow-2xl"
              style={{ background: 'var(--inverse)', color: 'var(--on-inverse)' }}
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-bold">{user?.name || 'Investigator'}</p>
                <p className="truncate font-mono text-[10px] opacity-70">{user?.email || ''}</p>
              </div>
              <button
                onClick={handleSignOut}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-current/25 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider opacity-90 hover:opacity-100"
              >
                <LogOut className="h-3 w-3" />
                Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          FULL-WIDTH MAIN CANVAS (No Sidebar Offset!)
         ============================================================ */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-8 sm:py-8">
        {children}
      </main>

      {/* ============================================================
          SIGNATURE WHITE ROUNDED-TOP FEATURE FOOTER (Veriq-style)
          Shown across ALL authenticated pages with direct access to
          every CHRONOS feature + giant bold wordmark.
         ============================================================ */}
      <footer className="no-print mt-12 w-full">
        <div
          className="w-full rounded-t-[28px] bg-white px-6 pb-8 pt-10 text-[#07080c] shadow-[0_-12px_40px_rgba(0,0,0,0.12)] sm:rounded-t-[36px] sm:px-10 sm:pb-10 sm:pt-12 lg:px-14"
        >
          <div className="mx-auto flex max-w-[1440px] flex-col gap-12 sm:gap-16">
            {/* Top row: Tagline left, horizontal mono feature links right */}
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
              <p className="max-w-xs text-[13px] leading-relaxed text-[#4b5563]">
                Every second tells a story. Deterministic forensic analysis — never proof of intent.
              </p>

              <nav
                aria-label="Chronos features"
                className="flex flex-wrap items-center gap-x-6 gap-y-2.5 font-mono text-[11px] font-medium uppercase tracking-[0.14em]"
              >
                {WORKFLOW_STEPS.map((item) => {
                  const isActive = location.pathname === item.to;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      className={`transition-colors ${
                        isActive
                          ? 'text-[#07080c] underline decoration-[#4a68ff] decoration-2 underline-offset-4'
                          : 'text-[#6b7280] hover:text-[#07080c]'
                      }`}
                    >
                      {item.label}
                    </NavLink>
                  );
                })}
                <NavLink
                  to="/dashboard"
                  className={`transition-colors ${
                    isProfileDashboard
                      ? 'text-[#07080c] underline decoration-[#4a68ff] decoration-2 underline-offset-4'
                      : 'text-[#6b7280] hover:text-[#07080c]'
                  }`}
                >
                  Profile
                </NavLink>
              </nav>
            </div>

            {/* Bottom row: Giant tight-tracked Chronos wordmark */}
            <div className="flex items-end justify-between gap-4">
              <NavLink
                to="/dashboard"
                aria-label="Chronos home"
                className="select-none font-bold leading-[0.84] tracking-[-0.045em] text-[#07080c] transition-opacity hover:opacity-85"
                style={{
                  fontFamily: "'Inter Tight', Inter, sans-serif",
                  fontSize: 'clamp(3.25rem, 10vw, 8.25rem)',
                }}
              >
                Chronos
              </NavLink>
              <span className="hidden pb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[#9ca3af] sm:inline">
                Forensic Timeline Engine
              </span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
