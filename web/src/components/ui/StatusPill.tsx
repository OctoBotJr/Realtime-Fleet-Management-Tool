import { cn } from '@/lib/cn';
import type { EquipmentStatus, Severity } from '@/lib/types';

const STATUS: Record<EquipmentStatus, { label: string; dot: string; text: string }> = {
  active: { label: 'Active', dot: 'bg-ok', text: 'text-ok' },
  idle: { label: 'Idle', dot: 'bg-warn', text: 'text-warn' },
  maintenance: { label: 'Service', dot: 'bg-accent', text: 'text-accent' },
  offline: { label: 'Offline', dot: 'bg-faint', text: 'text-faint' },
};

export function StatusPill({ status, className }: { status: EquipmentStatus; className?: string }) {
  const s = STATUS[status];
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium', s.text, className)}>
      <span className={cn('size-1.5 rounded-full', s.dot)} />
      {s.label}
    </span>
  );
}

const SEV: Record<Severity, { label: string; cls: string }> = {
  critical: { label: 'Critical', cls: 'bg-critical/10 text-critical ring-critical/20' },
  warning: { label: 'Warning', cls: 'bg-warn/12 text-warn ring-warn/25' },
  info: { label: 'Info', cls: 'bg-surface-2 text-muted ring-line' },
};

export function SeverityPill({ severity, className }: { severity: Severity; className?: string }) {
  const s = SEV[severity];
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
        s.cls,
        className,
      )}
    >
      {s.label}
    </span>
  );
}
