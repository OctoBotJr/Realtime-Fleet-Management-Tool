import { STATUS_DOT, STATUS_LABEL } from '../lib/labels.js';

// Tiny colored indicator dot + optional text label.
export default function StatusDot({ status, showLabel = false }) {
  const cls = STATUS_DOT[status] || 'dot--idle';
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
      <span className={`dot ${cls}`} />
      {showLabel && <span className="lbl" style={{ color: 'var(--cat-off-white)' }}>{STATUS_LABEL[status] || status}</span>}
    </span>
  );
}
