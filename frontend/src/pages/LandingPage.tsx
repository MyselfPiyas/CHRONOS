import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  Clock,
  Compass,
  GitFork,
  Play,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { ChronosLogo } from '../components/ChronosLogo';
import { ChronosCore3D } from '../components/fx/ChronosCore3D';
import { MagneticButton } from '../components/fx/MagneticButton';
import { ScrollReveal } from '../components/fx/ScrollReveal';
import { TiltCard } from '../components/fx/TiltCard';
import { PublicHeader } from '../components/PublicHeader';
import { useAuth } from '../context/AuthContext';

const HERO_NODES = [
  { id: 'login', x: 110, y: 120, label: 'login_events.csv', sub: 'failed_login × 3', color: '#22d3ee', tip: 'Normalized from ISO & slash formats into a strict UTC sequence.' },
  { id: 'email', x: 255, y: 78, label: 'email_events.json', sub: 'attachment_previewed', color: '#a78bfa', tip: 'Correlated across sources by shared IP 10.0.0.8 and session ID.' },
  { id: 'server', x: 250, y: 195, label: 'server_events.json', sub: 'file_download', color: '#34d399', tip: 'Detected 30s after access_granted inside the configured window.' },
  { id: 'alert', x: 410, y: 132, label: 'suspicious_sequence', sub: 'High Severity', color: '#f43f5e', tip: 'Deterministic rule match — flagged for investigator review, not attribution.' },
];

const FIVE_STEPS = [
  { num: '01', title: 'Upload Evidence', desc: 'Drag and drop CSV and JSON logs. SHA-256 hashes are sealed immediately at ingestion.' },
  { num: '02', title: 'Normalize Timestamps', desc: 'Convert ISO, epoch, and ambiguous regional dates into verified UTC without mutating raw records.' },
  { num: '03', title: 'Correlate Events', desc: 'Link cross-source records sharing IPs, accounts, device IDs, or sessions inside bounded windows.' },
  { num: '04', title: 'Detect Anomalies', desc: 'Surface failed-login bursts, access-then-download chains, and clock-drift hypotheses.' },
  { num: '05', title: 'Reconstruct Timeline', desc: 'Replay incidents step by step, branch with What-If Mode, and export PDF forensic reports.' },
];

const SIX_CAPABILITIES = [
  { icon: Clock, title: 'Temporal Intelligence Engine', desc: 'Mixed timezones and ambiguous slash formats normalized transparently to UTC.' },
  { icon: GitFork, title: 'Cross-Source Correlation', desc: 'Explainable links across login, email, and server artifacts with Δ-time telemetry.' },
  { icon: ShieldAlert, title: 'Suspicious Sequence Detection', desc: 'Deterministic rule alerts with severity, rationale, and supporting record pointers.' },
  { icon: ShieldCheck, title: 'Evidence Integrity Verification', desc: 'SHA-256 digests and an append-only audit trail preserve chain of custody.' },
  { icon: Play, title: 'Investigation Replay Mode', desc: 'Step chronologically through an incident with live highlights and animated links.' },
  { icon: Compass, title: 'What-If Investigation Mode', desc: 'Branch from any event, test alternative filters, and save notes to the backend.' },
];

