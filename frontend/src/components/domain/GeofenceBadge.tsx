import { MapPin } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { GeofenceState } from '@/lib/types';

export function GeofenceBadge({ geo, className }: { geo: GeofenceState; className?: string }) {
  const inRange = geo.inRange;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset',
        inRange ? 'bg-ok/10 text-ok ring-ok/20' : 'bg-critical/10 text-critical ring-critical/25',
        className,
      )}
      title={`${geo.distanceKm} km from site · ${geo.radiusKm} km fence`}
    >
      <span className="relative flex size-1.5">
        {!inRange && (
          <span className="absolute inline-flex size-1.5 animate-pulse-ring rounded-full bg-critical opacity-70" />
        )}
        <span className={cn('relative inline-flex size-1.5 rounded-full', inRange ? 'bg-ok' : 'bg-critical')} />
      </span>
      <MapPin className="size-3" strokeWidth={2.4} />
      {inRange ? 'In range' : `${geo.distanceKm} km out`}
    </span>
  );
}
