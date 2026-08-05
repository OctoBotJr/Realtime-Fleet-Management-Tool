import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TrendPoint } from '@/lib/types';
import { ChartFrame, ChartTooltip, useChartColors } from './chartTheme';

export function AreaTrend({ data, height = 260 }: { data: TrendPoint[]; height?: number }) {
  const c = useChartColors();
  return (
    <ChartFrame height={height}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 6, bottom: 0, left: -18 }}>
          <defs>
            <linearGradient id="util-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={c.accent} stopOpacity={0.22} />
              <stop offset="100%" stopColor={c.accent} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={c.grid} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} dy={8} />
          <YAxis tickLine={false} axisLine={false} domain={[0, 100]} tickFormatter={(v) => `${v}`} width={40} />
          <Tooltip content={<ChartTooltip suffix="%" />} cursor={{ stroke: c.border, strokeDasharray: 4 }} />
          <Line
            type="monotone"
            dataKey="target"
            name="Target"
            stroke={c.faint}
            strokeWidth={1.5}
            strokeDasharray="5 5"
            dot={false}
          />
          <Area
            type="monotone"
            dataKey="utilization"
            name="Utilization"
            stroke={c.accent}
            strokeWidth={2.5}
            fill="url(#util-fill)"
            dot={false}
            activeDot={{ r: 4, strokeWidth: 2, stroke: c.surface }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
