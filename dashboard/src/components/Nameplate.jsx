import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { fmtTime, clearAuth, getRole, getName } from '../api.js';

export default function Nameplate({ lastUpdated }) {
  const loc = useLocation();
  const nav = useNavigate();
  const isDealer = loc.pathname.startsWith('/dealer');
  const isClient = loc.pathname.startsWith('/client');
  const role = getRole();
  const name = getName();

  const logout = () => { clearAuth(); nav('/login'); };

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
            to="/overview"
            className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            style={({ isActive }) => isActive ? {} : { color: 'var(--cat-yellow)', opacity: 0.8 }}
          >
            Overview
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

        </nav>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginLeft: 14 }}>
        {lastUpdated && (
          <span className="ts-badge">Updated {fmtTime(lastUpdated)}</span>
        )}
        {name && (
          <span style={{ fontSize: 12, color: 'var(--cat-off-white)', fontFamily: 'var(--font-label)' }}>
            {name}
          </span>
        )}
        {role && (
          <span className={`role-badge role-badge--${role}`}>
            {role === 'dealer' ? 'Fleet Owner' : 'Client'}
          </span>
        )}
        <button className="btn btn--ghost" style={{ padding: '4px 12px', fontSize: 11 }} onClick={logout}>
          Sign Out
        </button>
      </div>
    </header>
  );
}
