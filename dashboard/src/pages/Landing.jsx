import { useNavigate } from 'react-router-dom';

export default function Landing() {
  const nav = useNavigate();
  return (
    <div className="landing">
      <div className="landing__hex-wrap">
        <div className="landing__hex" aria-hidden="true" />
      </div>
      <div style={{ textAlign: 'center' }}>
        <h1 className="landing__title">AssetPulse</h1>
        <div className="landing__sub">Industrial Fleet Telemetry</div>
      </div>
      <div className="landing__roles">
        <button className="rolebtn" onClick={() => nav('/dealer')}>
          <div className="rolebtn__k">Dealer / Fleet Owner</div>
          <div className="rolebtn__d">
            Utilization, profitability, active alerts, diagnostics and full fleet overview.
          </div>
        </button>
        <button className="rolebtn" onClick={() => nav('/client')}>
          <div className="rolebtn__k">Client / Renter</div>
          <div className="rolebtn__d">
            Your deployed equipment, cost per work hour, idle cost, and upcoming returns.
          </div>
        </button>
      </div>
      <div className="landing__footer">AssetPulse v0.1 — Caterpillar Hackathon 2025</div>
    </div>
  );
}
