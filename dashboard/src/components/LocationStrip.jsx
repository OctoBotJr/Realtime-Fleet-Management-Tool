// Shared spatial view — NO real maps API (out of scope). Normalizes lat/long
// into a 2D box via simple linear scaling (not a real projection). Equipment
// plotted as status-colored dots; sites as hollow markers with labels.
const STATUS_FILL = { available: '#3D8B5F', rented: '#D97706', maintenance: '#C0392B' };

export default function LocationStrip({ equipment = [], sites = [] }) {
  const pts = [
    ...equipment.map((e) => ({ lat: +e.current_latitude, lng: +e.current_longitude })),
    ...sites.map((s) => ({ lat: +s.latitude, lng: +s.longitude })),
  ].filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));

  if (!pts.length) return <div className="panel__body muted">No location data.</div>;

  const W = 100, H = 46, pad = 4;
  const lats = pts.map((p) => p.lat), lngs = pts.map((p) => p.lng);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const sx = (lng) => pad + ((lng - minLng) / (maxLng - minLng || 1)) * (W - 2 * pad);
  // invert Y so north is up
  const sy = (lat) => pad + (1 - (lat - minLat) / (maxLat - minLat || 1)) * (H - 2 * pad);

  return (
    <div className="panel__body">
      <svg className="scatter" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet"
           style={{ height: 240 }}>
        {/* faint grid */}
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={'v' + f} x1={pad + f * (W - 2 * pad)} y1={pad} x2={pad + f * (W - 2 * pad)} y2={H - pad}
                stroke="#3a322f" strokeWidth="0.2" />
        ))}
        {[0.33, 0.66].map((f) => (
          <line key={'h' + f} x1={pad} y1={pad + f * (H - 2 * pad)} x2={W - pad} y2={pad + f * (H - 2 * pad)}
                stroke="#3a322f" strokeWidth="0.2" />
        ))}
        {/* sites */}
        {sites.map((s) => (
          <g key={s.site_id}>
            <rect x={sx(+s.longitude) - 0.9} y={sy(+s.latitude) - 0.9} width="1.8" height="1.8"
                  fill="none" stroke="#FFCD11" strokeWidth="0.35" />
            <text x={sx(+s.longitude) + 1.4} y={sy(+s.latitude) + 0.8} fontSize="1.6"
                  fill="#A8A5A0" fontFamily="IBM Plex Mono, monospace">{s.site_id}</text>
          </g>
        ))}
        {/* equipment */}
        {equipment.map((e) => {
          const lat = +e.current_latitude, lng = +e.current_longitude;
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
          return (
            <circle key={e.equipment_id} cx={sx(lng)} cy={sy(lat)} r="0.7"
                    fill={STATUS_FILL[e.status] || '#4A4A48'} opacity="0.9" />
          );
        })}
      </svg>
      <div className="chips" style={{ marginTop: 10 }}>
        <span className="label"><span className="dot dot--good" /> Available</span>
        <span className="label"><span className="dot dot--warning" /> Rented</span>
        <span className="label"><span className="dot dot--critical" /> Maintenance</span>
        <span className="label" style={{ color: 'var(--cat-yellow)' }}>□ Site</span>
      </div>
    </div>
  );
}
