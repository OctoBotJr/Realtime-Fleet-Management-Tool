import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import { usePoll, money, num, get, patch } from '../api.js';
import { ANOMALY_LABELS, ANOMALY_SUBTEXT, SEVERITY_MAP } from '../lib/labels.js';
import DataTable from '../components/DataTable.jsx';
import StatusDot from '../components/StatusDot.jsx';
import ReallocationCard from '../components/ReallocationCard.jsx';
import CarbonEmissions from '../components/CarbonEmissions.jsx';

// ---- Alerts panel (severity-grouped) ----------------------------------------
function AlertsPanel({ anomalies }) {
  const groups = useMemo(() => {
    const order = ['high', 'medium', 'low'];
    return order
      .map((sev) => ({ sev, items: anomalies.filter((a) => a.severity === sev) }))
      .filter((g) => g.items.length > 0);
  }, [anomalies]);

  const totalCounts = { high: 0, medium: 0, low: 0 };
  anomalies.forEach((a) => { totalCounts[a.severity] = (totalCounts[a.severity] || 0) + 1; });

  if (!anomalies.length) return <div className="panel__body muted">No active alerts.</div>;

  return (
    <div style={{ maxHeight: 360, overflowY: 'auto' }}>
      <div style={{ display: 'flex', gap: 10, padding: '8px 12px', borderBottom: '1px solid var(--cat-steel)', flexWrap: 'wrap', position: 'sticky', top: 0, background: 'var(--cat-charcoal)', zIndex: 1 }}>
        {[{ sev: 'high', label: 'Critical' }, { sev: 'medium', label: 'Attention' }, { sev: 'low', label: 'Monitor' }].map(({ sev, label }) =>
          totalCounts[sev] ? (
            <span key={sev} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
              <span className={`dot ${SEVERITY_MAP[sev].dotClass}`} />
              <span className="data" style={{ fontWeight: 600 }}>{totalCounts[sev]}</span>
              <span className="muted">{label}</span>
            </span>
          ) : null
        )}
      </div>
      {groups.map(({ sev, items }, gi) => {
        const sm = SEVERITY_MAP[sev];
        return (
          <div key={sev}>
            {gi > 0 && <div style={{ height: 1, background: 'var(--cat-steel)' }} />}
            <div className="alert-group__header">
              <span className={`dot ${sm.dotClass}`} />
              <span className="lbl" style={{ color: sm.color }}>{sm.label}</span>
              <span className="lbl" style={{ marginLeft: 4 }}>({items.length})</span>
            </div>
            {items.slice(0, 25).map((a) => (
              <div key={a.anomaly_id} className="alert-row">
                <span className={`dot ${sm.dotClass}`} style={{ marginTop: 3 }} />
                <span className="alert-row__id">{a.equipment_id}</span>
                <div className="alert-row__body">
                  <div className="alert-row__name">{ANOMALY_LABELS[a.anomaly_type] || a.anomaly_type}</div>
                  <div className="alert-row__sub">{ANOMALY_SUBTEXT[a.anomaly_type] || a.details}</div>
                </div>
                <span className="lbl" style={{ color: sm.color, whiteSpace: 'nowrap' }}>{sm.label}</span>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

// ---- Diagnostics panel -------------------------------------------------------
function DiagnosticsPanel({ faults }) {
  if (!faults.length) return <div className="panel__body muted">No unnotified fault events.</div>;
  return (
    <div style={{ maxHeight: 360, overflowY: 'auto' }}>
      {faults.slice(0, 25).map((f) => (
        <div key={f.fault_id} className="alert-row">
          <span className="dot dot--critical" style={{ marginTop: 3 }} />
          <span className="alert-row__id">{f.equipment_id}</span>
          <div className="alert-row__body">
            <div className="alert-row__name" style={{ fontSize: 13 }}>{f.description}</div>
            <div className="alert-row__sub">CID {f.cid} · FMI {f.fmi} · {f.eid}</div>
          </div>
          <span className="badge">FAULT</span>
        </div>
      ))}
    </div>
  );
}

// ---- Site deployment cards ---------------------------------------------------
function SiteGrid({ equipment, sites }) {
  const siteMap = useMemo(() => new Map(sites.map((s) => [s.site_id, s])), [sites]);

  const bySite = useMemo(() => {
    const m = {};
    for (const e of equipment) {
      const key = e.site_id || '__unassigned__';
      if (!m[key]) m[key] = [];
      m[key].push(e);
    }
    return m;
  }, [equipment]);

  const entries = Object.entries(bySite).sort(([a], [b]) => {
    if (a === '__unassigned__') return 1;
    if (b === '__unassigned__') return -1;
    return a.localeCompare(b);
  });

  if (!entries.length) return <div className="muted">No deployment data.</div>;

  return (
    <div style={{ maxHeight: 420, overflowY: 'auto', paddingRight: 4 }}>
      <div className="site-cards">
        {entries.map(([siteId, items]) => {
          const site = siteMap.get(siteId);
          const deployed = items.filter((e) => e.status === 'rented').length;
          const available = items.filter((e) => e.status === 'available').length;
          const maintenance = items.filter((e) => e.status === 'maintenance').length;
          const avgUtil = items.reduce((a, e) => {
            const thr = Number(e.manufacturer_threshold_hrs) || 10;
            const epd = Number(e.engine_per_day) || 0;
            return a + Math.min(100, (epd / thr) * 100);
          }, 0) / (items.length || 1);

          return (
            <div key={siteId} className="site-card">
              <div className="site-card__name">{site ? site.name : 'Unassigned'}</div>
              {site && (
                <div className="site-card__coord">
                  {Number(site.latitude).toFixed(3)}°, {Number(site.longitude).toFixed(3)}°
                </div>
              )}
              <div className="site-card__counts">
                {deployed > 0 && <span className="site-card__stat"><span className="dot dot--warning" />{deployed} Deployed</span>}
                {available > 0 && <span className="site-card__stat"><span className="dot dot--good" />{available} Available</span>}
                {maintenance > 0 && <span className="site-card__stat"><span className="dot dot--critical" />{maintenance} In Service</span>}
              </div>
              <div>
                <div className="util-bar" style={{ marginTop: 8 }}>
                  <div className="util-bar__fill" style={{ width: `${Math.round(avgUtil)}%` }} />
                </div>
                <div className="lbl" style={{ marginTop: 4 }}>Avg Utilization {Math.round(avgUtil)}%</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---- Equipment overview table ------------------------------------------------
const EQUIP_COLS = [
  { key: 'equipment_id', label: 'ID', render: (v) => <span className="data">{v}</span> },
  { key: 'type', label: 'Type' },
  { key: 'status', label: 'Status', render: (v) => <StatusDot status={v} showLabel /> },
  { key: 'site_id', label: 'Site', render: (v) => <span className="data">{v || <span className="muted">—</span>}</span> },
  { key: 'engine_per_day', label: 'Engine Hrs/Day', numeric: true, render: (v) => <span className="data">{v != null ? num(v, 2) : '—'}</span> },
  { key: 'idle_per_day', label: 'Idle Hrs/Day', numeric: true, render: (v) => <span className="data">{v != null ? num(v, 2) : '—'}</span> },
  {
    key: 'utilization_yield', label: 'Util %', numeric: true,
    render: (v) => {
      const pct = Number(v) || 0;
      return (
        <span className="util-pct-bar">
          <span className="data">{num(pct, 1)}</span>
          <span className="util-pct-bar__track">
            <span className="util-pct-bar__fill" style={{ width: `${Math.min(100, pct)}%` }} />
          </span>
        </span>
      );
    },
  },
];

// ---- Revenue bar chart tooltip -----------------------------------------------
const BarTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="custom-tooltip">
      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, marginBottom: 4 }}>{label}</div>
      <div>{money(payload[0].value)}</div>
      <div className="muted">{payload[0]?.payload?.unit_count} units</div>
    </div>
  );
};

// ---- Downtime Risk inline ---------------------------------------------------
function DowntimeRiskSection({ runPredict, runningDt }) {
  const risk = usePoll('/api/predictions/downtime-risk', 60000);
  const elevated = (risk.data || []).filter((r) => r.risk_prob >= 0.4);

  return (
    <div className="section">
      <div className="section__head">
        <span className="section__title">
          Maintenance Risk — {elevated.length} Elevated
          {risk.loading && <span className="muted" style={{ fontSize: 11, marginLeft: 8 }}>Loading…</span>}
        </span>
        <button className="btn btn--ghost" style={{ padding: '4px 12px', fontSize: 11 }}
          onClick={runPredict} disabled={runningDt}>
          {runningDt ? 'Running…' : 'Re-run Predictions'}
        </button>
      </div>
      <div className="panel" style={{ padding: '8px 4px' }}>
        {risk.error && <div className="err" style={{ padding: '8px 12px' }}>Error: {risk.error}</div>}
        {!risk.loading && elevated.length === 0 && (
          <div className="panel__body muted">No elevated risk detected. Run predictions to update.</div>
        )}
        {elevated.length > 0 && (
          <div style={{ maxHeight: 480, overflowY: 'auto' }}>
            <div className="risk-cards" style={{ padding: '0 4px' }}>
              {elevated.slice(0, 15).map((r) => {
                const sm = SEVERITY_MAP[r.severity] || SEVERITY_MAP.low;
                return (
                  <div key={r.anomaly_id} className="risk-card" style={{ borderLeftColor: sm.color }}>
                    <div className="risk-header">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span className={`dot ${sm.dotClass}`} />
                        <span className="data" style={{ fontWeight: 700 }}>{r.equipment_id}</span>
                        <span className="lbl">{r.equipment_type}</span>
                        {r.site_name && r.site_name !== 'Unknown' && (
                          <span className="lbl">· {r.site_name}</span>
                        )}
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
  );
}

// ---- Main -------------------------------------------------------------------
export default function DealerDashboard() {
  const fin = usePoll('/api/financials/lessor');
  const anomalies = usePoll('/api/anomalies?resolved=false');
  const faults = usePoll('/api/fault-events?notified=false');
  const sites = usePoll('/api/sites', 60000);
  const revenueByType = usePoll('/api/financials/lessor/revenue-by-type', 60000);
  const [recV, setRecV] = useState(0);
  const recs = usePoll(`/api/optimization/recommendations?_v=${recV}`, 60000);
  const [reqV, setReqV] = useState(0);
  const allReqs = usePoll(`/api/requests/all?_v=${reqV}`, 30000);

  const [runningOpt, setRunningOpt] = useState(false);
  const [runningDt, setRunningDt] = useState(false);

  const runOptimize = async () => {
    setRunningOpt(true);
    try { await get('/api/optimization/run'); setRecV((v) => v + 1); }
    catch (_) {}
    finally { setRunningOpt(false); }
  };

  const runPredict = async () => {
    setRunningDt(true);
    try { await get('/api/downtime/run'); window.location.reload(); }
    catch (_) {}
    finally { setRunningDt(false); }
  };

  const rows = fin.data || [];
  const totalWasteCost = rows.reduce((a, r) => a + Number(r.inefficiency_cost || 0), 0);
  const counts = rows.reduce((m, r) => { m[r.status] = (m[r.status] || 0) + 1; return m; }, {});
  const lastUp = fin.lastUpdated;

  return (
    <div className="page">
      {/* 1 — Total Waste Cost (hero) */}
      <div className="section">
        <div className="hero">
          <div className="hero__value">{money(totalWasteCost)}</div>
          <div className="hero__meta">
            <div className="hero__name">Total Waste Cost (Cost of Inefficiency)</div>
            <div className="hero__caption">
              Idle time + overruns + maintenance risk across your fleet
              (idle hours × per-hour rental value).
            </div>
            {fin.error && <div className="err" style={{ marginTop: 8 }}>API error: {fin.error}</div>}
          </div>
        </div>
      </div>

      {/* 2 — Fleet Summary chips */}
      <div className="section">
        <div className="section__head">
          <span className="section__title">Fleet Summary</span>
          {lastUp && <span className="ts-badge">Updated {lastUp.toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}</span>}
        </div>
        <div className="chips">
          <div className="chip"><span className="dot dot--good" /><span className="chip__count data">{counts.available || 0}</span><span className="label">Available</span></div>
          <div className="chip"><span className="dot dot--warning" /><span className="chip__count data">{counts.rented || 0}</span><span className="label">Deployed</span></div>
          <div className="chip"><span className="dot dot--critical" /><span className="chip__count data">{counts.maintenance || 0}</span><span className="label">In Service</span></div>
          <div className="chip"><span className="chip__count data">{rows.length}</span><span className="label">Total Assets</span></div>
        </div>
      </div>

      {/* 3 — Carbon Footprint */}
      <CarbonEmissions role="dealer" />

      {/* 4 — Revenue by Equipment Type (bar chart) */}
      <div className="section">
        <div className="section__head">
          <span className="section__title">Revenue by Equipment Type</span>
          <Link to="/dealer/financials" className="btn btn--ghost" style={{ padding: '4px 12px', fontSize: 11, textDecoration: 'none' }}>
            Full Financials
          </Link>
        </div>
        <div className="panel" style={{ padding: '16px 12px' }}>
          {revenueByType.loading ? (
            <div className="panel__body muted">Loading chart…</div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={revenueByType.data || []} margin={{ top: 4, right: 20, bottom: 4, left: 20 }}>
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
                <Tooltip content={<BarTooltip />} cursor={{ fill: 'rgba(255,205,17,0.06)' }} />
                <Bar dataKey="revenue" radius={[2, 2, 0, 0]} fill="#FFCD11" fillOpacity={0.85} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* 5 — Maintenance Risk (downtime predictions) */}
      <DowntimeRiskSection runPredict={runPredict} runningDt={runningDt} />

      {/* 6 — Reallocation Recommendations */}
      <div className="section">
        <div className="section__head">
          <span className="section__title">
            Reallocation Recommendations ({(recs.data || []).length} pending)
          </span>
          <button className="btn btn--ghost" style={{ padding: '4px 12px', fontSize: 11 }}
            onClick={runOptimize} disabled={runningOpt}>
            {runningOpt ? 'Running…' : 'Re-run Optimizer'}
          </button>
        </div>
        {(recs.data || []).length === 0 ? (
          <div className="panel panel__body muted">
            No pending recommendations. Run optimizer or demand forecast first.
          </div>
        ) : (
          <div style={{ maxHeight: 520, overflowY: 'auto', paddingRight: 4 }}>
            <div className="realloc-grid">
              {(recs.data || []).slice(0, 10).map((r) => (
                <ReallocationCard key={r.recommendation_id} rec={r} onAction={() => setRecV((v) => v + 1)} />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 7 — Equipment Overview table */}
      <div className="section">
        <div className="section__head"><span className="section__title">Equipment Overview ({rows.length} assets)</span></div>
        <DataTable columns={EQUIP_COLS} rows={rows} />
      </div>

      {/* 8 — Equipment Locations (site cards) */}
      <div className="section">
        <div className="section__head"><span className="section__title">Equipment Locations</span></div>
        <SiteGrid equipment={rows} sites={sites.data || []} />
      </div>

      {/* 9 — Alerts + Diagnostics */}
      <div className="section split">
        <div>
          <div className="section__head">
            <span className="section__title">Active Alerts ({(anomalies.data || []).length})</span>
          </div>
          <div className="panel">
            <AlertsPanel anomalies={anomalies.data || []} />
          </div>
        </div>
        <div>
          <div className="section__head">
            <span className="section__title">Diagnostics ({(faults.data || []).length})</span>
          </div>
          <div className="panel">
            <DiagnosticsPanel faults={faults.data || []} />
          </div>
        </div>
      </div>

      {/* 10 — Equipment Requests */}
      <div className="section">
        <div className="section__head">
          <span className="section__title">
            Equipment Requests ({(allReqs.data || []).filter((r) => r.status === 'queued').length} pending)
          </span>
          <Link to="/dealer/queue" className="btn btn--ghost" style={{ padding: '4px 12px', fontSize: 11, textDecoration: 'none' }}>
            View All Requests
          </Link>
        </div>
        {(allReqs.data || []).length === 0 ? (
          <div className="panel panel__body muted">No equipment requests yet.</div>
        ) : (
          <div className="grid-wrap" style={{ maxHeight: 360 }}>
            <table className="grid">
              <thead>
                <tr><th>#</th><th>Client</th><th>Type</th><th>Site</th><th>Status</th><th>Action</th></tr>
              </thead>
              <tbody>
                {(allReqs.data || []).slice(0, 25).map((r) => {
                  const ss = { queued: { color: 'var(--status-warning)', label: 'Waiting' }, approved: { color: 'var(--status-good)', label: 'Approved' }, denied: { color: 'var(--status-critical)', label: 'Denied' } }[r.status] || {};
                  return (
                    <tr key={r.request_id}>
                      <td className="data">{r.request_id}</td>
                      <td>{r.client_name || `#${r.lessee_id}`}</td>
                      <td>{r.equipment_type}</td>
                      <td className="data">{r.site_name || <span className="muted">—</span>}</td>
                      <td><span style={{ color: ss.color, fontWeight: 700, fontSize: 12, textTransform: 'uppercase' }}>{ss.label}</span></td>
                      <td>
                        {r.status === 'queued' && (
                          <div style={{ display: 'flex', gap: 5 }}>
                            <button className="btn btn--yellow" style={{ padding: '3px 10px', fontSize: 10 }}
                              onClick={async () => { await patch(`/api/requests/${r.request_id}/status`, { status: 'approved' }); setReqV((v) => v + 1); }}>
                              Approve
                            </button>
                            <button className="btn btn--ghost" style={{ padding: '3px 10px', fontSize: 10 }}
                              onClick={async () => { await patch(`/api/requests/${r.request_id}/status`, { status: 'denied' }); setReqV((v) => v + 1); }}>
                              Deny
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
