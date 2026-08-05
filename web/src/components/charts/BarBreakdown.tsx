import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { CostSlice } from '@/lib/types';
import { moneyCompact } from '@/lib/format';
import { ChartFrame, ChartTooltip, useChartColors } from './chartTheme';

export function BarBreakdown({ data, height = 260 }: { data: CostSlice[]; height?: number }) {
  const c = useChartColors();
  const palette = [c.accent, c.ok, c.warn, c.critical, c.muted, c.faint];
  return (
    <ChartFrame height={height}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: -6 }} barCategoryGap={18}>
          <XAxis dataKey="category" tickLine={false} axisLine={false} dy={8} interval={0} />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={48}
            tickFormatter={(v) => moneyCompact(v as number)}
          />
          <Tooltip
            cursor={{ fill: c.accentSoft }}
            content={<ChartTooltip formatter={(v) => moneyCompact(v)} />}
          />
          <Bar dataKey="amount" name="Spend" radius={[6, 6, 0, 0]} maxBarSize={54}>
            {data.map((_, i) => (
              <Cell key={i} fill={palette[i % palette.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
