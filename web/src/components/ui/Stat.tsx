import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function Stat({
  label,
  value,
  delta,
  icon,
  hint,
  className,
}: {
  label: string;
  value: ReactNode;
  delta?: { value: string; positive?: boolean };
  icon?: ReactNode;
  hint?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col', className)}>
      <div className="flex items-center justify-between">
        <span className="text-eyebrow uppercase text-faint">{label}</span>
        {icon && <span className="text-faint">{icon}</span>}
      </div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="tnum text-metric text-ink">{value}</span>
        {delta && (
          <span
            className={cn(
              'tnum text-[13px] font-medium',
              delta.positive ? 'text-ok' : 'text-critical',
            )}
          >
            {delta.positive ? '↑' : '↓'} {delta.value}
          </span>
        )}
      </div>
      {hint && <span className="mt-1 text-xs text-faint">{hint}</span>}
    </div>
  );
}
