import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { post, setAuth } from '../api.js';

const DEMO_CREDS = [
  { label: 'Dealer / Fleet Owner', email: 'dealer@assetpulse.com', password: 'cat1234', role: 'dealer' },
  { label: 'Client / Renter',      email: 'client@assetpulse.com', password: 'cat1234', role: 'client' },
];

export default function Login() {
  const nav = useNavigate();
  const [mode, setMode] = useState('login'); // 'login' | 'signup'

  // shared fields
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  // signup-only fields
  const [name, setName]         = useState('');
  const [role, setRole]         = useState('client');
  const [confirm, setConfirm]   = useState('');

  const [error, setError]   = useState('');
  const [loading, setLoading] = useState(false);

  const reset = () => { setEmail(''); setPassword(''); setName(''); setConfirm(''); setError(''); setRole('client'); };

  const switchMode = (m) => { setMode(m); reset(); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (mode === 'signup') {
      if (password !== confirm) { setError('Passwords do not match.'); return; }
      if (password.length < 6)  { setError('Password must be at least 6 characters.'); return; }
    }

    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/signup';
      const body = mode === 'login'
        ? { email, password }
        : { email, password, role, name: name.trim() };

      const data = await post(endpoint, body);
      setAuth(data.token, data.role, data.name || '');
      nav(data.role === 'dealer' ? '/dealer' : '/client');
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const quickLogin = async (cred) => {
    setLoading(true); setError('');
    try {
      const data = await post('/api/auth/login', { email: cred.email, password: cred.password });
      setAuth(data.token, data.role, data.name || '');
      nav(data.role === 'dealer' ? '/dealer' : '/client');
    } catch (_) { setError('Quick login failed.'); }
    finally { setLoading(false); }
  };

  return (
    <div className="login-page">
      <div className="login-card">

        {/* ── Header ── */}
        <div className="login-card__header">
          <div className="login-hex" aria-hidden="true" />
          <div>
            <div className="login-card__title">AssetPulse</div>
            <div className="login-card__sub">Fleet Telemetry · Cat Regional</div>
          </div>
        </div>

        {/* ── Mode toggle ── */}
        <div style={{ display: 'flex', borderBottom: '1px solid var(--cat-steel)', marginBottom: 22 }}>
          {['login', 'signup'].map((m) => (
            <button
              key={m}
              onClick={() => switchMode(m)}
              style={{
                flex: 1, background: 'none', border: 'none', cursor: 'pointer',
                padding: '9px 0', fontFamily: 'var(--font-label)', fontSize: 12,
                fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.09em',
                color: mode === m ? 'var(--cat-yellow)' : 'var(--muted)',
                borderBottom: `2px solid ${mode === m ? 'var(--cat-yellow)' : 'transparent'}`,
                marginBottom: -1, transition: 'color 0.15s, border-color 0.15s',
              }}
            >
              {m === 'login' ? 'Sign In' : 'Create Account'}
            </button>
          ))}
        </div>

        {/* ── Form ── */}
        <form className="login-form" onSubmit={handleSubmit}>

          {mode === 'signup' && (
            <div className="login-form__field">
              <label className="lbl">Full Name</label>
              <input className="login-input" type="text" value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name" autoComplete="name" />
            </div>
          )}

          <div className="login-form__field">
            <label className="lbl">Email</label>
            <input className="login-input" type="email" value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@example.com" autoComplete="username" required />
          </div>

          <div className="login-form__field">
            <label className="lbl">Password</label>
            <input className="login-input" type="password" value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'signup' ? 'Min. 6 characters' : '••••••••'}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required />
          </div>

          {mode === 'signup' && (
            <>
              <div className="login-form__field">
                <label className="lbl">Confirm Password</label>
                <input className="login-input" type="password" value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="Repeat password" autoComplete="new-password" required />
              </div>

              <div className="login-form__field">
                <label className="lbl">Role</label>
                <div style={{ display: 'flex', gap: 10 }}>
                  {[
                    { value: 'dealer', label: 'Dealer / Fleet Owner' },
                    { value: 'client', label: 'Client / Renter' },
                  ].map((r) => (
                    <label key={r.value} style={{
                      flex: 1, display: 'flex', alignItems: 'center', gap: 8,
                      background: role === r.value ? 'rgba(255,205,17,0.1)' : 'var(--cat-black)',
                      border: `1px solid ${role === r.value ? 'var(--cat-yellow)' : 'var(--cat-steel)'}`,
                      borderRadius: 3, padding: '9px 12px', cursor: 'pointer',
                      fontFamily: 'var(--font-label)', fontSize: 12, transition: 'all 0.12s',
                    }}>
                      <input type="radio" name="role" value={r.value}
                        checked={role === r.value}
                        onChange={() => setRole(r.value)}
                        style={{ accentColor: 'var(--cat-yellow)' }} />
                      {r.label}
                    </label>
                  ))}
                </div>
              </div>
            </>
          )}

          {error && (
            <div style={{
              background: 'rgba(192,57,43,0.12)', border: '1px solid var(--status-critical)',
              borderRadius: 3, padding: '8px 12px', fontSize: 12,
              color: 'var(--status-critical)', fontFamily: 'var(--font-label)',
            }}>
              {error}
            </div>
          )}

          <button className="btn btn--yellow login-submit" type="submit" disabled={loading}>
            {loading
              ? (mode === 'login' ? 'Signing in…' : 'Creating account…')
              : (mode === 'login' ? 'Sign In' : 'Create Account')}
          </button>
        </form>

        {/* ── Demo accounts (login mode only) ── */}
        {mode === 'login' && (
          <div className="login-demo">
            <div className="lbl" style={{ marginBottom: 10 }}>Demo accounts — click to sign in instantly</div>
            <div style={{ display: 'flex', gap: 8 }}>
              {DEMO_CREDS.map((c) => (
                <button key={c.role} className="login-demo-card" onClick={() => quickLogin(c)} disabled={loading}
                  style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 12 }}>{c.label}</div>
                  <div className="data" style={{ fontSize: 10, color: 'var(--muted)', marginTop: 3 }}>
                    {c.email}
                  </div>
                  <div className="data" style={{ fontSize: 10, color: 'var(--muted)' }}>
                    pw: {c.password}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {mode === 'signup' && (
          <div style={{ marginTop: 18, textAlign: 'center', fontSize: 12, color: 'var(--muted)' }}>
            Already have an account?{' '}
            <button onClick={() => switchMode('login')}
              style={{ background: 'none', border: 'none', color: 'var(--cat-yellow)', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>
              Sign in
            </button>
          </div>
        )}

        <div className="login-card__footer">AssetPulse v0.1 — Caterpillar Hackathon 2025</div>
      </div>
    </div>
  );
}
