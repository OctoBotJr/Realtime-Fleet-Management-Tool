import { Fuel, Gauge, MapPin, User2 } from 'lucide-react';
import type { Equipment } from '@/lib/types';
import { money } from '@/lib/format';
import { Card } from '@/components/ui/Card';
import { StatusPill } from '@/components/ui/StatusPill';
import { UtilizationBar } from '@/components/ui/UtilizationBar';
import { GeofenceBadge } from './GeofenceBadge';

export function EquipmentCard({ eq, showGeofence = true }: { eq: Equipment; showGeofence?: boolean }) {
  return (
    <Card interactive className="flex flex-col p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-h3 text-ink">{eq.model}</span>
            <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-muted">
              {eq.type}
            </span>
          </div>
          <p className="tnum mt-0.5 text-xs text-faint">{eq.id}</p>
        </div>
        <StatusPill status={eq.status} />
      </div>

      <div className="mt-4">
        <div className="mb-1 flex items-center gap-1.5 text-xs text-faint">
          <Gauge className="size-3.5" /> Utilization
        </div>
        <UtilizationBar value={eq.utilization} />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-y-2.5 text-[13px]">
        <Meta icon={<MapPin className="size-3.5" />} value={eq.siteName} />
        <Meta icon={<Fuel className="size-3.5" />} value={`${eq.fuelLevel}% fuel`} />
        <Meta icon={<User2 className="size-3.5" />} value={eq.operatorName ?? 'Unassigned'} />
        <div className="flex items-center justify-end">
          <span className="tnum text-sm font-semibold text-ink">{money(eq.dailyRate)}</span>
          <span className="ml-1 text-xs text-faint">/day</span>
        </div>
      </div>

      {showGeofence && (
        <div className="mt-4 border-t border-line pt-3">
          <GeofenceBadge geo={eq.geofence} />
        </div>
      )}
    </Card>
  );
}

function Meta({ icon, value }: { icon: React.ReactNode; value: string }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5 text-muted">
      <span className="text-faint">{icon}</span>
      <span className="truncate">{value}</span>
    </div>
  );
}
