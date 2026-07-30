import { useState, useMemo } from 'react';

// Generic sortable, configurable table.
// columns: [{ key, label, numeric?, render? }]
// rows: raw data array — rendered per column key or via render(val, row)
export default function DataTable({ columns, rows, rowClass, maxHeight = 480 }) {
  const [sort, setSort] = useState({ key: columns[0]?.key, dir: 1 });

  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sort.key);
    return [...rows].sort((a, b) => {
      let av = a[sort.key], bv = b[sort.key];
      if (col?.numeric) { av = Number(av) || 0; bv = Number(bv) || 0; return (av - bv) * sort.dir; }
      av = (av ?? '').toString(); bv = (bv ?? '').toString();
      return av.localeCompare(bv) * sort.dir;
    });
  }, [rows, sort, columns]);

  const onSort = (key) => setSort((s) => s.key === key ? { key, dir: -s.dir } : { key, dir: 1 });
  const arrow = (key) => sort.key === key ? (sort.dir === 1 ? ' ▲' : ' ▼') : '';

  return (
    <div className="grid-wrap" style={maxHeight ? { maxHeight } : {}}>
      <table className="grid">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={c.numeric ? 'num' : ''} onClick={() => onSort(c.key)}>
                {c.label}{arrow(c.key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, i) => (
            <tr key={row.id ?? row.equipment_id ?? row.rental_id ?? i} className={rowClass?.(row) || ''}>
              {columns.map((c) => (
                <td key={c.key} className={c.numeric ? 'num' : ''}>
                  {c.render ? c.render(row[c.key], row) : (row[c.key] ?? <span className="muted">—</span>)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <div className="panel__body muted" style={{ padding: '12px 14px' }}>No data.</div>}
    </div>
  );
}
