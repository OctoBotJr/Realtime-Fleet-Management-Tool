import { usePoll } from '../api.js';

export default function CarbonEmissions({ role, lesseeId }) {
  const path = role === 'dealer'
    ? '/api/emissions/fleet'
    : `/api/emissions/lessee/${lesseeId}`;

  const { data: emissions, loading, error } = usePoll(path, 120000);

  if (loading) {
    return (
      <div className="section">
        <div className="section__head"><span className="section__title">Carbon Footprint</span></div>
        <div className="panel panel__body muted">Loading emissions data…</div>
      </div>
    );
  }

  if (error || !emissions) {
    return (
      <div className="section">
        <div className="section__head"><span className="section__title">Carbon Footprint</span></div>
        <div className="panel panel__body err">{error ? `Error: ${error}` : 'No data available'}</div>
      </div>
    );
  }

  const co2Metric = Number(emissions.fleet_total_co2_metric_tons ?? emissions.total_co2_metric_tons) || 0;
  const fuelLiters = Number(emissions.fleet_total_fuel_liters ?? emissions.total_fuel_liters) || 0;
  const byType = emissions.by_equipment_type || [];

  return (
    <div className="section">
      <div className="section__head">
        <span className="section__title">Carbon Footprint</span>
        <span className="lbl" style={{ fontSize: 11 }}>1L diesel = 2.68 kg CO₂</span>
      </div>
      <div className="panel" style={{ padding: '16px 20px' }}>
        <div style={{ display: 'flex', gap: 24, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          {/* Main metric */}
          <div style={{ minWidth: 160 }}>
            <div style={{ fontFamily: 'var(--font-data)', fontSize: 42, fontWeight: 700, color: 'var(--cat-yellow)', lineHeight: 1 }}>
              {co2Metric.toLocaleString('en-US', { maximumFractionDigits: 1 })}
            </div>
            <div className="lbl" style={{ marginTop: 6 }}>Metric Tons CO₂</div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
              {fuelLiters.toLocaleString('en-US', { maximumFractionDigits: 0 })} L fuel consumed
            </div>
          </div>

          {/* By type breakdown (dealer only) */}
          {byType.length > 0 && (
            <div style={{ flex: 1, minWidth: 240, maxHeight: 200, overflowY: 'auto' }}>
              <div className="lbl" style={{ marginBottom: 8 }}>By Equipment Type</div>
              {byType.map((item) => {
                const pct = co2Metric > 0 ? (item.co2_kg / 1000 / co2Metric) * 100 : 0;
                return (
                  <div key={item.type} style={{ marginBottom: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                      <span>{item.type}</span>
                      <span className="data" style={{ color: 'var(--cat-yellow)' }}>
                        {(item.co2_kg / 1000).toLocaleString('en-US', { maximumFractionDigits: 1 })} MT
                      </span>
                    </div>
                    <div style={{ height: 4, background: 'var(--cat-steel)', borderRadius: 2, overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: 'var(--cat-yellow)', opacity: 0.7, borderRadius: 2 }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