export function LandingPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [hoveredTip, setHoveredTip] = useState<string | null>(null);
  const [composerTab, setComposerTab] = useState<'csv' | 'replay'>('csv');

  const goConsole = (path = '/dashboard') => {
    navigate(user ? path : '/sign-in', { state: { from: path } });
  };

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg)', color: 'var(--ink)' }}>
      <PublicHeader />

      {/* ============================================================
          SECTION 1 — HERO (Veriq-inspired asymmetric intro + dark stage)
         ============================================================ */}
      <section className="mx-auto max-w-[1440px] px-4 pt-28 sm:px-8">
        <div className="grid grid-cols-1 items-end gap-6 pb-8 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <p className="eyebrow mb-4">SCATTERED LOGS. A CLEARER TIMELINE.</p>
            <h1 className="display-title text-[clamp(3.2rem,8vw,6.8rem)] font-bold">
              Every Second Tells a{' '}
              <span
                className="bg-clip-text text-transparent"
                style={{ backgroundImage: 'linear-gradient(120deg, var(--signal), #22d3ee, #8b5cf6)' }}
              >
                Story.
              </span>
            </h1>
          </div>
          <div className="space-y-4 lg:col-span-4 lg:pb-2">
            <p className="max-w-sm text-base leading-relaxed" style={{ color: 'var(--muted)' }}>
              Transform scattered digital evidence into explainable investigation timelines, interactive correlations, and court-ready forensic reports.
            </p>
            <a
              href="#how-it-works"
              className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-widest transition hover:opacity-75"
              style={{ color: 'var(--ink)' }}
            >
              Meet CHRONOS <ArrowDown className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>

        {/* Full-width Dark Obsidian Hero Stage */}
        <div className="chronos-stage min-h-[540px] p-6 sm:p-10 lg:min-h-[600px]">
          {/* Subtle horizon glow */}
          <div
            className="pointer-events-none absolute -bottom-32 left-1/2 h-64 w-[120%] -translate-x-1/2 rounded-[100%] opacity-35 blur-3xl"
            style={{ background: 'radial-gradient(circle, #4a68ff 0%, #22d3ee 35%, transparent 70%)' }}
          />

          <div className="relative z-10 grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            {/* Left: Animated SVG Evidence Graph + Docked Composer Card */}
            <div className="flex flex-col justify-between gap-8 lg:col-span-7">
              <div className="relative overflow-hidden rounded-[22px] border border-white/10 bg-black/35 p-4 backdrop-blur-md">
                <div className="mb-2 flex items-center justify-between px-1">
                  <span className="font-mono text-[10px] uppercase tracking-widest text-cyan-300">
                    Live Reconstruction Preview
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">
                    Hover nodes to inspect
                  </span>
                </div>

                <svg viewBox="0 0 520 260" className="h-[220px] w-full sm:h-[240px]">
                  <defs>
                    <linearGradient id="edgeCyan" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#22d3ee" />
                      <stop offset="100%" stopColor="#a78bfa" />
                    </linearGradient>
                  </defs>
                  {/* Base Curved Edges */}
                  <path id="e1" d="M110,120 C175,120 185,78 255,78" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1.5" />
                  <path id="e2" d="M110,120 C175,120 185,195 250,195" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1.5" />
                  <path id="e3" d="M255,78 C320,78 335,132 410,132" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1.5" />
                  <path id="e4" d="M250,195 C325,195 340,132 410,132" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1.5" />

                  {/* Animated Traveling Signal Packets */}
                  <path d="M110,120 C175,120 185,78 255,78" pathLength="100" fill="none" stroke="#22d3ee" strokeWidth="2.4" className="animate-packet-flow" />
                  <path d="M110,120 C175,120 185,195 250,195" pathLength="100" fill="none" stroke="#34d399" strokeWidth="2.4" className="animate-packet-flow" style={{ animationDelay: '0.8s' }} />
                  <path d="M255,78 C320,78 335,132 410,132" pathLength="100" fill="none" stroke="#a78bfa" strokeWidth="2.4" className="animate-packet-flow" style={{ animationDelay: '1.3s' }} />
                  <path d="M250,195 C325,195 340,132 410,132" pathLength="100" fill="none" stroke="#f43f5e" strokeWidth="2.4" className="animate-packet-flow" style={{ animationDelay: '1.9s' }} />

                  {/* Floating Nodes */}
                  {HERO_NODES.map((n, i) => (
                    <g
                      key={n.id}
                      onMouseEnter={() => setHoveredTip(n.tip)}
                      onMouseLeave={() => setHoveredTip(null)}
                      className="cursor-pointer animate-g-float"
                      style={{ animationDelay: `${i * 0.6}s` }}
                    >
                      <circle cx={n.x} cy={n.y} r="18" fill={n.color} opacity="0.16" />
                      <circle cx={n.x} cy={n.y} r="7" fill={n.color} stroke="#ffffff" strokeWidth="1.8" />
                      <text x={n.x} y={n.y + 26} textAnchor="middle" fill="#eef0f7" fontSize="10" fontFamily="JetBrains Mono">
                        {n.label}
                      </text>
                      <text x={n.x} y={n.y + 39} textAnchor="middle" fill="#94a3b8" fontSize="9" fontFamily="JetBrains Mono">
                        {n.sub}
                      </text>
                    </g>
                  ))}
                </svg>

                {hoveredTip && (
                  <div className="chronos-glass absolute bottom-3 right-3 max-w-xs rounded-xl px-3.5 py-2 text-[11px] text-slate-100 animate-fade-in">
                    {hoveredTip}
                  </div>
                )}
              </div>

              {/* Docked Action Composer Card */}
              <div className="chronos-glass max-w-xl rounded-[22px] p-5">
                <div className="mb-4 inline-flex rounded-full bg-white/10 p-1">
                  <button
                    onClick={() => setComposerTab('csv')}
                    className={`rounded-full px-3.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider transition ${
                      composerTab === 'csv' ? 'bg-white text-[#07080c]' : 'text-slate-300'
                    }`}
                  >
                    Upload Evidence
                  </button>
                  <button
                    onClick={() => setComposerTab('replay')}
                    className={`rounded-full px-3.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider transition ${
                      composerTab === 'replay' ? 'bg-white text-[#07080c]' : 'text-slate-300'
                    }`}
                  >
                    Replay Demo
                  </button>
                </div>

                <p className="text-sm text-slate-200">
                  {composerTab === 'csv'
                    ? 'Ingest CSV or JSON logs, seal SHA-256 hashes, and reconstruct verified UTC timelines.'
                    : 'Launch the interactive forensic replay player on real synthetic datasets through FastAPI.'}
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <MagneticButton
                    onClick={() => goConsole(composerTab === 'csv' ? '/dashboard' : '/replay')}
                    className="liquid-btn inline-flex items-center gap-2 rounded-full bg-[#4a68ff] px-6 py-2.5 font-mono text-xs font-semibold uppercase tracking-widest text-white"
                  >
                    Start Investigation
                    <ArrowRight className="h-3.5 w-3.5" />
                  </MagneticButton>
                  <a
                    href="#capabilities"
                    className="liquid-btn liquid-btn-stage inline-flex items-center gap-2 rounded-full px-5 py-2.5 font-mono text-xs font-semibold uppercase tracking-widest"
                  >
                    Explore CHRONOS
                  </a>
                </div>
              </div>
            </div>

            {/* Right: 3D Particle Investigation Core */}
            <div className="relative flex h-[340px] items-center justify-center sm:h-[460px] lg:col-span-5">
              <ChronosCore3D variant="core" />
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          SECTION 2 — THE PROBLEM
         ============================================================ */}
      <section className="mx-auto max-w-[1440px] px-4 py-24 sm:px-8">
        <ScrollReveal className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="eyebrow">The Problem</p>
            <h2 className="display-title mt-3 text-4xl font-bold sm:text-5xl">
              Less guesswork. More perspective.
            </h2>
          </div>
          <div className="space-y-4 lg:col-span-7">
            <p className="display-title text-2xl font-semibold sm:text-3xl" style={{ color: 'var(--ink-2)' }}>
              A log file proves an event happened. Not how it connects across systems.
            </p>
            <p className="max-w-2xl text-base leading-relaxed" style={{ color: 'var(--muted)' }}>
              Authentication logs run in UTC. Endpoints record local slash dates. Email gateways drift by minutes. When evidence is scattered across incompatible formats, investigators lose critical context. CHRONOS unifies every record transparently while keeping raw evidence untouched.
            </p>
          </div>
        </ScrollReveal>
      </section>

      {/* ============================================================
          SECTION 3 — HOW CHRONOS WORKS (5-Step Cadence)
         ============================================================ */}
      <section id="how-it-works" className="mx-auto max-w-[1440px] px-4 pb-24 sm:px-8">
        <ScrollReveal className="mb-10">
          <p className="eyebrow">Workflow</p>
          <h2 className="display-title mt-2 text-4xl font-bold sm:text-5xl">
            Five steps. One timeline.
          </h2>
        </ScrollReveal>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {FIVE_STEPS.map((step, i) => (
            <ScrollReveal key={step.num} delayMs={i * 70}>
              <TiltCard
                className="h-full rounded-[22px] p-6 shadow-sm"
                maxTilt={5}
              >
                <div
                  className="flex h-full flex-col justify-between rounded-[22px] p-6 transition hover:-translate-y-1"
                  style={{ background: 'var(--surface)', border: '1px solid var(--line)' }}
                >
                  <div>
                    <span className="font-mono text-xs font-semibold" style={{ color: 'var(--signal)' }}>
                      {step.num}
                    </span>
                    <h3 className="mt-4 text-lg font-bold tracking-tight" style={{ color: 'var(--ink)' }}>
                      {step.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
                      {step.desc}
                    </p>
                  </div>
                </div>
              </TiltCard>
            </ScrollReveal>
          ))}
        </div>
      </section>

      {/* ============================================================
          SECTION 4 — CORE CAPABILITIES (Dark Stage + 3D Helix)
         ============================================================ */}
      <section id="capabilities" className="mx-auto max-w-[1440px] px-4 pb-24 sm:px-8">
        <div className="chronos-stage p-8 sm:p-12 lg:p-16">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              <div>
                <p className="eyebrow text-cyan-300">Core Capabilities</p>
                <h2 className="display-title mt-2 text-4xl font-bold text-white sm:text-5xl">
                  Six lenses on one incident.
                </h2>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {SIX_CAPABILITIES.map(({ icon: Icon, title, desc }) => (
                  <div
                    key={title}
                    className="chronos-glass rounded-[18px] p-5 transition hover:-translate-y-1 hover:border-cyan-400/50"
                  >
                    <Icon className="h-5 w-5 text-cyan-300" />
                    <h3 className="mt-3 text-base font-semibold text-white">{title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{desc}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex h-[320px] items-center justify-center sm:h-[440px] lg:col-span-5">
              <ChronosCore3D variant="helix" />
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          SECTION 5 & 6 — REPLAY & EVIDENCE INTEGRITY (3D Cubes)
         ============================================================ */}
      <section className="mx-auto max-w-[1440px] px-4 pb-24 sm:px-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <ScrollReveal>
            <div
              className="flex h-full flex-col justify-between rounded-[28px] p-8 sm:p-10"
              style={{ background: 'var(--surface)', border: '1px solid var(--line)' }}
            >
              <div>
                <p className="eyebrow" style={{ color: 'var(--signal)' }}>Investigation Replay</p>
                <h3 className="display-title mt-3 text-3xl font-bold sm:text-4xl">
                  Watch the incident unfold second by second.
                </h3>
                <p className="mt-3 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
                  Step forward or back across normalized UTC events with variable playback speeds (`0.5x`–`5x`), animated relationship highlights, and pulsing anomaly warnings.
                </p>
              </div>
              <div className="mt-8 flex items-center gap-3">
                <button onClick={() => goConsole('/replay')} className="btn-primary text-xs">
                  <Play className="h-3.5 w-3.5" />
                  Launch Replay Mode
                </button>
              </div>
            </div>
          </ScrollReveal>

          <ScrollReveal delayMs={100}>
            <div className="chronos-stage flex h-full flex-col justify-between p-8 sm:p-10">
              <div className="relative z-10">
                <p className="eyebrow text-emerald-300">Evidence Integrity</p>
                <h3 className="display-title mt-3 text-3xl font-bold text-white sm:text-4xl">
                  SHA-256 fingerprints. Raw evidence preserved.
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-300">
                  Every uploaded artifact is hashed at ingestion with an immutable audit history of ingestion, reconstruction, verification, and investigator notes.
                </p>
              </div>
              <div className="mt-6 h-[180px]">
                <ChronosCore3D variant="cubes" />
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* ============================================================
          SECTION 7 — FINAL CTA (Giant Display + Circular Button + 3D Key)
         ============================================================ */}
      <section className="mx-auto max-w-[1440px] px-4 pb-10 sm:px-8">
        <div className="chronos-stage relative p-8 sm:p-14 lg:p-20">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="relative z-10 space-y-6 lg:col-span-8">
              <p className="eyebrow text-cyan-300">Ready when the incident hits</p>
              <h2 className="display-title text-[clamp(2.8rem,6.5vw,5.5rem)] font-bold text-white">
                Turn Scattered Evidence Into a Clearer Picture.
              </h2>
              <div className="pt-2">
                <MagneticButton
                  onClick={() => goConsole('/dashboard')}
                  className="liquid-btn inline-flex h-36 w-36 flex-col items-center justify-center gap-2 rounded-full bg-white font-mono text-xs font-bold uppercase tracking-widest text-[#07080c] shadow-2xl hover:scale-105"
                >
                  <span>Start</span>
                  <ArrowRight className="h-5 w-5" />
                </MagneticButton>
              </div>
            </div>

            <div className="flex h-[280px] items-center justify-center sm:h-[360px] lg:col-span-4">
              <ChronosCore3D variant="key" />
            </div>
          </div>
        </div>
      </section>

      {/* Rounded Dark Stage Footer */}
      <footer className="mx-auto max-w-[1440px] px-4 pb-8 sm:px-8">
        <div className="chronos-stage flex flex-col justify-between gap-6 px-8 py-8 sm:flex-row sm:items-center">
          <div className="space-y-1.5">
            <ChronosLogo size="sm" onDark />
            <p className="text-xs text-slate-400">
              Deterministic digital forensic intelligence. Anomaly alerts highlight patterns for review — never proof of intent.
            </p>
          </div>
          <div className="flex flex-wrap gap-5 font-mono text-[11px] uppercase tracking-wider text-slate-300">
            <Link to="/dashboard" className="hover:text-cyan-300">Investigate</Link>
            <Link to="/upload" className="hover:text-cyan-300">Upload</Link>
            <Link to="/timeline" className="hover:text-cyan-300">Timeline</Link>
            <Link to="/replay" className="hover:text-cyan-300">Replay</Link>
            <Link to="/what-if" className="hover:text-cyan-300">What-If</Link>
            <Link to="/sign-in" className="hover:text-cyan-300">Sign In</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
