// Reusable client-side filter bar.
// filters: [{ key, label, options: ['All', ...] }]
// values: { key: value }
// onChange: (key, value) => void
// search: { value, onChange, placeholder }
export default function FilterBar({ filters = [], values = {}, onChange, search }) {
  return (
    <div className="filter-bar">
      {search && (
        <>
          <span className="filter-bar__label">Search</span>
          <input
            type="text"
            placeholder={search.placeholder || 'Equipment ID…'}
            value={search.value}
            onChange={(e) => search.onChange(e.target.value)}
          />
        </>
      )}
      {filters.map((f) => (
        <span key={f.key} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span className="filter-bar__label">{f.label}</span>
          <select
            className="picker"
            value={values[f.key] || 'All'}
            onChange={(e) => onChange(f.key, e.target.value)}
          >
            {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </span>
      ))}
    </div>
  );
}
