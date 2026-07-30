import { useState } from 'react';
import { money, post } from '../api.js';

export default function ReallocationCard({ rec, onAction }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const act = async (action) => {
    setBusy(true);
    setErr(null);
    try {
      await post(`/api/optimization/recommendations/${rec.recommendation_id}/${action}`, {});
      onAction();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const isSamesite = rec.from_site_id === rec.to_site_id || !rec.distance_km || Number(rec.distance_km) === 0;

  return (
    <div className="panel realloc-card">
      {/* header row */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
        <div>
          <span className="data" style={{ fontSize: 15, fontWeight: 700 }}>{rec.equipment_id}</span>
          <span className="lbl" style={{ marginLeft: 8 }}>{rec.equipment_type}</span>
        </div>
        <div className="kpi-card__val--yellow" style={{ fontFamily: 'var(--font-data)', fontSize: 18, fontWeight: 700, color: 'var(--cat-yellow)' }}>
          +{money(rec.net_benefit)}
        </div>
      </div>

      {/* route */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <span className="lbl" style={{ background: 'var(--cat-steel)', padding: '2px 8px', borderRadius: 3 }}>
          {rec.from_site_name || 'Dealer Yard'}
        </span>
        <span style={{ color: 'var(--cat-yellow)', fontWeight: 700 }}>
          {isSamesite ? '(on-site)' : `${Number(rec.distance_km).toFixed(1)} km`}
        </span>
        {!isSamesite && (
          <span className="lbl" style={{ background: 'rgba(255,205,17,0.15)', border: '1px solid rgba(255,205,17,0.4)', padding: '2px 8px', borderRadius: 3, color: 'var(--cat-yellow)' }}>
            {rec.to_site_name}
          </span>
        )}
      </div>

      {/* reasoning */}
      <div className="muted" style={{ fontSize: 12, lineHeight: 1.5, marginBottom: 12 }}>
        {rec.reasoning}
      </div>

      {err && <div className="err" style={{ marginBottom: 8, fontSize: 12 }}>{err}</div>}

      {/* actions */}
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          className="btn btn--yellow"
          style={{ flex: 1 }}
          onClick={() => act('accept')}
          disabled={busy}
        >
          {busy ? '…' : 'Accept'}
        </button>
        <button
          className="btn btn--ghost"
          style={{ flex: 1 }}
          onClick={() => act('reject')}
          disabled={busy}
        >
          Decline
        </button>
      </div>
    </div>
  );
}
