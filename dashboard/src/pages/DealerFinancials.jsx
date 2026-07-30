import { useState, useMemo } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { usePoll, money, num } from '../api.js';
import { HEALTH_COLORS } from '../lib/labels.js';
import FilterBar from '../components/FilterBar.jsx';
import DataTable from '../components/DataTable.jsx';
import StatusDot from '../components/StatusDot.jsx';

// custom recharts tooltip
const ChartTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="custom-tooltip">
      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: 4 }}>{label}</div>
      <div>{money(payload[0].value)} revenue</div>
      <div className="muted">{payload[0]?.payload?.unit_count} units</div>
    </div>
  );
};

const EQUIP_TYPES = ['All', 'Excavator', 'Bulldozer', 'Crane', 'Grader', 'Loader', 'Compactor'];
const STATUS_OPTIONS = ['All', 'Deployed', 'Available', 'In Service'];
const DB_STATUS = { Deployed: 'rented', Available: 'available', 'In Service': 'maintenance' };

const TABLE_COLS = [
  { key: 'equipment_id', label: 'ID', render: (v) => <span className="data">{v}</span> },
  { key: 'type', label: 'Type' },
  { key: 'client_name', label: 'Current Client', render: (v) => v || <span className="muted">—</span> },
  { key: 'site_name', label: 'Site', render: (v) => <span className="data">{v || <span className="muted">—</span>}</span> },
  { key: 'status', label: 'Status', render: (v) => <StatusDot status={v} showLabel /> },
  { key: 'total_rental_days', label: 'Rental Days', numeric: true, render: (v) => <span className="data">{v}</span> },
  { key: 'revenue_earned', label: 'Revenue', numeric: true, render: (v) => <span className="data">{money(v)}</span> },
  { key: 'utilization_yield', label: 'Util %', numeric: true, render: (v) => <span className="data">{num(v, 1)}</span> },
  { key: 'outstanding', label: 'Outstanding', numeric: true,
    render: (v) => <span className="data" style={{ color: Number(v) > 0 ? 'var(--status-warning)' : 'inherit' }}>{money(v)}</span> },
  { key: 'health', label: 'Health',
    render: (v) => <span style={{ color: HEALTH_COLORS[v] || 'var(--status-good)', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{v}</span> },
];

export default function DealerFinancials() {
  const details = usePoll('/api/financials/lessor/details');
  const chart = usePoll('/api/financials/lessor/revenue-by-type', 60000);

  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ type: 'All', status: 'All' });
  const onFilter = (key, val) => setFilters((f) => ({ ...f, [key]: val }));

  const rows = details.data || [];
  const chartData = chart.data || [];

  // KPI aggregates from details data
  const totalRevenue = rows.reduce((a, r) => a + Number(r.revenue_earned || 0), 0);
  const outstanding = rows.reduce((a, r) => a + Number(r.outstanding || 0), 0);
  const avgUtil = rows.length
    ? rows.reduce((a, r) => a + Number(r.utilization_yield || 0), 0) / rows.length
    : 0;
  const maintRisk = rows.reduce((a, r) => a + Number(r.maint_risk || 0), 0);

  const lastUp = details.lastUpdated;

  // client dropdown from distinct client names in data
  const clients = useMemo(() => ['All', ...new Set(rows.map((r) => r.client_name).filter(Boolean))], [rows]);
  const siteNames = useMemo(() => ['All', ...new Set(rows.map((r) => r.site_name).filter(Boolean))], [rows]);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (search && !r.equipment_id.toLowerCase().includes(search.toLowerCase())) return false;
      if (filters.type !== 'All' && r.type !== filters.type) return false;
      if (filters.status !== 'All' && r.status !== (DB_STATUS[filters.status] || filters.status)) return false;
      if (filters.client !== 'All' && filters.client && r.client_name !== filters.client) return false;
      if (filters.site !== 'All' && filters.site && r.site_name !== filters.site) return false;
      return true;
    });
  }, [rows, search, filters]);

  return (
    <div className="page">
      {/* KPI row */}
      <div className="section">
        <div className="section__head">
          <span className="section__title">Financial Summary</span>
          {lastUp && <span className="ts-badge">{lastUp.toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}</span>}
        </div>
        <div className="kpi-row kpi-row--4">
          <div className="kpi-card">
            <div className="kpi-card__val kpi-card__val--yellow">{money(totalRevenue)}</div>
            <div className="kpi-card__name">Total Revenue</div>
            <div className="kpi-card__sub">All rentals, fleet-wide</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-card__val kpi-card__val--warn">{money(outstanding)}</div>
            <div className="kpi-card__name">Outstanding Dues</div>
            <div className="kpi-card__sub">Active rental remaining value</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-card__val">{num(avgUtil, 1)}%</div>
            <div className="kpi-card__name">Avg Utilization Yield</div>
            <div className="kpi-card__sub">Engine hrs ÷ threshold hrs</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-card__val kpi-card__val--crit">{money(maintRisk)}</div>
            <div className="kpi-card__name">Maintenance Risk</div>
            <div className="kpi-card__sub">Wear cost on overrun hours</div>
          </div>
        </div>
      </div>

      {/* Revenue breakdown table */}
      <div className="section">
        <div className="section__head"><span className="section__title">Revenue by Asset</span></div>
        <FilterBar
          search={{ value: search, onChange: setSearch, placeholder: 'Search Equipment ID…' }}
          filters={[
            { key: 'type', label: 'Type', options: EQUIP_TYPES },
            { key: 'status', label: 'Status', options: STATUS_OPTIONS },
            { key: 'client', label: 'Client', options: clients },
            { key: 'site', label: 'Site', options: siteNames },
          ]}
          values={filters}
          onChange={onFilter}
        />
        {details.error && <div className="err">API error: {details.error}</div>}
        <DataTable columns={TABLE_COLS} rows={filtered} />
      </div>

      {/* Revenue by type bar chart */}
      <div className="section">
        <div className="section__head"><span className="section__title">Revenue by Equipment Type</span></div>
        <div className="panel" style={{ padding: '16px 12px' }}>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={chartData} margin={{ top: 4, right: 20, bottom: 4, left: 20 }}>
              <CartesianGrid stroke="#4A4A48" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="type"
                tick={{ fill: '#8A8A85', fontSize: 12, fontFamily: 'Barlow, sans-serif' }}
                axisLine={false} tickLine={false}
              />
              <YAxis
                tick={{ fill: '#8A8A85', fontSize: 11, fontFamily: 'IBM Plex Mono, monospace' }}
                axisLine={false} tickLine={false}
                tickFormatter={(v) => '$' + (v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v)}
              />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(255,205,17,0.06)' }} />
              <Bar dataKey="revenue" radius={[2, 2, 0, 0]} fill="#FFCD11" fillOpacity={0.85} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
