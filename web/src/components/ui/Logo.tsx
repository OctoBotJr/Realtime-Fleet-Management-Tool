import { cn } from '@/lib/cn';

/** AssetPulse mark — a signal pulse inside a rounded tile. */
export function Logo({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cn('inline-flex items-center justify-center rounded-[10px] bg-accent text-accent-ink', className)}
      style={{ width: size, height: size }}
    >
      <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M2 13h4l2.5-7 4 15 3-9 2 3h4.5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('flex items-center gap-2.5', className)}>
      <Logo />
      <span className="flex flex-col leading-none">
        <span className="text-[15px] font-semibold tracking-[-0.02em] text-ink">AssetPulse</span>
        <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-faint">Fleet Intelligence</span>
      </span>
    </span>
  );
}
