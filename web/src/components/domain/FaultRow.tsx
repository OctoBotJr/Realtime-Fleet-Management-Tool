import { useState } from 'react';
import { Check } from 'lucide-react';
import type { FaultEvent } from '@/lib/types';
import { timeAgo } from '@/lib/format';
import { api } from '@/lib/mockApi';
import { cn } from '@/lib/cn';
import { SeverityPill } from '@/components/ui/StatusPill';
import { Button } from '@/components/ui/Button';

export function FaultRow({ fault }: { fault: FaultEvent }) {
  const [busy, setBusy] = useState(false);

  const ack = async () => {
    setBusy(true);
    try {
      await api.acknowledgeFault(fault.id);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={cn(
        'flex items-center gap-4 px-5 py-3.5 transition-colors',
        fault.acknowledged ? 'opacity-55' : 'hover:bg-surface-2',
      )}
    >
      <SeverityPill severity={fault.severity} className="w-[76px] shrink-0 justify-center" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink">{fault.title}</p>
        <p className="tnum mt-0.5 text-xs text-faint">
          {fault.code} · {fault.equipmentId} · {fault.model}
        </p>
      </div>
      <span className="tnum hidden shrink-0 text-xs text-faint sm:block">{timeAgo(fault.createdAt)}</span>
      {fault.acknowledged ? (
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-ok">
          <Check className="size-3.5" /> Acked
        </span>
      ) : (
        <Button size="sm" variant="secondary" loading={busy} onClick={ack} className="shrink-0">
          Acknowledge
        </Button>
      )}
    </div>
  );
}
