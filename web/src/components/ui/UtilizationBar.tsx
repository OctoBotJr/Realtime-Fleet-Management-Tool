import { motion } from 'framer-motion';
import { cn } from '@/lib/cn';
import type { UtilBand } from '@/lib/types';

export function bandFromUtil(util: number): UtilBand {
  if (util >= 78) return 'high';
  if (util >= 55) return 'normal';
  return 'low';
}

const BAND_COLOR: Record<UtilBand, string> = {
  high: 'bg-ok',
  normal: 'bg-accent',
  low: 'bg-warn',
};

export function UtilizationBar({
  value,
  band,
  showValue = true,
  size = 'md',
  className,
}: {
  value: number;
  band?: UtilBand;
  showValue?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const b = band ?? bandFromUtil(value);
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <div
        className={cn(
          'relative flex-1 overflow-hidden rounded-full bg-surface-2',
          size === 'sm' ? 'h-1.5' : 'h-2',
        )}
      >
        <motion.div
          className={cn('absolute inset-y-0 left-0 rounded-full', BAND_COLOR[b])}
          initial={false}
          animate={{ width: `${Math.min(100, Math.max(0, value))}%` }}
          transition={{ type: 'spring', stiffness: 140, damping: 22 }}
        />
      </div>
      {showValue && (
        <span className="tnum w-9 shrink-0 text-right text-[13px] font-medium text-ink">
          {Math.round(value)}%
        </span>
      )}
    </div>
  );
}
