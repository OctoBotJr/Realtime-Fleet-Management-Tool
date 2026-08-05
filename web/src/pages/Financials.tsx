import { useMemo, useState } from 'react';
import { DollarSign, PieChart, Receipt, TrendingUp } from 'lucide-react';
import { api } from '@/lib/mockApi';
import { money, moneyCompact, pct } from '@/lib/format';
import { useAsync } from '@/hooks/useAsync';
import { useLiveSnapshot } from '@/hooks/useLiveSnapshot';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Stat } from '@/components/ui/Stat';
import { Segmented } from '@/components/ui/Segmented';
import { Skeleton } from '@/components/ui/Skeleton';
import { AreaTrend } from '@/components/charts/AreaTrend';
import { BarBreakdown } from '@/components/charts/BarBreakdown';
import { DonutChart } from '@/components/charts/DonutChart';

export default function Financials() {
  const { kpis } = useLiveSnapshot();
  const trends = useAsync(api.getTrends);
  const costs = useAsync(api.getCosts);
  const [range, setRange] = useState<'12w' | '6w'>('12w');

  const totalCost = costs.data?.reduce((a, c) => a + c.amount, 0) ?? 0;
  const revenue = kpis.monthlyRevenue;
  const margin = revenue > 0 ? ((revenue - totalCost) / revenue) * 100 : 0;

  const trendData = useMemo(
    () => (trends.data ? (range === '6w' ? trends.data.slice(-6) : trends.data) : []),
    [trends.data, range],
  );

  return (
    <div className="flex flex-col gap-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card raised className="p-5">
          <Stat label="Monthly revenue" value={moneyCompact(revenue)} icon={<DollarSign className="size-4" />} delta={{ value: '5.1%', positive: true }} />
        </Card>
        <Card raised className="p-5">
          <Stat label="Operating cost" value={moneyCompact(totalCost)} icon={<Receipt className="size-4" />} delta={{ value: '1.8%', positive: false }} />
        </Card>
        <Card raised className="p-5">
          <Stat label="Net margin" value={pct(margin)} icon={<TrendingUp className="size-4" />} hint="after opex" />
        </Card>
        <Card raised className="p-5">
          <Stat label="Cost / util pt" value={money(totalCost / Math.max(1, kpis.avgUtilization))} icon={<PieChart className="size-4" />} />
        </Card>
      </div>

      {/* trend + donut */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card raised className="xl:col-span-2">
          <CardHeader
            title="Utilization trend"
            subtitle="Fleet-wide weekly average vs target"
            action={
              <Segmented
                value={range}
                onChange={setRange}
                options={[
                  { value: '12w', label: '12w' },
                  { value: '6w', label: '6w' },
                ]}
              />
            }
          />
          <CardBody>
            {trends.loading && !trends.data ? <Skeleton className="h-[260px] w-full rounded-xl" /> : <AreaTrend data={trendData} />}
          </CardBody>
        </Card>

        <Card raised>
          <CardHeader title="Cost mix" subtitle="This month" />
          <CardBody>
            {costs.loading && !costs.data ? (
              <Skeleton className="mx-auto h-[220px] w-[220px] rounded-full" />
            ) : (
              <>
                <DonutChart data={costs.data ?? []} centerLabel="Total opex" centerValue={moneyCompact(totalCost)} />
                <div className="mt-4 flex flex-col gap-2">
                  {costs.data?.map((c, i) => (
                    <div key={c.category} className="flex items-center gap-2.5 text-[13px]">
                      <span className="size-2.5 rounded-full" style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }} />
                      <span className="text-muted">{c.category}</span>
                      <span className="tnum ml-auto font-medium text-ink">{moneyCompact(c.amount)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardBody>
        </Card>
      </div>

      {/* cost bars */}
      <Card raised>
        <CardHeader title="Operating expense by category" subtitle="Rolling 30-day spend" />
        <CardBody>
          {costs.loading && !costs.data ? <Skeleton className="h-[260px] w-full rounded-xl" /> : <BarBreakdown data={costs.data ?? []} />}
        </CardBody>
      </Card>
    </div>
  );
}

// mirrors palette order in DonutChart for the legend swatches
const DONUT_COLORS = [
  'rgb(var(--accent))',
  'rgb(var(--ok))',
  'rgb(var(--warn))',
  'rgb(var(--critical))',
  'rgb(var(--muted))',
  'rgb(var(--faint))',
];
