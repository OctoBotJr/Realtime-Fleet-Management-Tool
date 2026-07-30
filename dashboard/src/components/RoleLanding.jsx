// UI-only role switch (no auth, no backend call, no storage) — just sets
// local state in App and routes to the chosen dashboard.
export default function RoleLanding({ onPick }) {
  return (
    <div className="landing">
      <div className="landing__badge" aria-hidden="true" />
      <div style={{ textAlign: 'center' }}>
        <h1 className="landing__title">AssetPulse</h1>
        <div className="landing__sub">Industrial Fleet Telemetry</div>
      </div>
      <div className="landing__roles">
        <button className="rolebtn" onClick={() => onPick('Lessor')}>
          <div className="rolebtn__k">Lessor</div>
          <div className="rolebtn__d">Fleet owner — utilization, profitability, anomalies & faults across the fleet.</div>
        </button>
        <button className="rolebtn" onClick={() => onPick('Lessee')}>
          <div className="rolebtn__k">Lessee</div>
          <div className="rolebtn__d">Renter — active rentals, cost per productive hour, idle spend.</div>
        </button>
      </div>
      <div className="label">Demo — role selection only, no login</div>
    </div>
  );
}
