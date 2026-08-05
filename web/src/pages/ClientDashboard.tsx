import { useMemo, useState } from 'react';
import { DollarSign, MapPin, Sparkles, Truck } from 'lucide-react';
import type { EquipmentType } from '@/lib/types';
import { api } from '@/lib/mockApi';
import { money, num } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useAsync } from '@/hooks/useAsync';
import { useLiveSnapshot } from '@/hooks/useLiveSnapshot';
import { Card } from '@/components/ui/Card';
import { Stat } from '@/components/ui/Stat';
import { Badge } from '@/components/ui/Badge';
import { SkeletonCard } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/EmptyState';
import { EquipmentCard } from '@/components/domain/EquipmentCard';
import { ReallocationCard } from '@/components/domain/ReallocationCard';

const TYPES: (EquipmentType | 'all')[] = [
  'all',
  'Excavator',
  'Dozer',
  'Wheel Loader',
  'Articulated Truck',
  'Motor Grader',
  'Compactor',
];

export default function ClientDashboard() {
  const { equipment, sites } = useLiveSnapshot();
  const recs = useAsync(api.getReallocations);
  const [type, setType] = useState<(typeof TYPES)[number]>('all');

  const available = equipment.filter((e) => e.status !== 'offline' && e.status !== 'maintenance');
  const avgRate = available.length
    ? Math.round(available.reduce((a, e) => a + e.dailyRate, 0) / available.length)
    : 0;

  const filtered = useMemo(
    () => (type === 'all' ? available : available.filter((e) => e.type === type)),
    [available, type],
  );

  const pending = recs.data?.filter((r) => r.status === 'pending').length ?? 0;

  return (
    <div className="flex flex-col gap-6">
      {/* KPI row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card raised className="p-5">
          <Stat label="Available units" value={num(available.length)} icon={<Truck className="size-4" />} hint="ready to deploy" />
        </Card>
        <Card raised className="p-5">
          <Stat label="Avg day rate" value={money(avgRate)} icon={<DollarSign className="size-4" />} />
        </Card>
        <Card raised className="p-5">
          <Stat label="Active sites" value={num(sites.length)} icon={<MapPin className="size-4" />} />
        </Card>
        <Card raised className="p-5">
          <Stat label="AI suggestions" value={num(pending)} icon={<Sparkles className="size-4" />} hint="pending review" />
        </Card>
      </div>

      {/* recommendations */}
      <section>
        <div className="mb-4 flex items-end justify-between">
          <div>
            <h2 className="text-h2 text-ink">Recommended moves</h2>
            <p className="mt-0.5 text-sm text-muted">AI-ranked reallocations to lift utilization and margin.</p>
          </div>
          <Badge tone="accent" dot>
            {pending} pending
          </Badge>
        </div>

        {recs.loading && !recs.data ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <SkeletonCard />
            <SkeletonCard />
          </div>
        ) : recs.data && recs.data.length > 0 ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {recs.data.map((r) => (
              <ReallocationCard key={r.id} rec={r} />
            ))}
          </div>
        ) : (
          <Card raised>
            <EmptyState
              icon={<Sparkles className="size-6" />}
              title="No recommendations right now"
              hint="We'll surface reallocation opportunities as utilization shifts."
            />
          </Card>
        )}
      </section>

      {/* marketplace */}
      <section>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-h2 text-ink">Available equipment</h2>
            <p className="mt-0.5 text-sm text-muted">{filtered.length} units across your regions.</p>
          </div>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {TYPES.map((t) => (
              <button
                key={t}
                onClick={() => setType(t)}
                className={cn(
                  'shrink-0 rounded-full border px-3 py-1.5 text-[13px] font-medium transition duration-150 ease-out-soft',
                  type === t
                    ? 'border-accent bg-accent/10 text-accent'
                    : 'border-line bg-surface-2 text-muted hover:border-line-strong hover:text-ink',
                )}
              >
                {t === 'all' ? 'All types' : t}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <Card raised>
            <EmptyState icon={<Truck className="size-6" />} title="Nothing here yet" hint="No available units of this type." />
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {filtered.slice(0, 12).map((eq) => (
              <EquipmentCard key={eq.id} eq={eq} showGeofence={false} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
