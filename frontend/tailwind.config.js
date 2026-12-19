/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        navy: {
          950: '#050810',
          900: '#070b14',
          850: '#0b1120',
          800: '#0f172a',
        },
        charcoal: {
          900: '#101624',
          850: '#131b2e',
          800: '#172136',
          750: '#1d2942',
        },
        chronos: {
          cyan: '#22d3ee',
          cyanDim: '#0891b2',
          purple: '#a78bfa',
          purpleDim: '#7c3aed',
        },
      },
      boxShadow: {
        panel: '0 8px 30px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.03)',
        glowCyan: '0 0 24px rgba(34, 211, 238, 0.14)',
        glowPurple: '0 0 24px rgba(139, 92, 246, 0.16)',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'fade-in': 'fadeIn 0.25s ease-out',
      },
    },
  },
  plugins: [],
};
