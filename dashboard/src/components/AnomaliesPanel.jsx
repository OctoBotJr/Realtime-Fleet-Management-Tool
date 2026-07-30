import { ANOMALY_LABELS, SEVERITY_DOT } from '../api.js';

export default function AnomaliesPanel({ anomalies = [] }) {
  if (!anomalies.length)
    return <div className="panel__body muted">No unresolved anomalies.</div>;
  return (
    <div className="list">
      {anomalies.map((a) => (
        <div className="list__row" key={a.anomaly_id}>
          <span className={`dot dot--${SEVERITY_DOT[a.severity] || 'idle'}`} />
          <span className="list__id">{a.equipment_id}</span>
          <div className="list__main">
            <div className="list__title">{ANOMALY_LABELS[a.anomaly_type] || a.anomaly_type}</div>
            <div className="list__meta">{a.details}</div>
          </div>
          <span className="severity" style={{ color: `var(--status-${a.severity === 'high' ? 'critical' : a.severity === 'medium' ? 'warning' : 'good'})` }}>
            {a.severity}
          </span>
        </div>
      ))}
    </div>
  );
}
