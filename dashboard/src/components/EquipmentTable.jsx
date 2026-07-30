import { useState } from 'react';
import { num, STATUS_DOT } from '../api.js';

// Dense, sortable fleet grid. Plain JS sort on header click, no library.
const COLS = [
  { key: 'equipment_id', label: 'ID', num: false },
  { key: 'type', label: 'Type', num: false },
  { key: 'status', label: 'Status', num: false },
  { key: 'site_id', label: 'Site', num: false },
  { key: 'engine_per_day', label: 'Engine Hrs/Day', num: true },
  { key: 'idle_per_day', label: 'Idle Hrs/Day', num: true },
  { key: 'utilization_yield', label: 'Util %', num: true },
];

export default function EquipmentTable({ rows = [] }) {
  const [sort, setSort] = useState({ key: 'equipment_id', dir: 1 });

  const sorted = [...rows].sort((a, b) => {
    const col = COLS.find((c) => c.key === sort.key);
    let av = a[sort.key], bv = b[sort.key];
    if (col?.num) { av = Number(av) || 0; bv = Number(bv) || 0; return (av - bv) * sort.dir; }
    av = (av ?? '').toString(); bv = (bv ?? '').toString();
    return av.localeCompare(bv) * sort.dir;
  });

  const onSort = (key) =>
    setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: 1 }));
  const arrow = (key) => (sort.key === key ? (sort.dir === 1 ? ' ▲' : ' ▼') : '');

  return (
    <div className="grid-wrap">
      <table className="grid">
        <thead>
          <tr>
            {COLS.map((c) => (
              <th key={c.key} onClick={() => onSort(c.key)} className={c.num ? 'num' : ''}>
                {c.label}{arrow(c.key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.equipment_id}>
              <td className="data">{r.equipment_id}</td>
              <td>{r.type}</td>
              <td>
                <span className={`dot dot--${STATUS_DOT[r.status] || 'idle'}`} />{' '}
                <span className="label" style={{ color: 'var(--cat-off-white)' }}>{r.status}</span>
              </td>
              <td className="data">{r.site_id || <span className="muted">—</span>}</td>
              <td className="num">{r.engine_per_day != null ? num(r.engine_per_day, 2) : '—'}</td>
              <td className="num">{r.idle_per_day != null ? num(r.idle_per_day, 2) : '—'}</td>
              <td className="num">{num(r.utilization_yield, 1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
