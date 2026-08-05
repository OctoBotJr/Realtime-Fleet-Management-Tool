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
import type { ForecastPoint } from '@/lib/types';
import { ChartFrame, ChartTooltip, useChartColors } from './chartTheme';

/** Stack the confidence band as a transparent base + visible spread. */
function toBand(data: ForecastPoint[]) {
  return data.map((d) => ({
    ...d,
    bandBase: d.actual === null ? d.lower : null,
    bandSpread: d.actual === null ? Math.max(0, d.upper - d.lower) : null,
  }));
}

export function ForecastLine({ data, height = 280 }: { data: ForecastPoint[]; height?: number }) {
  const c = useChartColors();
  const rows = toBand(data);
  return (
    <ChartFrame height={height}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 8, right: 6, bottom: 0, left: -18 }}>
          <CartesianGrid vertical={false} stroke={c.grid} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} dy={8} />
          <YAxis tickLine={false} axisLine={false} domain={[40, 100]} width={40} />
          <Tooltip
            cursor={{ stroke: c.border, strokeDasharray: 4 }}
            content={<ChartTooltip suffix="%" />}
          />
          {/* confidence band: invisible base then translucent spread */}
          <Area dataKey="bandBase" stackId="band" stroke="none" fill="transparent" isAnimationActive={false} />
          <Area
            dataKey="bandSpread"
            stackId="band"
            name="Confidence"
            stroke="none"
            fill={c.accent}
            fillOpacity={0.12}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="actual"
            name="Actual"
            stroke={c.ink}
            strokeWidth={2.5}
            dot={false}
            connectNulls={false}
          />
          <Line
            type="monotone"
            dataKey="forecast"
            name="Forecast"
            stroke={c.accent}
            strokeWidth={2.5}
            strokeDasharray="5 4"
            dot={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
