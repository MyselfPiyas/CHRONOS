import React from 'react';

interface ChronosLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  subtitle?: string;
  onDark?: boolean;
  className?: string;
}

const SIZES = {
  sm: { icon: 24, text: 'text-[15px]', sub: 'text-[8.5px]', gap: 'gap-2' },
  md: { icon: 30, text: 'text-[18px]', sub: 'text-[9px]', gap: 'gap-2.5' },
  lg: { icon: 38, text: 'text-[22px]', sub: 'text-[10px]', gap: 'gap-3' },
};

export function ChronosLogo({
  size = 'md',
  showWordmark = true,
  subtitle,
  onDark = false,
  className = '',
}: ChronosLogoProps) {
  const s = SIZES[size];
  const uid = React.useId().replace(/:/g, '');

  return (
    <span className={`inline-flex items-center ${s.gap} select-none ${className}`}>
      {/* Bespoke geometric Chronos emblem: precision hexagonal shield + hourglass timeline mark */}
      <svg
        width={s.icon}
        height={s.icon}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`ch-stroke-${uid}`} x1="4" y1="3" x2="32" y2="33" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#22d3ee" />
            <stop offset="52%" stopColor="#4a68ff" />
            <stop offset="100%" stopColor="#8b5cf6" />
          </linearGradient>
          <linearGradient id={`ch-fill-${uid}`} x1="18" y1="3" x2="18" y2="33" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#4a68ff" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#07080c" stopOpacity="0.06" />
          </linearGradient>
          <filter id={`ch-glow-${uid}`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="1.4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Outer crisp faceted shield */}
        <path
          d="M18 2.8L30.5 7.4V17.4C30.5 24.4 25.1 29.8 18 33.2C10.9 29.8 5.5 24.4 5.5 17.4V7.4L18 2.8Z"
          fill={`url(#ch-fill-${uid})`}
          stroke={`url(#ch-stroke-${uid})`}
          strokeWidth="1.9"
          strokeLinejoin="round"
          filter={`url(#ch-glow-${uid})`}
        />

        {/* Inner minimal precision hourglass / timeline nexus */}
        <path
          d="M12.5 11.4H23.5L18 18L23.5 24.6H12.5L18 18L12.5 11.4Z"
          stroke={onDark ? '#eef0f7' : 'currentColor'}
          strokeWidth="1.65"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Precision time nexus dot */}
        <circle cx="18" cy="18" r="1.8" fill="#22d3ee" />

        {/* Subtle cardinal tick marks */}
        <line x1="18" y1="6.4" x2="18" y2="8.2" stroke="#22d3ee" strokeWidth="1.2" strokeLinecap="round" opacity="0.9" />
        <line x1="18" y1="27.8" x2="18" y2="29.6" stroke="#8b5cf6" strokeWidth="1.2" strokeLinecap="round" opacity="0.9" />
      </svg>

      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span
            className={`${s.text} font-bold tracking-[-0.03em]`}
            style={{
              fontFamily: '"Inter Tight", system-ui, sans-serif',
              color: onDark ? '#eef0f7' : 'var(--ink)',
            }}
          >
            Chronos
          </span>
          {subtitle && (
            <span
              className={`mt-1 font-mono ${s.sub} font-medium uppercase tracking-[0.18em]`}
              style={{ color: onDark ? '#67e8f9' : 'var(--signal)' }}
            >
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
