import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  DollarSign,
  Gauge,
  MapPinOff,
  Radio,
  Truck,
} from 'lucide-react';
import type { EquipmentStatus } from '@/lib/types';
import { api } from '@/lib/mockApi';
import { moneyCompact, num } from '@/lib/format';
import { useAsync } from '@/hooks/useAsync';
import { useLiveSnapshot } from '@/hooks/useLiveSnapshot';
import { Card, CardHeader } from '@/components/ui/Card';
import { Stat } from '@/components/ui/Stat';
import { Badge } from '@/components/ui/Badge';
import { LivePulse } from '@/components/ui/LivePulse';
import { Segmented } from '@/components/ui/Segmented';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { EquipmentCard } from '@/components/domain/EquipmentCard';
import { SiteRankRow } from '@/components/domain/SiteRankRow';
import { FaultRow } from '@/components/domain/FaultRow';
import { ScanFeedItem } from '@/components/domain/ScanFeedItem';

type Filter = 'all' | EquipmentStatus;

export default function DealerDashboard() {
  const { kpis, equipment } = useLiveSnapshot();
  const sites = useAsync(api.getSites);
  const faults = useAsync(api.getFaults);
  const scans = useAsync(api.getScans);
  const [filter, setFilter] = useState<Filter>('all');

  const outOfRange = equipment.filter((e) => !e.geofence.inRange).length;

  const filtered = useMemo(
    () => (filter === 'all' ? equipment : equipment.filter((e) => e.status === filter)),
    [equipment, filter],
  );
  const shown = filtered.slice(0, 9);

  return (
    <div className="flex flex-col gap-6">
      {/* KPI row */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
        <KpiCard label="Total assets" value={num(kpis.totalEquipment)} icon={<Truck className="size-4" />} hint={`${kpis.sites} sites`} />
        <KpiCard label="Active now" value={num(kpis.activeNow)} icon={<Activity className="size-4" />} hint="live deployment" />
        <KpiCard label="Avg utilization" value={`${kpis.avgUtilization}%`} icon={<Gauge className="size-4" />} delta={{ value: '2.4%', positive: true }} />
        <KpiCard label="Open faults" value={num(kpis.openFaults)} icon={<AlertTriangle className="size-4" />} hint="needs review" tone={kpis.openFaults > 0 ? 'warn' : 'ok'} />
        <KpiCard label="Monthly revenue" value={moneyCompact(kpis.monthlyRevenue)} icon={<DollarSign className="size-4" />} delta={{ value: '5.1%', positive: true }} />
      </div>

      {/* fleet + right rail */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2" raised>
          <CardHeader
            title="Fleet"
            subtitle={`${filtered.length} units · updating live`}
            action={
              <Segmented
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'active', label: 'Active' },
                  { value: 'idle', label: 'Idle' },
                  { value: 'maintenance', label: 'Service' },
                ]}
              />
            }
          />
          <div className="p-5">
            {shown.length === 0 ? (
              <EmptyState icon={<Truck className="size-6" />} title="No matching equipment" hint="Try a different status filter." />
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
                {shown.map((eq) => (
                  <EquipmentCard key={eq.id} eq={eq} />
                ))}
              </div>
            )}
          </div>
        </Card>

        <div className="flex flex-col gap-6">
          {/* geofence alert */}
          <Card raised className="p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className={`flex size-10 items-center justify-center rounded-xl ${outOfRange ? 'bg-critical/10 text-critical' : 'bg-ok/10 text-ok'}`}>
                  <MapPinOff className="size-5" />
                </span>
                <div>
                  <p className="text-eyebrow uppercase text-faint">Geofence</p>
                  <p className="text-h3 text-ink">
                    {outOfRange === 0 ? 'All in range' : `${outOfRange} out of range`}
                  </p>
                </div>
              </div>
              <LivePulse tone={outOfRange ? 'critical' : 'ok'} />
            </div>
          </Card>

          {/* site ranking */}
          <Card raised>
            <CardHeader title="Site performance" subtitle="7-day avg utilization" />
            <div className="mt-2 divide-y divide-line border-t border-line">
              {sites.loading && !sites.data
                ? Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="px-5 py-3.5">
                      <Skeleton className="h-4 w-full" />
                    </div>
                  ))
                : sites.data?.map((s, i) => <SiteRankRow key={s.id} site={s} rank={i + 1} />)}
            </div>
          </Card>
        </div>
      </div>

      {/* diagnostics + scan feed */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2" raised>
          <CardHeader
            title="Diagnostics"
            subtitle="Active fault codes across the fleet"
            action={
              <Badge tone={faults.data?.some((f) => !f.acknowledged) ? 'warn' : 'ok'}>
                {faults.data?.filter((f) => !f.acknowledged).length ?? 0} open
              </Badge>
            }
          />
          <div className="mt-2 divide-y divide-line border-t border-line">
            {faults.loading && !faults.data ? (
              Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="px-5 py-4">
                  <Skeleton className="h-4 w-2/3" />
                </div>
              ))
            ) : faults.data && faults.data.length > 0 ? (
              faults.data.slice(0, 7).map((f) => <FaultRow key={f.id} fault={f} />)
            ) : (
              <EmptyState icon={<AlertTriangle className="size-6" />} title="No active faults" hint="Every unit is reporting healthy." />
            )}
          </div>
        </Card>

        <Card raised>
          <CardHeader title="Operator activity" subtitle="RFID check-in / out" action={<LivePulse />} />
          <div className="mt-2 max-h-[420px] divide-y divide-line overflow-y-auto border-t border-line">
            {scans.loading && !scans.data ? (
              Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="px-5 py-3.5">
                  <Skeleton className="h-4 w-full" />
                </div>
              ))
            ) : scans.data && scans.data.length > 0 ? (
              scans.data.slice(0, 12).map((s) => <ScanFeedItem key={s.id} scan={s} />)
            ) : (
              <EmptyState icon={<Radio className="size-6" />} title="No recent scans" />
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  icon,
  delta,
  hint,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  icon?: React.ReactNode;
  delta?: { value: string; positive?: boolean };
  hint?: string;
  tone?: 'ok' | 'warn';
}) {
  void tone;
  return (
    <Card raised className="p-5">
      <Stat label={label} value={value} icon={icon} delta={delta} hint={hint} />
    </Card>
  );
}
