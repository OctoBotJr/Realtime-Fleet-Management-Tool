import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { useTheme } from '@/theme/ThemeProvider';

/** Resolve token CSS variables to concrete rgb() strings Recharts can use.
 *  Recomputed whenever the theme flips. */
export function useChartColors() {
  const { theme } = useTheme();
  return useMemo(() => {
    const css = getComputedStyle(document.documentElement);
    const v = (name: string) => `rgb(${css.getPropertyValue(name).trim()})`;
    const va = (name: string, a: number) => `rgb(${css.getPropertyValue(name).trim()} / ${a})`;
    return {
      accent: v('--accent'),
      accentSoft: va('--accent', 0.16),
      ok: v('--ok'),
      warn: v('--warn'),
      critical: v('--critical'),
      ink: v('--ink'),
      muted: v('--muted'),
      faint: v('--faint'),
      grid: va('--border', 0.9),
      surface: v('--surface'),
      border: v('--border-strong'),
    };
    // theme in deps: re-read on switch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme]);
}

interface TooltipProps {
  active?: boolean;
  label?: string | number;
  payload?: { name: string; value: number; color: string; dataKey?: string | number }[];
  suffix?: string;
  formatter?: (v: number, name: string) => string;
}

export function ChartTooltip({ active, label, payload, suffix = '', formatter }: TooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="glass rounded-xl border border-line-strong px-3 py-2 shadow-pop">
      {label !== undefined && (
        <div className="mb-1 text-eyebrow uppercase text-faint">{label}</div>
      )}
      <div className="flex flex-col gap-1">
        {payload.map((p, i) => (
          <div key={i} className="flex items-center gap-2 text-[13px]">
            <span className="size-2 rounded-full" style={{ background: p.color }} />
            <span className="text-muted">{p.name}</span>
            <span className="tnum ml-auto font-medium text-ink">
              {formatter ? formatter(p.value, p.name) : `${p.value}${suffix}`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ChartFrame({ height = 240, children }: { height?: number; children: ReactNode }) {
  return <div style={{ height }}>{children}</div>;
}
