import { useEffect, useState } from 'react';

const BASE = 'http://localhost:4000';

// ---- JWT token storage -------------------------------------------------------
export const getToken = () => localStorage.getItem('ap_token');
export const getRole = () => localStorage.getItem('ap_role');
export const getName = () => localStorage.getItem('ap_name');
export const setAuth = (token, role, name = '') => {
  localStorage.setItem('ap_token', token);
  localStorage.setItem('ap_role', role);
  localStorage.setItem('ap_name', name);
};
export const clearAuth = () => {
  localStorage.removeItem('ap_token');
  localStorage.removeItem('ap_role');
  localStorage.removeItem('ap_name');
};

function authHeaders(extra = {}) {
  const token = getToken();
  return token ? { Authorization: `Bearer ${token}`, ...extra } : { ...extra };
}

export async function get(path) {
  const res = await fetch(BASE + path, { headers: authHeaders() });
  if (res.status === 401) { clearAuth(); window.location.href = '/login'; return; }
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
  return res.json();
}

// Polls `path` every `pollMs` ms. Returns { data, error, loading, lastUpdated }.
export function usePoll(path, pollMs = 30000) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      get(path)
        .then((d) => {
          if (!alive) return;
          setData(d);
          setError(null);
          setLastUpdated(new Date());
        })
        .catch((e) => { if (alive) setError(e.message); })
        .finally(() => { if (alive) setLoading(false); });
    load();
    const t = setInterval(load, pollMs);
    return () => { alive = false; clearInterval(t); };
  }, [path, pollMs]);

  return { data, error, loading, lastUpdated };
}

export const money = (n) =>
  '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
export const money2 = (n) =>
  '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const num = (n, d = 1) => Number(n || 0).toFixed(d);

async function checkResponse(res, path) {
  if (res.ok) return res.json();
  let msg;
  try { const j = await res.json(); msg = j.error || j.message || `${res.status}`; }
  catch (_) { msg = `${path} -> ${res.status}`; }
  if (res.status === 401) { clearAuth(); window.location.href = '/login'; }
  throw new Error(msg);
}

export async function post(path, body) {
  const res = await fetch(BASE + path, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  return checkResponse(res, path);
}

export async function patch(path, body) {
  const res = await fetch(BASE + path, {
    method: 'PATCH',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  });
  return checkResponse(res, path);
}

export const fmtTime = (d) => {
  if (!d) return '—';
  return d.toLocaleTimeString('en-AU', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
};

const DAY = 86400000;
const todayMid = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
export const daysRemaining = (iso) => {
  if (!iso) return null;
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return Math.round((new Date(y, m - 1, d) - todayMid()) / DAY);
};
export const fmtDate = (iso) => (iso ? String(iso).slice(0, 10) : '—');
