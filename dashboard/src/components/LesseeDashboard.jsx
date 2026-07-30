import { useState, useEffect } from 'react';
import { usePoll, money, money2, num } from '../api.js';

const DAY = 86400000;
const todayMid = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
// dates arrive as 'YYYY-MM-DD' strings; parse as LOCAL calendar dates
const daysRemaining = (iso) => {
  if (!iso) return null;
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return Math.round((new Date(y, m - 1, d) - todayMid()) / DAY);
};
const fmtDate = (iso) => (iso ? String(iso).slice(0, 10) : '—');

function ActiveRentalsTable({ rentals }) {
  if (!rentals.length) return <div className="panel__body muted">No active rentals for this lessee.</div>;
  return (
    <div className="grid-wrap">
      <table className="grid">
        <thead>
          <tr>
            <th>ID</th><th>Type</th><th>Site</th>
            <th>Check-in</th><th>Expected Return</th><th className="num">Days Left</th>
          </tr>
        </thead>
        <tbody>
          {rentals.map((r) => {
            const dleft = daysRemaining(r.expected_return_date);
            const cls = dleft != null && dleft < 0 ? 'row--crit' : dleft != null && dleft <= 2 ? 'row--warn' : '';
            return (
              <tr key={r.rental_id} className={cls}>
                <td className="data">{r.equipment_id}</td>
                <td>{r.type}</td>
                <td className="data">{r.site_name || r.site_id}</td>
                <td className="data">{fmtDate(r.check_in_date)}</td>
                <td className="data">{fmtDate(r.expected_return_date)}</td>
                <td className="num">{dleft == null ? '—' : dleft < 0 ? `${dleft} OVERDUE` : dleft}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function LesseeFinancials({ lesseeId }) {
  const { data, error } = usePoll(`/api/financials/lessee/${lesseeId}`);
  if (error) return <div className="err">API error: {error}</div>;
  if (!data) return <div className="muted">Loading…</div>;
  const rentals = data.rentals || [];
  return (
    <>
      <div className="section">
        <div className="hero">
          <div className="hero__value">{money2(data.cost_per_productive_hour)}</div>
          <div className="hero__label">
            <span className="label">Cost per Productive Hour</span>
            <span className="hero__caption">
              Total active rental cost ({money(data.total_rental_cost)}) ÷ productive engine
              hours ({num(data.productive_hours, 0)}).
            </span>
          </div>
        </div>
      </div>

      <div className="section">
        <div className="section__head">Active Rentals ({rentals.length})</div>
        <ActiveRentalsTable rentals={rentals} />
      </div>

      <div className="section">
        <div className="section__head">Idle Spend</div>
        <div className="chips">
          <div className="chip">
            <span className="dot dot--warning" />
            <span className="chip__count data" style={{ color: 'var(--status-warning)' }}>{money2(data.idle_spend)}</span>
            <span className="label">Imputed idle cost, active rentals</span>
          </div>
        </div>
      </div>
    </>
  );
}

export default function LesseeDashboard() {
  const lessees = usePoll('/api/lessees', 60000);
  const [selected, setSelected] = useState(null);

  // default to first lessee once the list arrives
  useEffect(() => {
    if (selected == null && lessees.data && lessees.data.length) setSelected(lessees.data[0].lessee_id);
  }, [lessees.data, selected]);

  return (
    <div className="page">
      <div className="section">
        <div className="toolbar">
          <span className="label">Lessee (demo selection)</span>
          <select className="picker" value={selected ?? ''} onChange={(e) => setSelected(Number(e.target.value))}>
            {(lessees.data || []).map((l) => (
              <option key={l.lessee_id} value={l.lessee_id}>#{l.lessee_id} — {l.company_name}</option>
            ))}
          </select>
        </div>
      </div>
      {selected != null && <LesseeFinancials lesseeId={selected} />}
    </div>
  );
}
