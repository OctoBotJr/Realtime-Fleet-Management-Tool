import { cn } from '@/lib/cn';

/** Pulsing status dot — a quiet "this is live" affordance. */
export function LivePulse({
  tone = 'ok',
  label,
  className,
}: {
  tone?: 'ok' | 'accent' | 'warn' | 'critical';
  label?: string;
  className?: string;
}) {
  const color =
    tone === 'ok' ? 'bg-ok' : tone === 'accent' ? 'bg-accent' : tone === 'warn' ? 'bg-warn' : 'bg-critical';
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <span className="relative flex size-2">
        <span className={cn('absolute inline-flex size-2 rounded-full opacity-60', color, 'animate-pulse-ring')} />
        <span className={cn('relative inline-flex size-2 rounded-full', color)} />
      </span>
      {label && <span className="text-eyebrow uppercase text-faint">{label}</span>}
    </span>
  );
}
