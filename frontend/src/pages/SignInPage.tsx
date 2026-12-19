import React, { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { ChronosLogo } from '../components/ChronosLogo';
import { ChronosCore3D } from '../components/fx/ChronosCore3D';
import { PublicHeader } from '../components/PublicHeader';
import { useAuth } from '../context/AuthContext';

function computePasswordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: '', color: 'transparent' };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;

  if (score <= 1) return { score: 25, label: 'Weak', color: '#f43f5e' };
  if (score <= 2) return { score: 50, label: 'Fair', color: '#f59e0b' };
  if (score <= 3) return { score: 75, label: 'Good', color: '#22d3ee' };
  return { score: 100, label: 'Strong', color: '#10b981' };
}

export function SignInPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { login, register } = useAuth();

  const initialMode = (location.state as { mode?: string } | null)?.mode === 'register' ? 'register' : 'login';
  const redirectTo = (location.state as { from?: string } | null)?.from || '/dashboard';

  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(true);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showForgotInfo, setShowForgotInfo] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const strength = useMemo(() => computePasswordStrength(password), [password]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }

    if (mode === 'register') {
      if (name.trim().length < 2) {
        setError('Please enter your full name.');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      if (!acceptedTerms) {
        setError('Please accept the Terms of Service and Privacy Policy to continue.');
        return;
      }
    } else if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'register') {
        await register(name.trim(), email.trim(), password, remember);
      } else {
        await login(email.trim(), password, remember);
      }
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen px-4 pb-12 pt-24 sm:px-8" style={{ background: 'var(--bg)' }}>
      <PublicHeader />

      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Dark 3D Stage (Veriq-inspired .auth-visual) */}
        <div className="chronos-stage flex min-h-[260px] flex-col justify-between p-8 lg:col-span-7 lg:min-h-[640px] lg:p-10">
          <div className="relative z-10 flex items-center justify-between">
            <ChronosLogo size="md" onDark />
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-slate-300 transition hover:text-cyan-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Home
            </Link>
          </div>

          <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-95">
            <div className="h-[340px] w-[340px] sm:h-[440px] sm:w-[440px]">
              <ChronosCore3D variant="lock" />
            </div>
          </div>

          <div className="relative z-10 max-w-md space-y-3">
            <p className="eyebrow text-cyan-300">Encrypted Workspace</p>
            <h1 className="display-title text-4xl font-bold text-white sm:text-5xl">
              Your cases, everywhere.
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              Sign in to access your private forensic timelines, correlation graphs, replay sessions, and integrity reports. Passwords are salted and hashed with <code className="font-mono text-cyan-300">scrypt</code> on the backend.
            </p>
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 font-mono text-[10px] uppercase tracking-wider text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Server-side session tokens · Zero plaintext storage
            </div>
          </div>
        </div>

        {/* Right: Segmented Auth Card */}
        <div
          className="flex flex-col justify-center rounded-[28px] p-6 shadow-xl sm:p-10 lg:col-span-5"
          style={{ background: 'var(--surface)', border: '1px solid var(--line)' }}
        >
          {/* Segmented Pill Tabs */}
          <div
            className="mb-6 grid grid-cols-2 rounded-full p-1"
            style={{ background: 'var(--surface-2)', border: '1px solid var(--line)' }}
          >
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className="rounded-full py-2 font-mono text-xs font-semibold transition"
              style={
                mode === 'login'
                  ? { background: 'var(--inverse)', color: 'var(--on-inverse)' }
                  : { color: 'var(--muted)' }
              }
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className="rounded-full py-2 font-mono text-xs font-semibold transition"
              style={
                mode === 'register'
                  ? { background: 'var(--inverse)', color: 'var(--on-inverse)' }
                  : { color: 'var(--muted)' }
              }
            >
              Create account
            </button>
          </div>

          <h2 className="display-title text-2xl font-bold sm:text-3xl" style={{ color: 'var(--ink)' }}>
            {mode === 'login' ? 'Welcome back.' : 'Create your account.'}
          </h2>
          <p className="mt-1.5 text-sm" style={{ color: 'var(--muted)' }}>
            {mode === 'login'
              ? 'Authenticate to enter the CHRONOS investigation console.'
              : 'Register an investigator account to start reconstructing timelines.'}
          </p>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-400">
              {error}
            </div>
          )}

          {showForgotInfo && (
            <div className="mt-4 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-4 py-3 text-xs text-cyan-300">
              Password reset emails are not configured in this local deployment. In memory mode, you may create a new account directly via <strong>Create account</strong>.
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="label-caps mb-1.5 block">
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Mercer"
                  className="input-field"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="label-caps mb-1.5 block">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="investigator@agency.org"
                className="input-field"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="auth-password" className="label-caps">
                  Password
                </label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => setShowForgotInfo((p) => !p)}
                    className="text-xs font-medium transition hover:underline"
                    style={{ color: 'var(--signal)' }}
                  >
                    Forgot?
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPw ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="input-field pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((p) => !p)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--muted)' }}
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>

              {mode === 'register' && password.length > 0 && (
                <div className="mt-2 space-y-1">
                  <div className="h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--surface-2)' }}>
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${strength.score}%`, backgroundColor: strength.color }}
                    />
                  </div>
                  <p className="font-mono text-[10px]" style={{ color: strength.color }}>
                    Strength: {strength.label}
                  </p>
                </div>
              )}
            </div>

            {mode === 'register' && (
              <div>
                <label htmlFor="auth-confirm" className="label-caps mb-1.5 block">
                  Confirm Password
                </label>
                <input
                  id="auth-confirm"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="input-field"
                />
              </div>
            )}

            <div className="flex flex-col gap-2.5 pt-1 text-xs" style={{ color: 'var(--muted)' }}>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#4a68ff]"
                />
                <span>Remember me on this device</span>
              </label>

              {mode === 'register' && (
                <label className="inline-flex cursor-pointer items-start gap-2">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-[#4a68ff]"
                  />
                  <span>
                    I agree to the CHRONOS Terms of Service and Privacy Policy for forensic evidence handling.
                  </span>
                </label>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="liquid-btn liquid-btn-inverse mt-2 flex w-full items-center justify-center gap-2 rounded-full py-3 font-mono text-xs font-semibold uppercase tracking-widest disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  {mode === 'login' ? 'Sign in to console' : 'Create account'}
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-xs" style={{ color: 'var(--muted)' }}>
            {mode === 'login' ? "Don't have an account? " : 'Already have an account? '}
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login');
                setError(null);
              }}
              className="font-semibold hover:underline"
              style={{ color: 'var(--signal)' }}
            >
              {mode === 'login' ? 'Create one' : 'Sign in'}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
