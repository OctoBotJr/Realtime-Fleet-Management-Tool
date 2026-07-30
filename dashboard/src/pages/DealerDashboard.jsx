import { useMemo } from 'react';
import { usePoll, money, num } from '../api.js';
import { ANOMALY_LABELS, ANOMALY_SUBTEXT, SEVERITY_MAP } from '../lib/labels.js';
import DataTable from '../components/DataTable.jsx';
import StatusDot from '../components/StatusDot.jsx';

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
    <div>
      {/* summary counts */}
      <div style={{ display: 'flex', gap: 10, padding: '8px 12px', borderBottom: '1px solid var(--cat-steel)', flexWrap: 'wrap' }}>
        {[{ sev: 'high', label: 'Critical' }, { sev: 'medium', label: 'Attention' }, { sev: 'low', label: 'Monitor' }].map(({ sev, label }) =>
          totalCounts[sev] ? (
            <span key={sev} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
              <span className={`dot ${SEVERITY_MAP[sev].dotClass}`} />
              <span style={{ fontFamily: 'var(--font-data)', fontWeight: 600 }}>{totalCounts[sev]}</span>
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
            {items.map((a) => (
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
    <div>
      {faults.map((f) => (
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
  const siteMap = useMemo(() => {
    const m = new Map(sites.map((s) => [s.site_id, s]));
    return m;
  }, [sites]);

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
            <div title={`${Math.round(avgUtil)}% avg utilization`}>
              <div className="util-bar" style={{ marginTop: 8 }}>
                <div className="util-bar__fill" style={{ width: `${Math.round(avgUtil)}%` }} />
              </div>
              <div className="lbl" style={{ marginTop: 4 }}>Avg Utilization {Math.round(avgUtil)}%</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---- Equipment overview table ------------------------------------------------
const EQUIP_COLS = [
  { key: 'equipment_id', label: 'ID', render: (v) => <span className="data">{v}</span> },
  { key: 'type', label: 'Type' },
  {
    key: 'status', label: 'Status',
    render: (v) => <StatusDot status={v} showLabel />,
  },
  { key: 'site_id', label: 'Site', render: (v) => <span className="data">{v || <span className="muted">—</span>}</span> },
  { key: 'engine_per_day', label: 'Engine Hrs/Day', numeric: true,
    render: (v) => <span className="data">{v != null ? num(v, 2) : '—'}</span> },
  { key: 'idle_per_day', label: 'Idle Hrs/Day', numeric: true,
    render: (v) => <span className="data">{v != null ? num(v, 2) : '—'}</span> },
  { key: 'utilization_yield', label: 'Util %', numeric: true,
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

// ---- Main -------------------------------------------------------------------
export default function DealerDashboard() {
  const fin = usePoll('/api/financials/lessor');
  const anomalies = usePoll('/api/anomalies?resolved=false');
  const faults = usePoll('/api/fault-events?notified=false');
  const sites = usePoll('/api/sites', 60000);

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
            <div className="hero__name">Total Waste Cost</div>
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

      {/* 3 — Equipment Overview table */}
      <div className="section">
        <div className="section__head"><span className="section__title">Equipment Overview</span></div>
        <DataTable columns={EQUIP_COLS} rows={rows} />
      </div>

      {/* 4 — Equipment Locations (site cards + scatter) */}
      <div className="section">
        <div className="section__head"><span className="section__title">Equipment Locations</span></div>
        <SiteGrid equipment={rows} sites={sites.data || []} />
      </div>

      {/* 5/6 — Alerts + Diagnostics side by side */}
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
    </div>
  );
}
