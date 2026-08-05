import { LogIn, LogOut } from 'lucide-react';
import type { ScanEvent } from '@/lib/types';
import { timeAgo } from '@/lib/format';
import { cn } from '@/lib/cn';

export function ScanFeedItem({ scan }: { scan: ScanEvent }) {
  const login = scan.action === 'login';
  return (
    <div className="flex items-center gap-3 px-5 py-3">
      <span
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-xl',
          login ? 'bg-ok/10 text-ok' : 'bg-surface-2 text-faint',
        )}
      >
        {login ? <LogIn className="size-4" /> : <LogOut className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] text-ink">
          <span className="font-medium">{scan.operatorName}</span>{' '}
          <span className="text-muted">{login ? 'checked in to' : 'checked out of'}</span>{' '}
          <span className="tnum font-medium">{scan.equipmentId}</span>
        </p>
        <p className="tnum mt-0.5 text-xs text-faint">
          {scan.model} · {scan.rfid}
        </p>
      </div>
      <span className="tnum shrink-0 text-xs text-faint">{timeAgo(scan.at)}</span>
    </div>
  );
}
