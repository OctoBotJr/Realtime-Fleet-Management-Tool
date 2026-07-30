import { useState, useMemo, useEffect } from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { usePoll, money, money2, daysRemaining, fmtDate } from '../api.js';
import FilterBar from '../components/FilterBar.jsx';
import DataTable from '../components/DataTable.jsx';

const ChartTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="custom-tooltip">
      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: 4 }}>{label}</div>
      <div>{money(payload[0].value)} cost</div>
      <div className="muted">{payload[0]?.payload?.rental_count} rental(s)</div>
    </div>
  );
};

const STATUS_OPTIONS = ['All', 'Active', 'Returned', 'Overdue'];
const EQUIP_TYPES = ['All', 'Excavator', 'Bulldozer', 'Crane', 'Grader', 'Loader', 'Compactor'];

const TABLE_COLS = [
  { key: 'equipment_id', label: 'ID', render: (v) => <span className="data">{v}</span> },
  { key: 'type', label: 'Type' },
  { key: 'site_name', label: 'Site', render: (v) => <span className="data">{v || <span className="muted">—</span>}</span> },
  { key: 'check_in_date', label: 'Check-In', render: (v) => <span className="data">{fmtDate(v)}</span> },
  { key: 'expected_return_date', label: 'Expected Return',
    render: (v, row) => {
      const dl = row.status === 'active' ? daysRemaining(v) : null;
      const isOverdue = dl != null && dl < 0;
      return <span className="data" style={{ color: isOverdue ? 'var(--status-critical)' : 'inherit' }}>{fmtDate(v)}</span>;
    }
  },
  { key: 'days_used', label: 'Days Used', numeric: true, render: (v) => <span className="data">{v}</span> },
  { key: 'daily_rate', label: 'Daily Rate', numeric: true, render: (v) => <span className="data">{money2(v)}</span> },
  { key: 'total_cost', label: 'Total Cost', numeric: true, render: (v) => <span className="data">{money(v)}</span> },
  { key: 'status', label: 'Status',
    render: (v, row) => {
      const dl = v === 'active' ? daysRemaining(row.expected_return_date) : null;
      const isOverdue = dl != null && dl < 0;
      const label = isOverdue ? 'Overdue' : v === 'active' ? 'Active' : 'Returned';
      const color = isOverdue ? 'var(--status-critical)' : v === 'active' ? 'var(--status-warning)' : 'var(--status-good)';
      return <span style={{ color, fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label}</span>;
    }
  },
  { key: 'cost_per_work_hour', label: 'Cost/Work Hr', numeric: true,
    render: (v) => <span className="data">{v != null ? money2(v) : <span className="muted">—</span>}</span> },
];

function ClientContent({ lesseeId }) {
  const details = usePoll(`/api/financials/lessee/${lesseeId}/details`);
  const trend = usePoll(`/api/financials/lessee/${lesseeId}/cost-trend`, 60000);

  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ type: 'All', status: 'All', site: 'All' });
  const onFilter = (key, val) => setFilters((f) => ({ ...f, [key]: val }));

  const allRentals = details.data?.rentals || [];
  const summary = details.data?.summary || {};
  const trendData = (trend.data || []).map((r) => ({
    ...r,
    month: String(r.month).slice(0, 7), // 'YYYY-MM'
  }));

  const sites = useMemo(() => ['All', ...new Set(allRentals.map((r) => r.site_name).filter(Boolean))], [allRentals]);

  const filtered = useMemo(() => {
    return allRentals.filter((r) => {
      if (search && !r.equipment_id.toLowerCase().includes(search.toLowerCase())) return false;
      if (filters.type !== 'All' && r.type !== filters.type) return false;
      if (filters.site !== 'All' && r.site_name !== filters.site) return false;
      if (filters.status !== 'All') {
        const dl = r.status === 'active' ? daysRemaining(r.expected_return_date) : null;
        const isOverdue = dl != null && dl < 0;
        const displayStatus = isOverdue ? 'Overdue' : r.status === 'active' ? 'Active' : 'Returned';
        if (displayStatus !== filters.status) return false;
      }
      return true;
    });
  }, [allRentals, search, filters]);

  const lastUp = details.lastUpdated;

  if (details.error) return <div className="err" style={{ padding: 20 }}>API error: {details.error}</div>;
  if (details.loading) return <div className="muted" style={{ padding: 20 }}>Loading…</div>;

  return (
    <>
      {/* KPI row */}
      <div className="section">
        <div className="section__head">
          <span className="section__title">Cost Summary</span>
          {lastUp && <span className="ts-badge">{lastUp.toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}</span>}
        </div>
        <div className="kpi-row kpi-row--3">
          <div className="kpi-card">
            <div className="kpi-card__val kpi-card__val--yellow">{money(summary.total_rental_cost)}</div>
            <div className="kpi-card__name">Total Rental Cost</div>
            <div className="kpi-card__sub">All rentals (active + returned, past 180 days)</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-card__val kpi-card__val--warn">{money(summary.upcoming_payments)}</div>
            <div className="kpi-card__name">Upcoming Payments</div>
            <div className="kpi-card__sub">Remaining rental value on active contracts</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-card__val kpi-card__val--crit">{money(summary.overrun_charges)}</div>
            <div className="kpi-card__name">Overrun Charges</div>
            <div className="kpi-card__sub">Overdue rental days × daily rate</div>
          </div>
        </div>
      </div>

      {/* Cost breakdown table */}
      <div className="section">
        <div className="section__head"><span className="section__title">Rental Cost Breakdown</span></div>
        <FilterBar
          search={{ value: search, onChange: setSearch, placeholder: 'Search Equipment ID…' }}
          filters={[
            { key: 'type', label: 'Type', options: EQUIP_TYPES },
            { key: 'status', label: 'Status', options: STATUS_OPTIONS },
            { key: 'site', label: 'Site', options: sites },
          ]}
          values={filters}
          onChange={onFilter}
        />
        <DataTable
          columns={TABLE_COLS}
          rows={filtered}
          rowClass={(r) => {
            const dl = r.status === 'active' ? daysRemaining(r.expected_return_date) : null;
            if (dl != null && dl < 0) return 'row--crit';
            if (dl != null && dl <= 2) return 'row--warn';
            return '';
          }}
        />
      </div>

      {/* Cost trend line chart */}
      {trendData.length > 0 && (
        <div className="section">
          <div className="section__head"><span className="section__title">6-Month Cost Trend</span></div>
          <div className="panel" style={{ padding: '16px 12px' }}>
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={trendData} margin={{ top: 4, right: 20, bottom: 4, left: 20 }}>
                <CartesianGrid stroke="#4A4A48" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fill: '#8A8A85', fontSize: 12, fontFamily: 'Barlow, sans-serif' }}
                  axisLine={false} tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#8A8A85', fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' }}
                  axisLine={false} tickLine={false}
                  tickFormatter={(v) => '$' + (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v)}
                />
                <Tooltip content={<ChartTooltip />} cursor={{ stroke: 'rgba(255,205,17,0.2)', strokeWidth: 1 }} />
                <Line
                  type="monotone"
                  dataKey="cost"
                  stroke="#FFCD11"
                  strokeWidth={2}
                  dot={{ fill: '#FFCD11', r: 4 }}
                  activeDot={{ r: 6, fill: '#FFCD11' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </>
  );
}

export default function ClientFinancials() {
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
