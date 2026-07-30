export default function FaultPanel({ faults = [] }) {
  if (!faults.length)
    return <div className="panel__body muted">No unnotified fault events.</div>;
  return (
    <div className="list">
      {faults.map((f) => (
        <div className="list__row" key={f.fault_id}>
          <span className="dot dot--critical" />
          <span className="list__id">{f.equipment_id}</span>
          <div className="list__main">
            <div className="list__meta" style={{ color: 'var(--cat-off-white)' }}>{f.description}</div>
            <div className="list__meta">
              CID {f.cid} · FMI {f.fmi} · {f.eid}
            </div>
          </div>
          <span className="badge">FAULT</span>
        </div>
      ))}
    </div>
  );
}
