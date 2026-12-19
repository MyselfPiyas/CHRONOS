import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../api/client';
import { ChronosLogo } from '../components/ChronosLogo';
import { ChronosCore3D } from '../components/fx/ChronosCore3D';
import { PublicHeader } from '../components/PublicHeader';
import { useAuth } from '../context/AuthContext';

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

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
  const { login, register, acceptToken } = useAuth();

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
  const [oauthProviders, setOauthProviders] = useState<{ google: boolean; github: boolean }>({
    google: false,
    github: false,
  });
  const [oauthLoading, setOauthLoading] = useState<'google' | 'github' | null>(null);
  const [oauthNotice, setOauthNotice] = useState<string | null>(null);

  const strength = useMemo(() => computePasswordStrength(password), [password]);

  useEffect(() => {
    api
      .getOAuthProviders()
      .then((res) => setOauthProviders(res))
      .catch(() => setOauthProviders({ google: false, github: false }));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const oauthToken = params.get('oauth_token');
    const oauthError = params.get('oauth_error');
    const target = params.get('redirect') || '/dashboard';

    if (oauthError) {
      setError(oauthError);
      return;
    }

    if (oauthToken) {
      setSubmitting(true);
      acceptToken(oauthToken, true)
        .then(() => navigate(target, { replace: true }))
        .catch(() => {
          setError('OAuth sign-in session could not be verified. Please try again.');
        })
        .finally(() => setSubmitting(false));
    }
  }, [location.search, acceptToken, navigate]);

  const handleOAuth = (provider: 'google' | 'github') => {
    setError(null);
    setOauthNotice(null);
    if (!oauthProviders[provider]) {
      const envKeys =
        provider === 'google'
          ? 'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET'
          : 'GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET';
      setOauthNotice(
        `${provider === 'google' ? 'Google' : 'GitHub'} sign-in is ready to connect — add ${envKeys} in backend/.env and restart uvicorn.`
      );
      return;
    }
    setOauthLoading(provider);
    window.location.href = api.getOAuthStartUrl(provider, redirectTo);
  };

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

          {oauthNotice && (
            <div className="mt-4 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
              {oauthNotice}
            </div>
          )}

          {showForgotInfo && (
            <div className="mt-4 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-4 py-3 text-xs text-cyan-300">
              Password reset emails are not configured in this local deployment. In memory mode, you may create a new account directly via <strong>Create account</strong>.
            </div>
          )}

          {/* Google OAuth */}
          <div className="mt-6">
            <button
              type="button"
              disabled={submitting || oauthLoading !== null}
              onClick={() => handleOAuth('google')}
              className="flex w-full items-center justify-center gap-2.5 rounded-full px-4 py-2.5 text-sm font-medium transition hover:border-[var(--signal)] disabled:opacity-60"
              style={{
                background: 'var(--bg)',
                color: 'var(--ink)',
                border: '1px solid var(--line-strong)',
              }}
            >
              {oauthLoading === 'google' ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleIcon />}
              Continue with Google
            </button>
          </div>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1" style={{ background: 'var(--line)' }} />
            <span className="font-mono text-[10px] uppercase tracking-widest" style={{ color: 'var(--muted)' }}>
              OR WITH EMAIL
            </span>
            <div className="h-px flex-1" style={{ background: 'var(--line)' }} />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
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
