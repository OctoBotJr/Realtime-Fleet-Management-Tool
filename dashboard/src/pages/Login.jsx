import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { post, setAuth } from '../api.js';

const DEMO_CREDS = [
  { label: 'Dealer / Fleet Owner', email: 'dealer@assetpulse.com', password: 'cat1234', role: 'dealer', path: '/dealer' },
  { label: 'Client / Renter', email: 'client@assetpulse.com', password: 'cat1234', role: 'client', path: '/client' },
];

export default function Login() {
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const login = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await post('/api/auth/login', { email, password });
      setAuth(data.token, data.role);
      nav(data.role === 'dealer' ? '/dealer' : '/client');
    } catch (_) {
      setError('Invalid email or password.');
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = async (cred) => {
    setLoading(true);
    setError('');
    try {
      const data = await post('/api/auth/login', { email: cred.email, password: cred.password });
      setAuth(data.token, data.role);
      nav(cred.path);
    } catch (_) {
      setError('Login failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        {/* Header */}
        <div className="login-card__header">
          <div className="login-hex" aria-hidden="true" />
          <div>
            <div className="login-card__title">AssetPulse</div>
            <div className="login-card__sub">Industrial Fleet Telemetry</div>
          </div>
        </div>

        {/* Form */}
        <form className="login-form" onSubmit={login}>
          <div className="login-form__field">
            <label className="lbl">Email</label>
            <input
              className="login-input"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@assetpulse.com"
              autoComplete="username"
              required
            />
          </div>
          <div className="login-form__field">
            <label className="lbl">Password</label>
            <input
              className="login-input"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
              required
            />
          </div>
          {error && <div className="err" style={{ padding: '6px 10px', borderRadius: 3, fontSize: 13 }}>{error}</div>}
          <button className="btn btn--yellow login-submit" type="submit" disabled={loading}>
            {loading ? 'Signing in…' : 'Sign In'}
          </button>
        </form>

        {/* Quick-login demo cards */}
        <div className="login-demo">
          <div className="lbl" style={{ marginBottom: 10 }}>Demo accounts — click to sign in instantly</div>
          <div style={{ display: 'flex', gap: 10, flexDirection: 'column' }}>
            {DEMO_CREDS.map((c) => (
              <button key={c.role} className="login-demo-card" onClick={() => quickLogin(c)} disabled={loading}>
                <div style={{ fontWeight: 700, fontSize: 13 }}>{c.label}</div>
                <div className="data" style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{c.email} / {c.password}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="login-card__footer">AssetPulse v0.1 — Caterpillar Hackathon 2025</div>
      </div>
    </div>
  );
}
