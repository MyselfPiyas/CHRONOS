import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Menu,
  Moon,
  Sun,
  User,
  X,
} from 'lucide-react';
import { ChronosLogo } from './ChronosLogo';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const MENU_LINKS = [
  { to: '/', label: 'HOME' },
  { to: '/dashboard', label: 'INVESTIGATE' },
  { to: '/timeline', label: 'TIMELINE' },
  { to: '/replay', label: 'REPLAY' },
  { to: '/what-if', label: 'WHAT-IF' },
  { to: '/integrity', label: 'VERIFY' },
];

export function PublicHeader() {
  const { theme, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [quickCase, setQuickCase] = useState('');
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 48);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setMenuOpen(false);
    if (user) {
      navigate(quickCase.trim() ? `/timeline?q=${encodeURIComponent(quickCase.trim())}` : '/dashboard');
    } else {
      navigate('/sign-in');
    }
  };

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-50 flex items-center justify-between px-4 py-3.5 transition-all duration-300 sm:px-8 ${
          scrolled ? 'border-b border-[var(--line)] bg-[var(--bg)]/80 backdrop-blur-xl' : ''
        }`}
      >
        {/* Left brand */}
        <Link
          to="/"
          className="inline-flex shrink-0 items-center rounded-full px-2 py-1 transition-all duration-300"
        >
          <ChronosLogo size="md" />
        </Link>

        {/* Right floating cluster */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            onClick={toggleTheme}
            aria-label="Toggle light or dark theme"
            className="liquid-btn liquid-btn-ghost flex h-10 w-10 items-center justify-center rounded-full shadow-sm"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <Link
            to={user ? '/dashboard' : '/sign-in'}
            className="liquid-btn liquid-btn-inverse hidden h-10 items-center gap-2 rounded-full px-5 font-mono text-[11px] font-semibold tracking-widest transition-all duration-300 sm:inline-flex"
          >
            INVESTIGATE
            <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-pulse" />
          </Link>

          <Link
            to={user ? '/dashboard' : '/sign-in'}
            aria-label={user ? 'Open dashboard' : 'Sign in'}
            className="liquid-btn liquid-btn-ghost flex h-10 w-10 items-center justify-center rounded-full shadow-sm"
          >
            <User className="h-4 w-4" />
          </Link>

          <button
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Open navigation menu"
            className="liquid-btn liquid-btn-ghost inline-flex h-10 items-center gap-2 rounded-full px-4 font-mono text-[11px] font-semibold tracking-widest shadow-sm"
          >
            MENU
            {menuOpen ? <X className="h-3.5 w-3.5" /> : <Menu className="h-3.5 w-3.5" />}
          </button>
        </div>
      </header>

      {/* Veriq-style 3-card floating drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-40">
          <div
            className="fixed inset-0 bg-black/35 backdrop-blur-sm"
            onClick={() => setMenuOpen(false)}
          />
          <div className="fixed right-4 top-20 z-50 flex w-[calc(100vw-2rem)] max-w-[340px] flex-col gap-3 animate-fade-in sm:right-8">
            {/* Card 1: Vertical Nav Links */}
            <nav
              className="rounded-[22px] p-5 shadow-2xl"
              style={{ background: 'var(--surface)', border: '1px solid var(--line)' }}
            >
              <div className="flex flex-col gap-1">
                {MENU_LINKS.map((item) => {
                  const active = location.pathname === item.to;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      className="flex items-center justify-between rounded-xl px-3 py-2.5 font-mono text-xs font-semibold tracking-widest transition hover:bg-[var(--surface-2)]"
                      style={{ color: active ? 'var(--signal)' : 'var(--ink)' }}
                    >
                      <span>{item.label}</span>
                      {active && <span className="h-1.5 w-1.5 rounded-full bg-[var(--signal)]" />}
                    </Link>
                  );
                })}
              </div>
            </nav>

            {/* Card 2: Quick Jump */}
            <form
              onSubmit={handleQuickSubmit}
              className="rounded-[22px] p-5 shadow-2xl"
              style={{ background: 'var(--surface)', border: '1px solid var(--line)' }}
            >
              <p className="text-xs font-medium" style={{ color: 'var(--ink-2)' }}>
                Jump to an IP, account, or investigation
              </p>
              <div className="mt-3 flex gap-2">
                <input
                  value={quickCase}
                  onChange={(e) => setQuickCase(e.target.value)}
                  placeholder="e.g. 10.0.0.8 or alice"
                  className="input-field py-2 text-xs"
                />
                <button type="submit" className="btn-primary px-3 py-2 text-xs">
                  Go
                </button>
              </div>
            </form>

            {/* Card 3: Inverted Sign In / Account Card */}
            {user ? (
              <div
                className="flex items-center justify-between rounded-[22px] p-5 shadow-2xl"
                style={{ background: 'var(--inverse)', color: 'var(--on-inverse)' }}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{user.name}</p>
                  <p className="truncate font-mono text-[10px] opacity-70">{user.email}</p>
                </div>
                <button
                  onClick={async () => {
                    await logout();
                    setMenuOpen(false);
                    navigate('/');
                  }}
                  className="rounded-full border border-current/25 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider opacity-90 hover:opacity-100"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <Link
                to="/sign-in"
                className="flex items-center justify-between rounded-[22px] p-5 font-mono text-xs font-bold tracking-widest shadow-2xl transition hover:opacity-95"
                style={{ background: 'var(--inverse)', color: 'var(--on-inverse)' }}
              >
                <span>SIGN IN</span>
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            )}
          </div>
        </div>
      )}
    </>
  );
}
