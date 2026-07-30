import { useState, useEffect, useMemo } from 'react';
import { usePoll, money, money2, daysRemaining, fmtDate } from '../api.js';
import { SEVERITY_MAP } from '../lib/labels.js';
import RequestModal from '../components/RequestModal.jsx';
import CarbonEmissions from '../components/CarbonEmissions.jsx';

function Spark({ data }) {
  if (!data || !data.length) return <span className="muted">—</span>;
  const max = Math.max(...data.map(Number), 0.1);
  return (
    <span className="spark" title={`Last ${data.length} days engine hrs`}>
      {data.map((v, i) => (
        <span key={i} className="spark__bar"
          style={{ height: `${Math.round((Number(v) / max) * 18)}px` }} />
      ))}
    </span>
  );
}

function UtilDot({ enginePerDay, threshold }) {
  const thr = Number(threshold) || 10;
  const pct = thr > 0 ? (Number(enginePerDay) / thr) * 100 : 0;
  const cls = pct <= 0 ? 'dot--critical' : pct >= 60 ? 'dot--good' : 'dot--warning';
  return <span className={`dot ${cls}`} title={`${Math.round(pct)}% utilization`} />;
}

function ClientEquipmentTable({ rentals }) {
  if (!rentals.length) return <div className="panel__body muted">No active rentals.</div>;
  return (
    <div className="grid-wrap" style={{ maxHeight: 400 }}>
      <table className="grid">
        <thead>
          <tr>
            <th>ID</th><th>Type</th><th>Site</th>
            <th>Check-In</th><th>Expected Return</th>
            <th className="num">Days Left</th><th>Util</th><th>7-Day Engine</th>
          </tr>
        </thead>
        <tbody>
          {rentals.map((r) => {
            const dleft = daysRemaining(r.expected_return_date);
            const cls = dleft != null && dleft < 0 ? 'row--crit' : dleft != null && dleft <= 2 ? 'row--warn' : '';
            const enginePerDay = r.last7_engine
              ? r.last7_engine.reduce((a, v) => a + Number(v), 0) / r.last7_engine.length
              : 0;
            return (
              <tr key={r.rental_id} className={cls}>
                <td className="data">{r.equipment_id}</td>
                <td>{r.type}</td>
                <td className="data">{r.site_name || r.site_id || <span className="muted">—</span>}</td>
                <td className="data">{fmtDate(r.check_in_date)}</td>
                <td className="data" style={{ color: dleft != null && dleft < 0 ? 'var(--status-critical)' : 'inherit' }}>
                  {fmtDate(r.expected_return_date)}
                </td>
                <td className="num data">
                  {dleft == null ? '—' : dleft < 0
                    ? <span style={{ color: 'var(--status-critical)' }}>{Math.abs(dleft)}d OVERDUE</span>
                    : dleft}
                </td>
                <td><UtilDot enginePerDay={enginePerDay} threshold={r.manufacturer_threshold_hrs} /></td>
                <td><Spark data={r.last7_engine} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const REQ_STATUS = {
  queued:   { color: 'var(--status-warning)',  label: 'Waiting' },
  approved: { color: 'var(--status-good)',     label: 'Approved' },
  denied:   { color: 'var(--status-critical)', label: 'Denied' },
};

function ClientContent({ lesseeId }) {
  const summary = usePoll(`/api/financials/lessee/${lesseeId}`);
  const details = usePoll(`/api/financials/lessee/${lesseeId}/details`);
  const downtimeRisk = usePoll('/api/predictions/downtime-risk', 60000);
  const clientRecs = usePoll(`/api/optimization/recommendations/client/${lesseeId}`, 60000);
  const [reqV, setReqV] = useState(0);
  const myRequests = usePoll(`/api/requests?lesseeId=${lesseeId}&_v=${reqV}`, 30000);
  const [modalOpen, setModalOpen] = useState(false);

  const rentals = summary.data?.rentals || [];
  const data = summary.data || {};
  const detRentals = (details.data?.rentals || []).filter((r) => r.status === 'active');
  const lastUp = summary.lastUpdated;

  const myEquipIds = useMemo(
    () => new Set(detRentals.map((r) => r.equipment_id)),
    [detRentals],
  );

  // Filter downtime risk to only this lessee's equipment
  const myRisks = useMemo(
    () => (downtimeRisk.data || []).filter((r) => myEquipIds.has(r.equipment_id) && r.risk_prob >= 0.4),
    [downtimeRisk.data, myEquipIds],
  );

  const soonest = useMemo(() => {
    const acts = rentals.filter((r) => r.expected_return_date);
    if (!acts.length) return null;
    return acts.reduce((best, r) => {
      const dl = daysRemaining(r.expected_return_date);
      if (dl == null) return best;
      const bestDl = daysRemaining(best.expected_return_date);
      return dl < (bestDl ?? Infinity) ? r : best;
    }, acts[0]);
  }, [rentals]);
  const soonestDays = soonest ? daysRemaining(soonest.expected_return_date) : null;

  if (summary.error) return <div className="err" style={{ padding: 20 }}>API error: {summary.error}</div>;
  if (summary.loading) return <div className="muted" style={{ padding: 20 }}>Loading…</div>;

  return (
    <>
      {/* hero */}
      <div className="section">
        <div className="hero">
          <div className="hero__value">{money2(data.cost_per_productive_hour)}</div>
          <div className="hero__meta">
            <div className="hero__name">Your Cost per Work Hour</div>
            <div className="hero__caption">
              Total rental cost ({money(data.total_rental_cost)}) ÷ productive engine
              hours ({Number(data.productive_hours || 0).toFixed(0)}).
            </div>
          </div>
        </div>
      </div>

      {/* secondary KPIs */}
      <div className="section">
        <div className="kpi-row kpi-row--3">
          <div className="kpi-card">
            <div className="kpi-card__val">{money(data.total_rental_cost)}</div>
            <div className="kpi-card__name">Total Rental Cost</div>
            <div className="kpi-card__sub">Active rentals to date</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-card__val kpi-card__val--warn">{money(data.idle_spend)}</div>
            <div className="kpi-card__name">Idle Cost</div>
            <div className="kpi-card__sub">Imputed idle-time spend</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-card__val" style={{ color: soonestDays != null && soonestDays <= 2 ? 'var(--status-critical)' : 'var(--cat-off-white)' }}>
              {soonestDays == null ? '—' : soonestDays < 0 ? `${Math.abs(soonestDays)}d overdue` : `${soonestDays}d`}
            </div>
            <div className="kpi-card__name">Next Return</div>
            <div className="kpi-card__sub">{soonest ? soonest.equipment_id : 'No active rentals'}</div>
          </div>
        </div>
      </div>

      {/* carbon footprint */}
      <CarbonEmissions role="client" lesseeId={lesseeId} />

      {/* equipment health — ML risk (only your equipment) */}
      <div className="section">
        <div className="section__head">
          <span className="section__title">
            Your Equipment Health
            {myRisks.length > 0
              ? <span style={{ color: 'var(--status-warning)', marginLeft: 8, fontSize: 13 }}>— {myRisks.length} Elevated Risk</span>
              : <span style={{ color: 'var(--status-good)', marginLeft: 8, fontSize: 13 }}>— All Clear</span>}
          </span>
        </div>
        <div className="panel" style={{ padding: '8px 4px' }}>
          {downtimeRisk.loading && <div className="panel__body muted">Loading health data…</div>}
          {!downtimeRisk.loading && myRisks.length === 0 && (
            <div className="panel__body muted">All your equipment is operating within normal parameters.</div>
          )}
          {myRisks.length > 0 && (
            <div style={{ maxHeight: 400, overflowY: 'auto' }}>
              <div className="risk-cards" style={{ padding: '0 4px' }}>
                {myRisks.slice(0, 10).map((r) => {
                  const sm = SEVERITY_MAP[r.severity] || SEVERITY_MAP.low;
                  return (
                    <div key={r.anomaly_id} className="risk-card" style={{ borderLeftColor: sm.color }}>
                      <div className="risk-header">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className={`dot ${sm.dotClass}`} />
                          <span className="data" style={{ fontWeight: 700 }}>{r.equipment_id}</span>
                          <span className="lbl">{r.equipment_type}</span>
                          {r.site_name && r.site_name !== 'Unknown' && <span className="lbl">· {r.site_name}</span>}
                        </div>
                        <span style={{ color: sm.color, fontWeight: 700, fontSize: 11, textTransform: 'uppercase' }}>
                          {sm.label}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8, marginBottom: 6 }}>
                        <div style={{ fontSize: 12 }}>
                          Breakdown probability:
                          <span className="data" style={{ fontSize: 18, fontWeight: 700, color: sm.color, margin: '0 6px' }}>
                            {Math.round(r.risk_prob * 100)}%
                          </span>
                        </div>
                        <div style={{ flex: 1, height: 6, background: 'var(--cat-steel)', borderRadius: 3, overflow: 'hidden' }}>
                          <div style={{ width: `${Math.round(r.risk_prob * 100)}%`, height: '100%', background: sm.color, borderRadius: 3 }} />
                        </div>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', fontStyle: 'italic', paddingTop: 6, borderTop: '1px solid rgba(255,205,17,0.1)' }}>
                        {r.recommendation}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* reallocation — equipment heading to your sites */}
      <div className="section">
        <div className="section__head">
          <span className="section__title">
            Equipment Incoming to Your Sites ({(clientRecs.data || []).length})
          </span>
        </div>
        {clientRecs.loading ? (
          <div className="panel panel__body muted">Loading…</div>
        ) : (clientRecs.data || []).length === 0 ? (
          <div className="panel panel__body muted">No equipment currently being reallocated to your sites.</div>
        ) : (
          <div style={{ maxHeight: 480, overflowY: 'auto', paddingRight: 4 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {(clientRecs.data || []).slice(0, 10).map((rec) => (
                <div key={rec.recommendation_id} style={{
                  background: 'var(--cat-charcoal)',
                  border: '1px solid var(--cat-steel)',
                  borderLeft: '3px solid var(--cat-yellow)',
                  borderRadius: 'var(--radius)',
                  padding: '12px 14px',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                    <div>
                      <span className="data" style={{ fontWeight: 700, fontSize: 15 }}>{rec.equipment_id}</span>
                      <span className="lbl" style={{ marginLeft: 8 }}>{rec.equipment_type}</span>
                    </div>
                    <span style={{ color: 'var(--cat-yellow)', fontFamily: 'var(--font-data)', fontSize: 14, fontWeight: 700 }}>
                      +{money(rec.net_benefit)} saving
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>
                    <strong style={{ color: 'var(--cat-off-white)' }}>Heading to:</strong> {rec.to_site_name}
                    {rec.from_site_name && <span> · from {rec.from_site_name}</span>}
                    <span> · {Number(rec.distance_km).toFixed(1)} km</span>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', fontStyle: 'italic' }}>{rec.reasoning}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* your equipment table */}
      <div className="section">
        <div className="section__head">
          <span className="section__title">Your Equipment ({detRentals.length} active)</span>
          {lastUp && <span className="ts-badge">{lastUp.toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}</span>}
        </div>
        <ClientEquipmentTable rentals={detRentals} />
      </div>

      {/* my requests */}
      <div className="section">
        <div className="section__head">
          <span className="section__title">My Equipment Requests ({(myRequests.data || []).length})</span>
          <button className="btn btn--yellow" onClick={() => setModalOpen(true)}>
            + Request Equipment
          </button>
        </div>
        {(myRequests.data || []).length === 0 ? (
          <div className="panel panel__body muted">No requests yet. Use the button above to request equipment.</div>
        ) : (
          <div className="grid-wrap" style={{ maxHeight: 360 }}>
            <table className="grid">
              <thead>
                <tr><th>#</th><th>Type</th><th>Site</th><th>Requested</th><th>Status</th></tr>
              </thead>
              <tbody>
                {(myRequests.data || []).slice(0, 25).map((r) => {
                  const ss = REQ_STATUS[r.status] || REQ_STATUS.queued;
                  return (
                    <tr key={r.request_id}>
                      <td className="data">{r.request_id}</td>
                      <td>{r.equipment_type}</td>
                      <td className="data">{r.site_name || <span className="muted">—</span>}</td>
                      <td className="data">{fmtDate(String(r.requested_at).slice(0, 10))}</td>
                      <td>
                        <span style={{ color: ss.color, fontWeight: 700, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                          {ss.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modalOpen && (
        <RequestModal
          lesseeId={lesseeId}
          onClose={() => setModalOpen(false)}
          onSubmit={() => { setModalOpen(false); setReqV((v) => v + 1); }}
        />
      )}
    </>
  );
}

export default function ClientDashboard() {
  const lessees = usePoll('/api/lessees', 60000);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    if (selected == null && lessees.data?.length) setSelected(lessees.data[0].lessee_id);
  }, [lessees.data, selected]);

  return (
    <div className="page">
      <div className="section">
        <div className="toolbar">
          <span className="label">Client (demo selection)</span>
          <select className="picker" value={selected ?? ''} onChange={(e) => setSelected(Number(e.target.value))}>
            {(lessees.data || []).map((l) => (
              <option key={l.lessee_id} value={l.lessee_id}>#{l.lessee_id} — {l.company_name}</option>
            ))}
          </select>
        </div>
      </div>
      {selected != null && <ClientContent lesseeId={selected} />}
    </div>
  );
}
