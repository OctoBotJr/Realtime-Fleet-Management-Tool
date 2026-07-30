import { NavLink, Link, useLocation } from 'react-router-dom';
import { fmtTime } from '../api.js';

export default function Nameplate({ lastUpdated }) {
  const loc = useLocation();
  const isDealer = loc.pathname.startsWith('/dealer');
  const isClient = loc.pathname.startsWith('/client');

  return (
    <header className="nameplate">
      <div className="nameplate__hex" aria-hidden="true" />
      <div className="nameplate__brand">
        <div className="nameplate__title">AssetPulse</div>
        <div className="nameplate__sub">Fleet Telemetry &middot; Cat Regional</div>
      </div>
      <div className="nameplate__spacer" />

      {(isDealer || isClient) && (
        <nav className="nameplate__nav" aria-label="primary">
          <NavLink
            to={isDealer ? '/dealer' : '/client'}
            end
            className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
          >
            Dashboard
          </NavLink>
          <NavLink
            to={isDealer ? '/dealer/financials' : '/client/financials'}
            className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
          >
            Financials
          </NavLink>

          {isDealer && (
            <>
              <NavLink
                to="/dealer/forecast"
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
              >
                Demand Forecast
              </NavLink>
              <NavLink
                to="/dealer/queue"
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
              >
                Queue
              </NavLink>
            </>
          )}

          <div className="nav-divider" aria-hidden="true" />
          <Link to="/" className="nav-switch">
            Switch to {isDealer ? 'Client' : 'Dealer'} View
          </Link>
        </nav>
      )}

      {lastUpdated && (
        <span className="ts-badge" style={{ marginLeft: 14 }}>
          Updated {fmtTime(lastUpdated)}
        </span>
      )}
    </header>
  );
}
