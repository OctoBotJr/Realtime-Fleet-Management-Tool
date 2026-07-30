import { useState, useEffect, useMemo } from 'react';
import { usePoll, money, money2, daysRemaining, fmtDate } from '../api.js';

// Tiny inline sparkline bar (last 7 days engine hrs)
function Spark({ data }) {
  if (!data || !data.length) return <span className="muted">—</span>;
  const max = Math.max(...data.map(Number), 0.1);
  return (
    <span className="spark" title={`Last ${data.length} days engine hrs`}>
      {data.map((v, i) => (
        <span
          key={i}
          className="spark__bar"
          style={{ height: `${Math.round((Number(v) / max) * 18)}px` }}
        />
      ))}
    </span>
  );
}

// Utilization indicator: green ≥60%, amber <60%, red ≤0%
function UtilDot({ enginePerDay, threshold }) {
  const thr = Number(threshold) || 10;
  const pct = thr > 0 ? (Number(enginePerDay) / thr) * 100 : 0;
  const cls = pct <= 0 ? 'dot--critical' : pct >= 60 ? 'dot--good' : 'dot--warning';
  return <span className={`dot ${cls}`} title={`${Math.round(pct)}% utilization`} />;
}

function ClientEquipmentTable({ rentals }) {
  if (!rentals.length) return <div className="panel__body muted">No active rentals.</div>;
  return (
    <div className="grid-wrap">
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

function ClientContent({ lesseeId }) {
  const summary = usePoll(`/api/financials/lessee/${lesseeId}`);
  const details = usePoll(`/api/financials/lessee/${lesseeId}/details`);

  const rentals = summary.data?.rentals || [];
  const data = summary.data || {};
  const detRentals = (details.data?.rentals || []).filter((r) => r.status === 'active');
  const lastUp = summary.lastUpdated;

  // soonest return among active rentals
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

      {/* your equipment table */}
      <div className="section">
        <div className="section__head">
          <span className="section__title">Your Equipment ({detRentals.length} active)</span>
          {lastUp && <span className="ts-badge">{lastUp.toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}</span>}
        </div>
        <ClientEquipmentTable rentals={detRentals} />
      </div>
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
