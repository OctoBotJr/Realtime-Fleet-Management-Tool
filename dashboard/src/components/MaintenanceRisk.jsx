import { useState, useEffect } from 'react';
import { SEVERITY_MAP } from '../lib/labels.js';

const FACTOR_LABELS = {
  consecutive_high_load_days: 'Consecutive high-load operation',
  days_since_last_maintenance: 'Overdue maintenance interval',
  engine_hrs_7d_avg: 'Sustained heavy usage pattern',
  total_rental_days_so_far: 'Extended deployment duration',
  idle_hrs: 'Prolonged idle periods',
  engine_hrs: 'High single-day engine hours',
};

export default function MaintenanceRisk() {
  const [risks, setRisks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetch('http://localhost:4000/api/predictions/downtime-risk')
      .then((r) => r.json())
      .then((data) => { setRisks(data); setLoading(false); })
      .catch((err) => { setError(err.message); setLoading(false); });
  }, []);

  if (loading) return <div className="muted">Loading maintenance risk…</div>;
  if (error) return <div className="err">Error: {error}</div>;
  if (risks.length === 0) return <div className="panel__body muted">No equipment flagged for maintenance risk.</div>;

  const elevated = risks.filter((r) => r.risk_prob >= 0.4);

  return (
    <div className="section">
      <div className="section__head">
        <span className="section__title">
          Maintenance Risk — {elevated.length} Elevated
        </span>
      </div>
      <div className="panel" style={{ padding: '8px 4px' }}>
        {elevated.length === 0 ? (
          <div className="panel__body muted">All equipment at low risk.</div>
        ) : (
          <div className="risk-cards">
            {elevated.slice(0, 5).map((risk) => {
              const sm = SEVERITY_MAP[risk.severity] || SEVERITY_MAP.low;
              return (
                <div key={risk.anomaly_id} className="risk-card" style={{ borderLeftColor: sm.color }}>
                  <div className="risk-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className={`dot ${sm.dotClass}`} />
                      <span className="data" style={{ fontWeight: 700 }}>{risk.equipment_id}</span>
                      <span className="lbl">{risk.equipment_type}</span>
                    </div>
                    <span style={{ color: sm.color, fontWeight: 700, fontSize: '11px', textTransform: 'uppercase' }}>
                      {sm.label}
                    </span>
                  </div>

                  {risk.site_name && <div className="lbl" style={{ marginBottom: '4px' }}>· {risk.site_name}</div>}

                  <div style={{ fontSize: '12px', marginTop: '8px', marginBottom: '6px' }}>
                    Breakdown probability:
                    <span className="data" style={{ fontSize: '16px', fontWeight: 700, color: sm.color, margin: '0 6px' }}>
                      {Math.round(risk.risk_prob * 100)}%
                    </span>
                  </div>

                  <div style={{ fontSize: '11px', color: 'var(--muted)', marginBottom: '6px' }}>
                    <strong>Primary factor:</strong> {FACTOR_LABELS[risk.top_factor] || risk.top_factor}
                  </div>

                  <div style={{ fontSize: '11px', color: 'var(--muted)', fontStyle: 'italic', paddingTop: '6px', borderTop: '1px solid rgba(255,205,17,0.1)' }}>
                    {risk.recommendation}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
