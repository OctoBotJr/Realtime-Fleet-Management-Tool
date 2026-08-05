import type { Config } from 'tailwindcss';

/** rgb channel token → color with alpha support */
const c = (v: string) => `rgb(var(${v}) / <alpha-value>)`;

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: c('--canvas'),
        surface: {
          DEFAULT: c('--surface'),
          2: c('--surface-2'),
        },
        line: c('--border'),
        'line-strong': c('--border-strong'),
        ink: c('--ink'),
        muted: c('--muted'),
        faint: c('--faint'),
        accent: {
          DEFAULT: c('--accent'),
          soft: c('--accent-soft'),
          ink: c('--accent-ink'),
        },
        ok: c('--ok'),
        warn: c('--warn'),
        critical: c('--critical'),
      },
      borderColor: {
        DEFAULT: c('--border'),
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Text"',
          '"SF Pro Display"',
          'Inter',
          'system-ui',
          'sans-serif',
        ],
        mono: ['"SF Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      fontSize: {
        display: ['3.25rem', { lineHeight: '1.04', letterSpacing: '-0.032em', fontWeight: '600' }],
        title: ['2rem', { lineHeight: '1.1', letterSpacing: '-0.022em', fontWeight: '600' }],
        h2: ['1.4rem', { lineHeight: '1.18', letterSpacing: '-0.017em', fontWeight: '600' }],
        h3: ['1.075rem', { lineHeight: '1.3', letterSpacing: '-0.01em', fontWeight: '600' }],
        metric: ['2.15rem', { lineHeight: '1.05', letterSpacing: '-0.028em', fontWeight: '600' }],
        eyebrow: ['0.6875rem', { lineHeight: '1', letterSpacing: '0.09em', fontWeight: '600' }],
      },
      borderRadius: {
        xl: '0.75rem',
        '2xl': '1.125rem',
        '3xl': '1.5rem',
      },
      boxShadow: {
        soft: '0 1px 2px rgb(var(--shadow) / 0.5), 0 6px 20px -12px rgb(var(--shadow) / 0.65)',
        card: '0 1px 3px rgb(var(--shadow) / 0.45), 0 14px 36px -20px rgb(var(--shadow) / 0.6)',
        pop: '0 12px 48px -12px rgb(var(--shadow) / 0.62)',
        focus: '0 0 0 4px rgb(var(--accent) / 0.16)',
      },
      transitionTimingFunction: {
        'out-soft': 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
      keyframes: {
        'pulse-ring': {
          '0%': { transform: 'scale(0.85)', opacity: '0.55' },
          '70%': { transform: 'scale(2.1)', opacity: '0' },
          '100%': { transform: 'scale(2.1)', opacity: '0' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'pulse-ring': 'pulse-ring 2s cubic-bezier(0.22, 1, 0.36, 1) infinite',
        'fade-up': 'fade-up 0.35s cubic-bezier(0.22, 1, 0.36, 1) both',
        shimmer: 'shimmer 1.4s infinite',
      },
    },
  },
  plugins: [],
} satisfies Config;
