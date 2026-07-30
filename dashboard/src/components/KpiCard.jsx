// Reusable KPI card for secondary metrics (below the hero).
// tone: 'default' | 'yellow' | 'warn' | 'crit'
export default function KpiCard({ value, name, subtitle, tone = 'default' }) {
  const valClass = `kpi-card__val${tone !== 'default' ? ` kpi-card__val--${tone}` : ''}`;
  return (
    <div className="kpi-card">
      <div className={valClass}>{value}</div>
      <div className="kpi-card__name">{name}</div>
      {subtitle && <div className="kpi-card__sub">{subtitle}</div>}
    </div>
  );
}
