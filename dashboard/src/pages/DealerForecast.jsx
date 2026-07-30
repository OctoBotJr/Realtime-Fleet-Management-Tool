import { useState, useMemo } from 'react';
import { usePoll, get } from '../api.js';

const TYPES = ['Excavator', 'Bulldozer', 'Crane', 'Grader', 'Loader', 'Compactor'];

const LEVEL_STYLE = {
  high:     { background: 'rgba(255,205,17,0.85)', color: '#1A1A1A', label: 'HIGH' },
  medium:   { background: 'rgba(217,119,6,0.75)',  color: '#FFF',    label: 'MED'  },
  low:      { background: 'rgba(74,74,72,0.7)',     color: '#C8C8C4', label: 'LOW'  },
  very_low: { background: 'rgba(26,26,26,0.6)',     color: '#4A4A48', label: '—'    },
};

const RECOMMENDATION = (score) => {
  if (score >= 2.0) return 'Pre-position now — strong historical demand.';
  if (score >= 1.5) return 'Consider pre-positioning before next rental cycle.';
  if (score >= 0.5) return 'Monitor — moderate demand pattern emerging.';
  return 'Low demand — no action needed.';
};

function HeatmapGrid({ scores }) {
  const topSites = useMemo(() => {
    const totals = {};
    for (const s of scores) {
      totals[s.site_id] = (totals[s.site_id] || 0) + Number(s.demand_score);
    }
    return Object.entries(totals)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([id]) => id);
  }, [scores]);

  const siteNames = useMemo(() => {
    const m = {};
    for (const s of scores) m[s.site_id] = s.site_name;
    return m;
  }, [scores]);

  const lookup = useMemo(() => {
    const m = {};
    for (const s of scores) m[`${s.equipment_type}::${s.site_id}`] = s;
    return m;
  }, [scores]);

  if (!topSites.length) return <div className="muted">No forecast data. Run forecast first.</div>;

  const abbrev = (name) => name.replace(/\s*(Site|Metro|Region|Regional)\s*/gi, '').trim().slice(0, 14);

  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'separate', borderSpacing: 2, width: '100%' }}>
        <thead>
          <tr>
            <th style={{ textAlign: 'left', padding: '4px 10px', fontSize: 11, color: 'var(--cat-steel)', fontFamily: 'var(--font-label)', fontWeight: 600 }}>
              Type / Site
            </th>
            {topSites.map((sid) => (
              <th key={sid} style={{ fontSize: 11, color: 'var(--cat-steel)', fontWeight: 600, padding: '4px 6px', textAlign: 'center', maxWidth: 90 }}>
                {abbrev(siteNames[sid] || sid)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {TYPES.map((type) => (
            <tr key={type}>
              <td style={{ padding: '4px 10px', fontSize: 13, fontFamily: 'var(--font-display)', fontWeight: 600, color: 'var(--cat-off-white)', whiteSpace: 'nowrap' }}>
                {type}
              </td>
              {topSites.map((sid) => {
                const cell = lookup[`${type}::${sid}`];
                const level = cell?.demand_level || 'very_low';
                const score = cell ? Number(cell.demand_score).toFixed(2) : '—';
                const ls = LEVEL_STYLE[level];
                return (
                  <td key={sid} style={{ padding: 2, textAlign: 'center' }}>
                    <div
                      title={`${type} @ ${siteNames[sid]}: score ${score}\n${cell ? RECOMMENDATION(Number(cell.demand_score)) : ''}`}
                      style={{
                        background: ls.background,
                        color: ls.color,
                        borderRadius: 4,
                        padding: '6px 4px',
                        fontSize: 11,
                        fontFamily: 'var(--font-data)',
                        fontWeight: 700,
                        minWidth: 52,
                        cursor: 'default',
                      }}
                    >
                      <div>{ls.label}</div>
                      <div style={{ fontWeight: 400, fontSize: 10, marginTop: 1, opacity: 0.85 }}>{score}</div>
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ScoreTable({ scores }) {
  const sorted = [...scores].sort((a, b) => Number(b.demand_score) - Number(a.demand_score));
  if (!sorted.length) return <div className="muted">No data.</div>;
  return (
    <div className="grid-wrap">
      <table className="grid">
        <thead>
          <tr>
            <th>Site</th><th>Equipment Type</th>
            <th className="num">Score</th><th>Level</th><th>Recommendation</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((s) => {
            const ls = LEVEL_STYLE[s.demand_level];
            return (
              <tr key={s.demand_id}>
                <td className="data">{s.site_name}</td>
                <td>{s.equipment_type}</td>
                <td className="num data">{Number(s.demand_score).toFixed(3)}</td>
                <td>
                  <span style={{ background: ls.background, color: ls.color, fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 3 }}>
                    {ls.label}
                  </span>
                </td>
                <td className="muted" style={{ fontSize: 12 }}>{RECOMMENDATION(Number(s.demand_score))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function DealerForecast() {
  const forecast = usePoll('/api/forecast/demand', 60000);
  const [running, setRunning] = useState(false);
  const [runMsg, setRunMsg] = useState(null);
  const [runErr, setRunErr] = useState(null);

  const scores = forecast.data || [];
  const highCount = scores.filter((s) => s.demand_level === 'high').length;
  const medCount = scores.filter((s) => s.demand_level === 'medium').length;
  const topMonth = scores[0]?.month || null;

  const runForecast = async () => {
    setRunning(true);
    setRunMsg(null);
    setRunErr(null);
    try {
      const res = await get('/api/forecast/run');
      setRunMsg(res.message);
      forecast.data; // trigger re-fetch by bumping usePoll (force by reloading)
      window.location.reload();
    } catch (e) {
      setRunErr(e.message);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="page">
      {/* KPI + run button */}
      <div className="section">
        <div className="section__head">
          <span className="section__title">Demand Forecast</span>
          {topMonth && <span className="ts-badge">Forecast period: {String(topMonth).slice(0, 7)}</span>}
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div className="kpi-row kpi-row--3" style={{ flex: 1 }}>
            <div className="kpi-card">
              <div className="kpi-card__val kpi-card__val--yellow">{highCount}</div>
              <div className="kpi-card__name">High Demand Sites</div>
              <div className="kpi-card__sub">Score ≥ 2.0 (pre-position now)</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-card__val kpi-card__val--warn">{medCount}</div>
              <div className="kpi-card__name">Medium Demand Sites</div>
              <div className="kpi-card__sub">Score 1.5–2.0 (monitor closely)</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-card__val">{scores.length}</div>
              <div className="kpi-card__name">Pairs Scored</div>
              <div className="kpi-card__sub">Unique (type, site) combinations</div>
            </div>
          </div>
          <div style={{ paddingTop: 12 }}>
            <button className="btn btn--yellow" onClick={runForecast} disabled={running} style={{ whiteSpace: 'nowrap' }}>
              {running ? 'Running…' : 'Re-run Forecast'}
            </button>
            {runMsg && <div style={{ marginTop: 6, fontSize: 12, color: 'var(--status-good)' }}>{runMsg}</div>}
            {runErr && <div className="err" style={{ marginTop: 6, fontSize: 12 }}>{runErr}</div>}
          </div>
        </div>
      </div>

      {/* Heatmap grid */}
      <div className="section">
        <div className="section__head"><span className="section__title">Demand Heatmap (Top 8 Sites)</span></div>
        <div className="panel" style={{ padding: '16px 12px' }}>
          {forecast.loading ? (
            <div className="muted">Loading…</div>
          ) : (
            <>
              <div style={{ display: 'flex', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
                {Object.entries(LEVEL_STYLE).map(([k, ls]) => (
                  <span key={k} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11 }}>
                    <span style={{ display: 'inline-block', width: 14, height: 14, borderRadius: 2, background: ls.background }} />
                    <span className="muted">{ls.label === '—' ? 'Very Low' : ls.label}</span>
                  </span>
                ))}
              </div>
              <HeatmapGrid scores={scores} />
            </>
          )}
        </div>
      </div>

      {/* Detailed table */}
      <div className="section">
        <div className="section__head"><span className="section__title">All Scored Pairs</span></div>
        <ScoreTable scores={scores} />
      </div>
    </div>
  );
}
