import { useState, useEffect } from 'react';
import { post, get } from '../api.js';

const EQUIP_TYPES = ['Excavator', 'Bulldozer', 'Crane', 'Grader', 'Loader', 'Compactor'];

export default function RequestModal({ lesseeId, onClose, onSubmit }) {
  const [form, setForm] = useState({ equipment_type: '', site_id: '' });
  const [sites, setSites] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  useEffect(() => {
    get('/api/sites')
      .then((all) => setSites(all.filter((s) => s.lessee_id === lesseeId)))
      .catch(() => setSites([]));
  }, [lesseeId]);

  const submit = async (e) => {
    e.preventDefault();
    if (!form.equipment_type) { setErr('Select an equipment type.'); return; }
    setBusy(true);
    setErr(null);
    try {
      await post('/api/requests', {
        lessee_id: lesseeId,
        equipment_type: form.equipment_type,
        site_id: form.site_id || null,
      });
      onSubmit();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000,
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="panel" style={{ width: 420, padding: '24px 28px' }}>
        <div style={{ marginBottom: 18 }}>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 700, marginBottom: 4 }}>
            Request Equipment
          </div>
          <div className="muted" style={{ fontSize: 13 }}>
            Submit a rental request to the dealer.
          </div>
        </div>

        <form onSubmit={submit}>
          <div style={{ marginBottom: 14 }}>
            <label className="label" style={{ display: 'block', marginBottom: 5 }}>Equipment Type</label>
            <select
              className="picker"
              style={{ width: '100%' }}
              value={form.equipment_type}
              onChange={(e) => setForm((f) => ({ ...f, equipment_type: e.target.value }))}
            >
              <option value="">Select type…</option>
              {EQUIP_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>

          <div style={{ marginBottom: 20 }}>
            <label className="label" style={{ display: 'block', marginBottom: 5 }}>
              Deployment Site <span className="muted">(optional)</span>
            </label>
            <select
              className="picker"
              style={{ width: '100%' }}
              value={form.site_id}
              onChange={(e) => setForm((f) => ({ ...f, site_id: e.target.value }))}
            >
              <option value="">No preference</option>
              {sites.map((s) => <option key={s.site_id} value={s.site_id}>{s.name}</option>)}
            </select>
          </div>

          {err && <div className="err" style={{ marginBottom: 12, fontSize: 13 }}>{err}</div>}

          <div style={{ display: 'flex', gap: 10 }}>
            <button type="submit" className="btn btn--yellow" style={{ flex: 1 }} disabled={busy}>
              {busy ? 'Submitting…' : 'Submit Request'}
            </button>
            <button type="button" className="btn btn--ghost" style={{ flex: 1 }} onClick={onClose} disabled={busy}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
