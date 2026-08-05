import { Brain, CalendarClock, Target, TrendingUp } from 'lucide-react';
import { api } from '@/lib/mockApi';
import { num, pct } from '@/lib/format';
import { useAsync } from '@/hooks/useAsync';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Stat } from '@/components/ui/Stat';
import { Badge } from '@/components/ui/Badge';
import { Skeleton } from '@/components/ui/Skeleton';
import { ForecastLine } from '@/components/charts/ForecastLine';
import { UtilizationBar } from '@/components/ui/UtilizationBar';

const TYPE_DEMAND = [
  { type: 'Excavator', demand: 88 },
  { type: 'Articulated Truck', demand: 81 },
  { type: 'Wheel Loader', demand: 67 },
  { type: 'Dozer', demand: 59 },
  { type: 'Motor Grader', demand: 44 },
  { type: 'Compactor', demand: 38 },
];

export default function Forecast() {
  const forecast = useAsync(api.getForecast);
  const data = forecast.data ?? [];
  const future = data.filter((d) => d.actual === null);
  const peak = future.length ? Math.max(...future.map((d) => d.forecast)) : 0;
  const nextWeek = future[0]?.forecast ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card raised className="p-5">
          <Stat label="Next-week demand" value={pct(nextWeek)} icon={<CalendarClock className="size-4" />} delta={{ value: '3.2%', positive: true }} />
        </Card>
        <Card raised className="p-5">
          <Stat label="Forecast peak" value={pct(peak)} icon={<TrendingUp className="size-4" />} hint="6-week horizon" />
        </Card>
        <Card raised className="p-5">
          <Stat label="Model confidence" value="91%" icon={<Target className="size-4" />} hint="backtested MAPE 6.4%" />
        </Card>
        <Card raised className="p-5">
          <Stat label="Pre-position units" value={num(7)} icon={<Brain className="size-4" />} hint="recommended" />
        </Card>
      </div>

      <Card raised>
        <CardHeader
          title="Demand forecast"
          subtitle="Fleet utilization — actual vs projected with confidence band"
          action={<Badge tone="accent" dot>Gradient-boosted</Badge>}
        />
        <CardBody>
          {forecast.loading && !forecast.data ? (
            <Skeleton className="h-[280px] w-full rounded-xl" />
          ) : (
            <>
              <ForecastLine data={data} />
              <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-muted">
                <LegendDot className="bg-ink" label="Actual" />
                <LegendDot className="bg-accent" label="Forecast" dashed />
                <span className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-4 rounded-sm bg-accent/15" /> Confidence interval
                </span>
              </div>
            </>
          )}
        </CardBody>
      </Card>

      <Card raised>
        <CardHeader title="Projected demand by type" subtitle="Next 4 weeks, share of requested hours" />
        <CardBody className="flex flex-col gap-4">
          {TYPE_DEMAND.map((t) => (
            <div key={t.type} className="flex items-center gap-4">
              <span className="w-40 shrink-0 text-sm text-ink">{t.type}</span>
              <UtilizationBar value={t.demand} />
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}

function LegendDot({ className, label, dashed }: { className: string; label: string; dashed?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      {dashed ? (
        <span className={`h-0 w-4 border-t-2 border-dashed`} style={{ borderColor: 'rgb(var(--accent))' }} />
      ) : (
        <span className={`h-2.5 w-2.5 rounded-full ${className}`} />
      )}
      {label}
    </span>
  );
}
