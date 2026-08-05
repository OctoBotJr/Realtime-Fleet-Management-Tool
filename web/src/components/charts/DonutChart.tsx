import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { CostSlice } from '@/lib/types';
import { moneyCompact } from '@/lib/format';
import { ChartFrame, ChartTooltip, useChartColors } from './chartTheme';

export function DonutChart({
  data,
  height = 220,
  centerLabel,
  centerValue,
}: {
  data: CostSlice[];
  height?: number;
  centerLabel?: string;
  centerValue?: string;
}) {
  const c = useChartColors();
  const palette = [c.accent, c.ok, c.warn, c.critical, c.muted, c.faint];
  return (
    <div className="relative">
      <ChartFrame height={height}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip content={<ChartTooltip formatter={(v) => moneyCompact(v)} />} />
            <Pie
              data={data}
              dataKey="amount"
              nameKey="category"
              cx="50%"
              cy="50%"
              innerRadius="66%"
              outerRadius="92%"
              paddingAngle={2}
              stroke="none"
            >
              {data.map((_, i) => (
                <Cell key={i} fill={palette[i % palette.length]} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </ChartFrame>
      {centerValue && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-eyebrow uppercase text-faint">{centerLabel}</span>
          <span className="tnum mt-1 text-h2 text-ink">{centerValue}</span>
        </div>
      )}
    </div>
  );
}
