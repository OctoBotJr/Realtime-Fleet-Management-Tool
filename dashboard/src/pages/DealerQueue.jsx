import { useState, useMemo } from 'react';
import { usePoll, patch, fmtDate } from '../api.js';

const STATUS_STYLE = {
  queued:   { color: 'var(--status-warning)',  label: 'Waiting' },
  approved: { color: 'var(--status-good)',     label: 'Approved' },
  denied:   { color: 'var(--status-critical)', label: 'Denied' },
};

const STATUS_FILTERS = ['All', 'Waiting', 'Approved', 'Denied'];
const DB_STATUS = { Waiting: 'queued', Approved: 'approved', Denied: 'denied' };

function RequestRow({ req, onAction }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const ss = STATUS_STYLE[req.status] || STATUS_STYLE.queued;

  const act = async (status) => {
    setBusy(true);
    setErr(null);
    try {
      await patch(`/api/requests/${req.request_id}/status`, { status });
      onAction();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <tr>
      <td className="data">{req.request_id}</td>
      <td>{req.client_name || `Client #${req.lessee_id}`}</td>
      <td>{req.equipment_type}</td>
      <td className="data">{req.site_name || <span className="muted">—</span>}</td>
      <td className="data">{fmtDate(String(req.requested_at).slice(0, 10))}</td>
      <td>
        <span style={{ color: ss.color, fontWeight: 700, fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          {ss.label}
        </span>
        {err && <span className="err" style={{ fontSize: 11, marginLeft: 6 }}>{err}</span>}
      </td>
      <td>
        {req.status === 'queued' && (
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="btn btn--yellow" style={{ padding: '4px 12px', fontSize: 11 }} onClick={() => act('approved')} disabled={busy}>
              Approve
            </button>
            <button className="btn btn--ghost" style={{ padding: '4px 12px', fontSize: 11 }} onClick={() => act('denied')} disabled={busy}>
              Deny
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}

export default function DealerQueue() {
  // bump ?_v= to force usePoll refetch after action
  const [v, setV] = useState(0);
  const requests = usePoll(`/api/requests/all?_v=${v}`, 15000);
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');

  const all = requests.data || [];

  const filtered = useMemo(() => all.filter((r) => {
    if (statusFilter !== 'All') {
      if (r.status !== DB_STATUS[statusFilter]) return false;
    }
    if (search) {
      const q = search.toLowerCase();
      if (!r.client_name?.toLowerCase().includes(q) &&
          !r.equipment_type?.toLowerCase().includes(q)) return false;
    }
    return true;
  }), [all, statusFilter, search]);

  const counts = { queued: 0, approved: 0, denied: 0 };
  all.forEach((r) => { counts[r.status] = (counts[r.status] || 0) + 1; });

  return (
    <div className="page">
      <div className="section">
        <div className="section__head">
          <span className="section__title">Equipment Requests</span>
          <span className="ts-badge">{all.length} total</span>
        </div>

        <div className="chips" style={{ marginBottom: 16 }}>
          <div className="chip">
            <span className="dot dot--warning" />
            <span className="chip__count data">{counts.queued || 0}</span>
            <span className="label">Pending</span>
          </div>
          <div className="chip">
            <span className="dot dot--good" />
            <span className="chip__count data">{counts.approved || 0}</span>
            <span className="label">Approved</span>
          </div>
          <div className="chip">
            <span className="dot dot--critical" />
            <span className="chip__count data">{counts.denied || 0}</span>
            <span className="label">Denied</span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            className="picker"
            placeholder="Search client or type…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ flex: 1, minWidth: 160 }}
          />
          <div style={{ display: 'flex', gap: 6 }}>
            {STATUS_FILTERS.map((s) => (
              <button
                key={s}
                className={`btn ${statusFilter === s ? 'btn--yellow' : 'btn--ghost'}`}
                style={{ padding: '4px 12px', fontSize: 11 }}
                onClick={() => setStatusFilter(s)}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {requests.error && <div className="err">API error: {requests.error}</div>}
        {requests.loading && <div className="muted">Loading…</div>}

        {!requests.loading && (
          filtered.length === 0 ? (
            <div className="panel__body muted">No requests match current filter.</div>
          ) : (
            <div className="grid-wrap">
              <table className="grid">
                <thead>
                  <tr>
                    <th>#</th><th>Client</th><th>Equipment Type</th>
                    <th>Site</th><th>Requested</th><th>Status</th><th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => (
                    <RequestRow key={r.request_id} req={r} onAction={() => setV((x) => x + 1)} />
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>
    </div>
  );
}
