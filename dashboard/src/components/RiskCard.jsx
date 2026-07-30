import { SEVERITY_MAP } from '../lib/labels.js';

const RISK_BAR_COLOR = { high: 'var(--status-critical)', medium: 'var(--status-warning)', low: 'var(--status-good)' };

export default function RiskCard({ pred }) {
  let details = {};
  try { details = JSON.parse(pred.details || '{}'); } catch (_) {}

  const prob = Math.round((details.risk_prob || 0) * 100);
  const sm = SEVERITY_MAP[pred.severity] || SEVERITY_MAP.low;
  const barColor = RISK_BAR_COLOR[pred.severity] || 'var(--status-good)';

  return (
    <div className="panel risk-card" style={{ padding: '12px 14px', marginBottom: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className={`dot ${sm.dotClass}`} />
          <span className="data" style={{ fontWeight: 700 }}>{pred.equipment_id}</span>
          <span className="lbl">{pred.equipment_type}</span>
          {pred.site_name && <span className="lbl" style={{ color: 'var(--cat-steel)' }}>· {pred.site_name}</span>}
        </div>
        <span style={{ color: sm.color, fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
          {details.risk_level || sm.label}
        </span>
      </div>

      {/* risk probability bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
        <div style={{ flex: 1, height: 5, background: 'var(--cat-steel)', borderRadius: 3 }}>
          <div style={{ width: `${prob}%`, height: '100%', background: barColor, borderRadius: 3, transition: 'width 0.3s' }} />
        </div>
        <span className="data" style={{ fontSize: 12, minWidth: 32, textAlign: 'right', color: sm.color }}>{prob}%</span>
      </div>

      {/* top factor + recommendation */}
      {details.top_factor_label && (
        <div style={{ fontSize: 12, color: 'var(--cat-off-white)', marginBottom: 4 }}>
          <span className="muted">Key risk: </span>{details.top_factor_label}
        </div>
      )}
      {details.recommendation && (
        <div style={{ fontSize: 11, color: 'var(--cat-steel)', fontStyle: 'italic' }}>{details.recommendation}</div>
      )}
    </div>
  );
}
