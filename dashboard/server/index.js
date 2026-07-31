import express from 'express';
import cors from 'cors';
import pg from 'pg';
import dotenv from 'dotenv';
import { exec } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, join, resolve } from 'path';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { haversineKm, computeNetBenefit } from './lib/reallocation_math.js';

const __dir = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(__dir, '../..');

dotenv.config({ path: new URL('../../.env', import.meta.url) });

const { Pool } = pg;
// Return DATE (OID 1082) as raw 'YYYY-MM-DD' string — prevents TZ shift in JSON.
pg.types.setTypeParser(1082, (v) => v);
const pool = new Pool({ max: 10, idleTimeoutMillis: 30000 });

const runPython = (script, args = [], timeoutMs = 60000) =>
  new Promise((resolve, reject) => {
    const scriptPath = join(PROJECT_ROOT, 'services', script);
    exec(
      `python3 "${scriptPath}" ${args.map((a) => `"${a}"`).join(' ')}`,
      { timeout: timeoutMs, cwd: PROJECT_ROOT },
      (err, stdout, stderr) => {
        if (err) reject(new Error(stderr || stdout || err.message));
        else resolve(stdout.trim());
      },
    );
  });

const app = express();
app.use(cors({ origin: 'http://localhost:5173' }));
app.use(express.json());
app.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

const q = (handler) => async (req, res) => {
  try { res.json(await handler(req)); }
  catch (e) {
    console.error(`${req.method} ${req.originalUrl} ->`, e.message);
    const status = e.message?.includes('429') ? 429
      : e.message?.includes('401') || e.message?.includes('403') ? 401
      : 500;
    res.status(status).json({ error: e.message });
  }
};

// ---- JWT auth -----------------------------------------------------------------
const JWT_SECRET = process.env.JWT_SECRET || 'assetpulse-cat-secret-2025';

// Demo seed accounts (plain-text fallback — always available regardless of DB state)
const DEMO_USERS = {
  'dealer@assetpulse.com': { password: 'cat1234', role: 'dealer', name: 'Demo Dealer' },
  'client@assetpulse.com': { password: 'cat1234', role: 'client', name: 'Demo Client' },
};

function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '8h' });
}

// POST /api/auth/signup
app.post('/api/auth/signup', async (req, res) => {
  const { email, password, role, name } = req.body || {};
  if (!email || !password || !role) return res.status(400).json({ error: 'email, password, and role are required' });
  if (!['dealer', 'client'].includes(role)) return res.status(400).json({ error: 'role must be dealer or client' });
  if (password.length < 6) return res.status(400).json({ error: 'password must be at least 6 characters' });
  if (DEMO_USERS[email]) return res.status(409).json({ error: 'Email already registered' });

  try {
    const existing = await pool.query('SELECT 1 FROM users WHERE email=$1', [email]);
    if (existing.rowCount) return res.status(409).json({ error: 'Email already registered' });

    const hash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      `INSERT INTO users (email, password_hash, role, name) VALUES ($1,$2,$3,$4) RETURNING user_id, email, role, name`,
      [email.toLowerCase().trim(), hash, role, (name || '').trim() || email.split('@')[0]],
    );
    const user = result.rows[0];
    const token = signToken({ email: user.email, role: user.role, name: user.name });
    res.status(201).json({ token, role: user.role, email: user.email, name: user.name });
  } catch (err) {
    console.error('signup error', err.message);
    res.status(500).json({ error: 'Signup failed. Please try again.' });
  }
});

// POST /api/auth/login
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'email and password required' });

  // Check demo accounts first (plain-text)
  const demo = DEMO_USERS[email];
  if (demo && demo.password === password) {
    const token = signToken({ email, role: demo.role, name: demo.name });
    return res.json({ token, role: demo.role, email, name: demo.name });
  }

  // Check DB users (bcrypt)
  try {
    const result = await pool.query(
      'SELECT email, password_hash, role, name FROM users WHERE email=$1',
      [email.toLowerCase().trim()],
    );
    if (!result.rowCount) return res.status(401).json({ error: 'Invalid email or password' });
    const user = result.rows[0];
    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) return res.status(401).json({ error: 'Invalid email or password' });
    const token = signToken({ email: user.email, role: user.role, name: user.name });
    return res.json({ token, role: user.role, email: user.email, name: user.name });
  } catch (err) {
    console.error('login error', err.message);
    res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

// Middleware: verify JWT if Authorization header present; attach req.user.
// Routes can call requireAuth() to enforce auth; for now all existing routes remain open.
function verifyToken(req) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return null;
  try { return jwt.verify(auth.slice(7), JWT_SECRET); } catch (_) { return null; }
}

function requireAuth(role) {
  return (req, res, next) => {
    const user = verifyToken(req);
    if (!user) return res.status(401).json({ error: 'Authentication required' });
    if (role && user.role !== role) return res.status(403).json({ error: 'Insufficient role' });
    req.user = user;
    next();
  };
}
// Attach user info (soft — no rejection) so handlers can inspect role if needed.
app.use((req, _res, next) => { req.user = verifyToken(req); next(); });

// ---- equipment ----------------------------------------------------------------
app.get('/api/equipment', q(async () => (await pool.query(
  `SELECT equipment_id, type, status, daily_rate, manufacturer_threshold_hrs,
          wear_cost_per_hr, current_latitude, current_longitude
     FROM equipment ORDER BY equipment_id`
)).rows));

app.get('/api/equipment/:id/telemetry', q(async (req) => (await pool.query(
  `SELECT date, engine_hrs, idle_hrs, fuel_burn_liters, latitude, longitude, updated_at
     FROM telemetry_daily WHERE equipment_id = $1 ORDER BY date DESC LIMIT 30`,
  [req.params.id]
)).rows));

// ---- rentals ------------------------------------------------------------------
app.get('/api/rentals', q(async (req) => {
  const { status } = req.query;
  const params = [];
  const where = status ? (params.push(status), `WHERE r.status = $1`) : '';
  return (await pool.query(
    `SELECT r.rental_id, r.equipment_id, e.type AS equipment_type, r.site_id,
            s.name AS site_name, r.operator_id, o.name AS operator_name,
            r.check_in_date, r.check_out_date, r.expected_return_date, r.rental_days, r.status
       FROM rentals r
       LEFT JOIN equipment e ON e.equipment_id = r.equipment_id
       LEFT JOIN sites s ON s.site_id = r.site_id
       LEFT JOIN operators o ON o.operator_id = r.operator_id
       ${where} ORDER BY r.check_in_date DESC`, params
  )).rows;
}));

// ---- anomalies ----------------------------------------------------------------
app.get('/api/anomalies', q(async (req) => {
  const params = [];
  const where = req.query.resolved !== undefined
    ? (params.push(req.query.resolved === 'true'), `WHERE a.resolved = $1`) : '';
  return (await pool.query(
    `SELECT a.anomaly_id, a.equipment_id, e.type AS equipment_type, a.anomaly_type,
            a.severity, a.detected_at, a.resolved, a.details
       FROM anomalies a LEFT JOIN equipment e ON e.equipment_id = a.equipment_id
       ${where} ORDER BY
         CASE a.severity WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
         a.detected_at DESC`, params
  )).rows;
}));

// ---- fault events -------------------------------------------------------------
app.get('/api/fault-events', q(async (req) => {
  const params = [];
  const where = req.query.notified !== undefined
    ? (params.push(req.query.notified === 'true'), `WHERE f.notified = $1`) : '';
  return (await pool.query(
    `SELECT f.fault_id, f.equipment_id, e.type AS equipment_type, f.cid, f.fmi,
            f.eid, f.description, f.occurred_at, f.notified
       FROM fault_events f LEFT JOIN equipment e ON e.equipment_id = f.equipment_id
       ${where} ORDER BY f.occurred_at DESC LIMIT 100`, params
  )).rows;
}));

// ---- sites / lessees ----------------------------------------------------------
app.get('/api/sites', q(async () => (await pool.query(
  `SELECT site_id, lessee_id, name, latitude, longitude FROM sites ORDER BY site_id`
)).rows));

app.get('/api/lessees', q(async () => (await pool.query(
  `SELECT lessee_id, company_name FROM lessees ORDER BY lessee_id`
)).rows));

// ---- financials: dealer summary (per asset) -----------------------------------
app.get('/api/financials/lessor', q(async () => (await pool.query(
  `WITH tel AS (
     SELECT equipment_id, SUM(engine_hrs) eng, SUM(idle_hrs) idle,
            COUNT(DISTINCT date) days
       FROM telemetry_daily GROUP BY equipment_id
   ), rent AS (
     SELECT equipment_id, SUM(rental_days) days FROM rentals GROUP BY equipment_id
   )
   SELECT e.equipment_id, e.type, e.status,
          e.daily_rate, e.wear_cost_per_hr, e.manufacturer_threshold_hrs,
          act.site_id,
          ROUND(COALESCE(tel.eng,0),1)  AS engine_hrs,
          ROUND(COALESCE(tel.idle,0),1) AS idle_hrs,
          ROUND(COALESCE(tel.eng,0) / NULLIF(tel.days,0), 2)  AS engine_per_day,
          ROUND(COALESCE(tel.idle,0) / NULLIF(tel.days,0), 2) AS idle_per_day,
          ROUND(e.daily_rate * COALESCE(rent.days,0), 2) AS revenue,
          ROUND(COALESCE(tel.eng,0) * e.wear_cost_per_hr, 2) AS wear_cost,
          ROUND(e.daily_rate * COALESCE(rent.days,0)
                - COALESCE(tel.eng,0) * e.wear_cost_per_hr, 2) AS net_profitability,
          CASE WHEN COALESCE(tel.eng,0) + COALESCE(tel.idle,0) = 0 THEN 0
               ELSE ROUND(tel.eng / (tel.eng + tel.idle) * 100, 1) END AS utilization_yield,
          ROUND(COALESCE(tel.idle,0)
                * (e.daily_rate / NULLIF(e.manufacturer_threshold_hrs,0)), 2) AS inefficiency_cost
     FROM equipment e
     LEFT JOIN tel  ON tel.equipment_id  = e.equipment_id
     LEFT JOIN rent ON rent.equipment_id = e.equipment_id
     LEFT JOIN LATERAL (
       SELECT site_id FROM rentals WHERE equipment_id = e.equipment_id AND status = 'active'
       ORDER BY check_in_date DESC LIMIT 1
     ) act ON true
     ORDER BY e.equipment_id`
)).rows));

// ---- financials: dealer details (revenue breakdown table) --------------------
app.get('/api/financials/lessor/details', q(async () => (await pool.query(
  `WITH tel AS (
     SELECT equipment_id, SUM(engine_hrs) eng, SUM(idle_hrs) idle
       FROM telemetry_daily GROUP BY equipment_id
   ),
   rent_agg AS (
     SELECT equipment_id, COALESCE(SUM(rental_days), 0) AS total_rental_days
       FROM rentals GROUP BY equipment_id
   ),
   active_r AS (
     SELECT DISTINCT ON (r.equipment_id)
            r.equipment_id, r.site_id, r.expected_return_date,
            GREATEST(0, r.expected_return_date::date - CURRENT_DATE) AS remaining_days,
            le.company_name AS client_name, le.lessee_id
       FROM rentals r
       LEFT JOIN sites s ON s.site_id = r.site_id
       LEFT JOIN lessees le ON le.lessee_id = s.lessee_id
      WHERE r.status = 'active'
      ORDER BY r.equipment_id, r.check_in_date DESC
   ),
   anom AS (
     SELECT DISTINCT ON (equipment_id) equipment_id, anomaly_type
       FROM anomalies WHERE resolved = false
      ORDER BY equipment_id,
               CASE severity WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
               detected_at DESC
   ),
   overwork AS (
     SELECT t.equipment_id,
            ROUND(SUM(GREATEST(0, t.engine_hrs - e.manufacturer_threshold_hrs))
                  * e.wear_cost_per_hr, 2) AS maint_risk
       FROM telemetry_daily t
       JOIN equipment e ON e.equipment_id = t.equipment_id
      WHERE t.engine_hrs > e.manufacturer_threshold_hrs
      GROUP BY t.equipment_id, e.wear_cost_per_hr
   )
   SELECT e.equipment_id, e.type, e.status, e.daily_rate,
          ar.client_name, ar.lessee_id, ar.remaining_days,
          sv.name AS site_name,
          COALESCE(ra.total_rental_days, 0)::int AS total_rental_days,
          ROUND(e.daily_rate * COALESCE(ra.total_rental_days, 0), 2) AS revenue_earned,
          CASE WHEN COALESCE(ra.total_rental_days, 0) = 0 THEN 0
               ELSE ROUND(COALESCE(tel.eng, 0)
                    / (ra.total_rental_days * NULLIF(e.manufacturer_threshold_hrs, 0)) * 100, 1)
          END AS utilization_yield,
          ROUND(e.daily_rate * COALESCE(ar.remaining_days, 0), 2) AS outstanding,
          COALESCE(ow.maint_risk, 0) AS maint_risk,
          CASE WHEN anom.anomaly_type = 'overworked' THEN 'Overworked'
               WHEN anom.anomaly_type = 'zombie_machine' THEN 'Inactive'
               WHEN anom.anomaly_type IS NOT NULL THEN 'Alert'
               ELSE 'OK'
          END AS health
     FROM equipment e
     LEFT JOIN tel     ON tel.equipment_id  = e.equipment_id
     LEFT JOIN rent_agg ra ON ra.equipment_id = e.equipment_id
     LEFT JOIN active_r ar ON ar.equipment_id = e.equipment_id
     LEFT JOIN sites sv ON sv.site_id = ar.site_id
     LEFT JOIN anom    ON anom.equipment_id = e.equipment_id
     LEFT JOIN overwork ow ON ow.equipment_id = e.equipment_id
     ORDER BY e.equipment_id`
)).rows));

// ---- financials: dealer revenue by equipment type (bar chart) ----------------
app.get('/api/financials/lessor/revenue-by-type', q(async () => (await pool.query(
  `SELECT e.type,
          ROUND(SUM(e.daily_rate * r.rental_days), 2) AS revenue,
          COUNT(DISTINCT e.equipment_id) AS unit_count
     FROM rentals r JOIN equipment e ON e.equipment_id = r.equipment_id
    GROUP BY e.type ORDER BY revenue DESC`
)).rows.map(r => ({ type: r.type, revenue: Number(r.revenue), unit_count: Number(r.unit_count) }))));

// ---- financials: lessee summary -----------------------------------------------
app.get('/api/financials/lessee/:lesseeId', q(async (req) => {
  const rows = (await pool.query(
    `WITH tel AS (
       SELECT rental_id, SUM(engine_hrs) eng, SUM(idle_hrs) idle
         FROM telemetry_daily GROUP BY rental_id
     )
     SELECT r.rental_id, r.equipment_id, e.type, r.site_id, s.name AS site_name,
            r.check_in_date, r.expected_return_date, r.rental_days,
            e.daily_rate, e.manufacturer_threshold_hrs,
            ROUND(COALESCE(tel.eng,0),1)  AS engine_hrs,
            ROUND(COALESCE(tel.idle,0),1) AS idle_hrs,
            ROUND(e.daily_rate * r.rental_days, 2) AS rental_cost,
            ROUND(COALESCE(tel.idle,0)
                  * (e.daily_rate / NULLIF(e.manufacturer_threshold_hrs,0)), 2) AS idle_spend
       FROM rentals r
       JOIN sites s ON s.site_id = r.site_id
       JOIN equipment e ON e.equipment_id = r.equipment_id
       LEFT JOIN tel ON tel.rental_id = r.rental_id
      WHERE r.status = 'active' AND s.lessee_id = $1
      ORDER BY r.expected_return_date`,
    [req.params.lesseeId]
  )).rows;
  const totalCost = rows.reduce((a, r) => a + Number(r.rental_cost), 0);
  const totalEngine = rows.reduce((a, r) => a + Number(r.engine_hrs), 0);
  const totalIdleSpend = rows.reduce((a, r) => a + Number(r.idle_spend), 0);
  return {
    lessee_id: Number(req.params.lesseeId),
    rentals: rows,
    total_rental_cost: Math.round(totalCost * 100) / 100,
    productive_hours: Math.round(totalEngine * 10) / 10,
    cost_per_productive_hour: totalEngine > 0 ? Math.round((totalCost / totalEngine) * 100) / 100 : 0,
    idle_spend: Math.round(totalIdleSpend * 100) / 100,
  };
}));

// ---- financials: lessee details (per-rental breakdown) -----------------------
app.get('/api/financials/lessee/:lesseeId/details', q(async (req) => {
  const rows = (await pool.query(
    `WITH tel AS (
       SELECT rental_id, SUM(engine_hrs) eng
         FROM telemetry_daily GROUP BY rental_id
     ),
     last7 AS (
       SELECT equipment_id,
              json_agg(engine_hrs ORDER BY date) AS spark
         FROM telemetry_daily
        WHERE date > CURRENT_DATE - 7
        GROUP BY equipment_id
     )
     SELECT r.rental_id, r.equipment_id, e.type, r.site_id, s.name AS site_name,
            r.check_in_date, r.check_out_date, r.expected_return_date, r.status, r.rental_days,
            e.daily_rate,
            CASE WHEN r.status = 'returned'
                 THEN r.rental_days
                 ELSE GREATEST(0, CURRENT_DATE - r.check_in_date::date)
            END AS days_used,
            ROUND(e.daily_rate * CASE WHEN r.status = 'returned'
                                      THEN r.rental_days
                                      ELSE GREATEST(0, CURRENT_DATE - r.check_in_date::date)
                                 END, 2) AS total_cost,
            ROUND(COALESCE(tel.eng, 0), 1) AS engine_hrs,
            CASE WHEN COALESCE(tel.eng, 0) = 0 THEN NULL
                 ELSE ROUND(
                   e.daily_rate *
                   CASE WHEN r.status = 'returned' THEN r.rental_days
                        ELSE GREATEST(0, CURRENT_DATE - r.check_in_date::date) END
                   / tel.eng, 2)
            END AS cost_per_work_hour,
            e.manufacturer_threshold_hrs,
            l7.spark AS last7_engine
       FROM rentals r
       JOIN equipment e ON e.equipment_id = r.equipment_id
       LEFT JOIN sites s ON s.site_id = r.site_id
       LEFT JOIN lessees le ON le.lessee_id = s.lessee_id
       LEFT JOIN tel ON tel.rental_id = r.rental_id
       LEFT JOIN last7 l7 ON l7.equipment_id = r.equipment_id
      WHERE s.lessee_id = $1
        AND r.check_in_date >= CURRENT_DATE - 180
      ORDER BY r.check_in_date DESC LIMIT 100`,
    [req.params.lesseeId]
  )).rows;

  // KPI aggregates for the top summary
  const active = rows.filter((r) => r.status === 'active');
  const overdue = active.filter((r) => {
    const d = r.expected_return_date;
    if (!d) return false;
    const [y, m, day] = d.split('-').map(Number);
    return new Date(y, m - 1, day) < new Date(new Date().setHours(0, 0, 0, 0));
  });
  const totalCost = rows.reduce((a, r) => a + Number(r.total_cost || 0), 0);
  const upcomingPayments = active.reduce((a, r) => {
    const d = r.expected_return_date;
    if (!d) return a;
    const [y, m, day] = d.split('-').map(Number);
    const rem = Math.max(0, Math.round((new Date(y, m - 1, day) - new Date().setHours(0, 0, 0, 0)) / 86400000));
    return a + Number(r.daily_rate) * rem;
  }, 0);
  const overrunCharges = overdue.reduce((a, r) => {
    const d = r.expected_return_date;
    const [y, m, day] = d.split('-').map(Number);
    const overdueDays = Math.abs(Math.round((new Date(y, m - 1, day) - new Date().setHours(0, 0, 0, 0)) / 86400000));
    return a + Number(r.daily_rate) * overdueDays;
  }, 0);

  return {
    rentals: rows,
    summary: {
      total_rental_cost: Math.round(totalCost * 100) / 100,
      upcoming_payments: Math.round(upcomingPayments * 100) / 100,
      overrun_charges: Math.round(overrunCharges * 100) / 100,
    },
  };
}));

// ---- financials: lessee cost trend (monthly line chart) ----------------------
app.get('/api/financials/lessee/:lesseeId/cost-trend', q(async (req) => (await pool.query(
  `SELECT DATE_TRUNC('month', r.check_in_date)::date AS month,
          ROUND(SUM(e.daily_rate * r.rental_days), 2) AS cost,
          COUNT(*) AS rental_count
     FROM rentals r
     JOIN equipment e ON e.equipment_id = r.equipment_id
     LEFT JOIN sites s ON s.site_id = r.site_id
    WHERE s.lessee_id = $1
      AND r.check_in_date >= CURRENT_DATE - INTERVAL '6 months'
    GROUP BY DATE_TRUNC('month', r.check_in_date)
    ORDER BY month`,
  [req.params.lesseeId]
)).rows));

// ---- demand forecast ----------------------------------------------------------
app.get('/api/forecast/demand', q(async () => (await pool.query(
  `SELECT ds.demand_id, ds.site_id, s.name AS site_name,
          ds.equipment_type, ds.demand_score, ds.month,
          CASE WHEN ds.demand_score >= 2.0 THEN 'high'
               WHEN ds.demand_score >= 1.5 THEN 'medium'
               WHEN ds.demand_score >= 0.5 THEN 'low'
               ELSE 'very_low' END AS demand_level
     FROM demand_scores ds
     JOIN sites s ON s.site_id = ds.site_id
    WHERE ds.month >= DATE_TRUNC('month', CURRENT_DATE)
    ORDER BY ds.demand_score DESC`
)).rows));

app.get('/api/forecast/run', q(async () => {
  const output = await runPython('demand_forecast.py');
  return { ok: true, message: output };
}));

// ---- cost optimization --------------------------------------------------------
app.get('/api/optimization/recommendations', q(async () => (await pool.query(
  `SELECT r.recommendation_id, r.equipment_id, e.type AS equipment_type,
          r.from_site_id, fs.name AS from_site_name,
          r.to_site_id, ts.name AS to_site_name,
          r.distance_km, r.net_benefit, r.reasoning, r.status, r.created_at
     FROM reallocation_recommendations r
     JOIN equipment e ON e.equipment_id = r.equipment_id
     LEFT JOIN sites fs ON fs.site_id = r.from_site_id
     LEFT JOIN sites ts ON ts.site_id = r.to_site_id
    WHERE r.status = 'pending'
    ORDER BY r.net_benefit DESC`
)).rows));

app.get('/api/optimization/run', q(async () => {
  const output = await runPython('cost_optimizer.py');
  return { ok: true, message: output };
}));

app.post('/api/optimization/recommendations/:id/accept', q(async (req) => {
  await pool.query(
    `UPDATE reallocation_recommendations SET status = 'accepted' WHERE recommendation_id = $1`,
    [req.params.id],
  );
  return { ok: true };
}));

app.post('/api/optimization/recommendations/:id/reject', q(async (req) => {
  await pool.query(
    `UPDATE reallocation_recommendations SET status = 'rejected' WHERE recommendation_id = $1`,
    [req.params.id],
  );
  return { ok: true };
}));

// Lessee intra-site reallocation suggestions.
// Compares utilization across the lessee's own sites, finds equipment
// underutilised at low-demand sites and suggests moving it to high-demand sites.
// Returns [] for lessees with only one active site (nothing to compare).
app.get('/api/optimization/lessee/:lesseeId/site-suggestions', q(async (req) => {
  const result = await pool.query(
    `WITH active_equip AS (
       SELECT r.equipment_id, r.site_id, s.name AS site_name,
              e.type, e.manufacturer_threshold_hrs
         FROM rentals r
         JOIN sites s ON s.site_id = r.site_id
         JOIN equipment e ON e.equipment_id = r.equipment_id
        WHERE r.status = 'active' AND s.lessee_id = $1
     ),
     equip_util AS (
       SELECT ae.equipment_id, ae.site_id, ae.site_name, ae.type,
              ae.manufacturer_threshold_hrs,
              COALESCE(AVG(td.engine_hrs), 0) AS avg_daily_hrs
         FROM active_equip ae
         LEFT JOIN telemetry_daily td
           ON td.equipment_id = ae.equipment_id AND td.date > CURRENT_DATE - 7
        GROUP BY ae.equipment_id, ae.site_id, ae.site_name,
                 ae.type, ae.manufacturer_threshold_hrs
     ),
     site_util AS (
       SELECT site_id, site_name, COUNT(*) AS equipment_count,
              ROUND(AVG(
                CASE WHEN manufacturer_threshold_hrs > 0
                  THEN avg_daily_hrs / manufacturer_threshold_hrs * 100
                  ELSE 50 END
              )::numeric, 1) AS avg_util_pct
         FROM equip_util
        GROUP BY site_id, site_name
     )
     SELECT eu.equipment_id,
            eu.type AS equipment_type,
            eu.site_id AS from_site_id,
            eu.site_name AS from_site_name,
            su_from.avg_util_pct AS from_site_util_pct,
            su_from.equipment_count AS from_site_equipment_count,
            ROUND((CASE WHEN eu.manufacturer_threshold_hrs > 0
              THEN eu.avg_daily_hrs / eu.manufacturer_threshold_hrs * 100
              ELSE 50 END)::numeric, 1) AS equip_util_pct,
            best.site_id AS to_site_id,
            best.site_name AS to_site_name,
            best.avg_util_pct AS to_site_util_pct
       FROM equip_util eu
       JOIN site_util su_from ON su_from.site_id = eu.site_id
       JOIN LATERAL (
         SELECT site_id, site_name, avg_util_pct
           FROM site_util
          WHERE site_id != eu.site_id
          ORDER BY avg_util_pct DESC
          LIMIT 1
       ) best ON true
      WHERE su_from.avg_util_pct < best.avg_util_pct
      ORDER BY (best.avg_util_pct - su_from.avg_util_pct) DESC,
               eu.avg_daily_hrs ASC
      LIMIT 10`,
    [req.params.lesseeId],
  );
  return result.rows.map((row) => ({
    equipment_id: row.equipment_id,
    equipment_type: row.equipment_type,
    from_site_id: row.from_site_id,
    from_site_name: row.from_site_name,
    from_site_util_pct: Number(row.from_site_util_pct),
    from_site_equipment_count: Number(row.from_site_equipment_count),
    equip_util_pct: Number(row.equip_util_pct),
    to_site_id: row.to_site_id,
    to_site_name: row.to_site_name,
    to_site_util_pct: Number(row.to_site_util_pct),
    util_gap: Number(row.to_site_util_pct) - Number(row.from_site_util_pct),
  }));
}));

// ---- downtime predictions -----------------------------------------------------
app.get('/api/downtime/predictions', q(async () => (await pool.query(
  `SELECT a.anomaly_id, a.equipment_id, e.type AS equipment_type,
          a.severity, a.detected_at, a.details,
          act.site_id, s.name AS site_name
     FROM anomalies a
     JOIN equipment e ON e.equipment_id = a.equipment_id
     LEFT JOIN LATERAL (
       SELECT site_id FROM rentals
        WHERE equipment_id = a.equipment_id AND status = 'active'
        ORDER BY check_in_date DESC LIMIT 1
     ) act ON true
     LEFT JOIN sites s ON s.site_id = act.site_id
    WHERE a.anomaly_type = 'ml_flagged' AND a.resolved = false
    ORDER BY
      CASE a.severity WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
      a.detected_at DESC`
)).rows));

app.get('/api/downtime/run', q(async () => {
  const output = await runPython('downtime_predictor.py', [], 90000);
  return { ok: true, message: output };
}));

// ---- equipment requests -------------------------------------------------------
app.get('/api/requests', q(async (req) => {
  const { lesseeId } = req.query;
  if (!lesseeId) return [];
  return (await pool.query(
    `SELECT rq.request_id, rq.lessee_id, rq.equipment_type, rq.site_id,
            s.name AS site_name, rq.status, rq.requested_at,
            le.company_name AS client_name
       FROM requests rq
       LEFT JOIN sites s ON s.site_id = rq.site_id
       LEFT JOIN lessees le ON le.lessee_id = rq.lessee_id
      WHERE rq.lessee_id = $1
      ORDER BY rq.requested_at DESC`,
    [lesseeId],
  )).rows;
}));

app.get('/api/requests/all', q(async () => (await pool.query(
  `SELECT rq.request_id, rq.lessee_id, rq.equipment_type, rq.site_id,
          s.name AS site_name, rq.status, rq.requested_at,
          le.company_name AS client_name
     FROM requests rq
     LEFT JOIN sites s ON s.site_id = rq.site_id
     LEFT JOIN lessees le ON le.lessee_id = rq.lessee_id
    ORDER BY rq.requested_at DESC`
)).rows));

app.post('/api/requests', q(async (req) => {
  const { lessee_id, equipment_type, site_id } = req.body;
  if (!lessee_id || !equipment_type) throw new Error('lessee_id and equipment_type required');
  const VALID_TYPES = ['Excavator', 'Bulldozer', 'Crane', 'Grader', 'Loader', 'Compactor'];
  if (!VALID_TYPES.includes(equipment_type)) throw new Error('Invalid equipment_type');
  const result = await pool.query(
    `INSERT INTO requests (lessee_id, equipment_type, site_id)
     VALUES ($1, $2, $3) RETURNING *`,
    [lessee_id, equipment_type, site_id || null],
  );
  return result.rows[0];
}));

app.patch('/api/requests/:id/status', q(async (req) => {
  const { status } = req.body;
  if (!['approved', 'denied'].includes(status)) throw new Error('status must be approved or denied');
  await pool.query(
    `UPDATE requests SET status = $1 WHERE request_id = $2`,
    [status, req.params.id],
  );
  return { ok: true };
}));

// ---- carbon emissions (fleet-wide) -----------------------------------------------
app.get('/api/emissions/fleet', q(async () => {
  const result = await pool.query(
    `SELECT e.type,
            ROUND(COALESCE(SUM(td.fuel_burn_liters), 0), 2) AS fuel_liters,
            ROUND(COALESCE(SUM(td.fuel_burn_liters) * 2.68, 0), 2) AS co2_kg
       FROM telemetry_daily td
       RIGHT JOIN equipment e ON td.equipment_id = e.equipment_id
      GROUP BY e.type
      ORDER BY co2_kg DESC`
  );
  const byType = result.rows.map(r => ({
    type: r.type,
    fuel_liters: Number(r.fuel_liters),
    co2_kg: Number(r.co2_kg),
  }));
  const fleetTotal = byType.reduce((sum, t) => sum + t.co2_kg, 0);
  return {
    fleet_total_fuel_liters: byType.reduce((sum, t) => sum + t.fuel_liters, 0),
    fleet_total_co2_kg: fleetTotal,
    fleet_total_co2_metric_tons: fleetTotal / 1000,
    by_equipment_type: byType,
  };
}));

// ---- carbon emissions (per lessee) -----------------------------------------------
app.get('/api/emissions/lessee/:lesseeId', q(async (req) => {
  const result = await pool.query(
    `SELECT ROUND(COALESCE(SUM(td.fuel_burn_liters), 0), 2) AS fuel_liters,
            ROUND(COALESCE(SUM(td.fuel_burn_liters) * 2.68, 0), 2) AS co2_kg
       FROM telemetry_daily td
       JOIN rentals r ON td.rental_id = r.rental_id
       JOIN sites s ON r.site_id = s.site_id
      WHERE s.lessee_id = $1`,
    [req.params.lesseeId],
  );
  const row = result.rows[0];
  const co2_kg = Number(row.co2_kg) || 0;
  return {
    total_fuel_liters: Number(row.fuel_liters) || 0,
    total_co2_kg: co2_kg,
    total_co2_metric_tons: co2_kg / 1000,
  };
}));

// ---- downtime risk predictions (ml_flagged anomalies) ---------------------------
app.get('/api/predictions/downtime-risk', q(async () => {
  const result = await pool.query(
    `SELECT a.anomaly_id, a.equipment_id, e.type, a.details, a.severity, a.detected_at,
            act.site_id, s.name AS site_name
       FROM anomalies a
       JOIN equipment e ON a.equipment_id = e.equipment_id
       LEFT JOIN LATERAL (
         SELECT site_id FROM rentals
          WHERE equipment_id = a.equipment_id AND status = 'active'
          ORDER BY check_in_date DESC LIMIT 1
       ) act ON true
       LEFT JOIN sites s ON s.site_id = act.site_id
      WHERE a.anomaly_type = 'ml_flagged' AND a.resolved = false
      ORDER BY CASE a.severity WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
               a.detected_at DESC`
  );
  return result.rows.map(row => {
    let details = {};
    try { details = JSON.parse(row.details || '{}'); } catch (_) {}
    return {
      anomaly_id: row.anomaly_id,
      equipment_id: row.equipment_id,
      equipment_type: row.type,
      site_name: row.site_name || 'Unknown',
      severity: row.severity,
      risk_prob: details.risk_prob || 0,
      risk_level: details.risk_level || 'Unknown',
      top_factor: details.top_factor || 'unknown',
      recommendation: details.recommendation || 'Schedule inspection',
      detected_at: row.detected_at,
    };
  });
}));

// ---- isolation forest detection (on-demand run) ----------------------------
app.get('/api/anomalies/run-isolation-forest', q(async () => {
  const output = await runPython('isolation_forest_anomalies.py', [], 60000);
  return { ok: true, message: output };
}));

// ---- fault acknowledge -------------------------------------------------------
app.patch('/api/fault-events/:id/acknowledge', q(async (req) => {
  await pool.query(
    `UPDATE fault_events SET notified = true WHERE fault_id = $1`,
    [req.params.id],
  );
  return { ok: true };
}));

// ---- site performance ranking ------------------------------------------------
app.get('/api/sites/performance', q(async () => {
  const result = await pool.query(`
    WITH site_telemetry AS (
      SELECT s.site_id, s.name AS site_name, s.latitude, s.longitude,
             COUNT(DISTINCT r.equipment_id) AS equipment_count,
             ROUND(COALESCE(AVG(td.engine_hrs), 0)::numeric, 2) AS avg_engine_hrs,
             ROUND(COALESCE(AVG(td.idle_hrs), 0)::numeric, 2) AS avg_idle_hrs,
             ROUND(COALESCE(AVG(td.fuel_burn_liters), 0)::numeric, 2) AS avg_fuel_liters,
             ROUND(COALESCE(SUM(td.fuel_burn_liters) * 2.68, 0)::numeric, 1) AS total_co2_kg,
             ROUND(AVG(
               CASE WHEN e.manufacturer_threshold_hrs > 0
                 THEN td.engine_hrs / e.manufacturer_threshold_hrs * 100
                 ELSE 50 END
             )::numeric, 1) AS avg_util_pct,
             CASE WHEN AVG(
               CASE WHEN e.manufacturer_threshold_hrs > 0
                 THEN td.engine_hrs / e.manufacturer_threshold_hrs * 100
                 ELSE 50 END
             ) >= 70 THEN 'High Usage'
             WHEN AVG(
               CASE WHEN e.manufacturer_threshold_hrs > 0
                 THEN td.engine_hrs / e.manufacturer_threshold_hrs * 100
                 ELSE 50 END
             ) >= 35 THEN 'Normal'
             ELSE 'Low Usage' END AS usage_label
        FROM sites s
        JOIN rentals r ON r.site_id = s.site_id AND r.status = 'active'
        JOIN equipment e ON e.equipment_id = r.equipment_id
        LEFT JOIN telemetry_daily td ON td.equipment_id = r.equipment_id
          AND td.date > CURRENT_DATE - 7
       GROUP BY s.site_id, s.name, s.latitude, s.longitude
    )
    SELECT *, RANK() OVER (ORDER BY avg_util_pct DESC) AS rank
      FROM site_telemetry
     ORDER BY avg_util_pct DESC`);
  return result.rows.map((r) => ({
    ...r,
    equipment_count: Number(r.equipment_count),
    avg_engine_hrs: Number(r.avg_engine_hrs),
    avg_idle_hrs: Number(r.avg_idle_hrs),
    avg_fuel_liters: Number(r.avg_fuel_liters),
    total_co2_kg: Number(r.total_co2_kg),
    avg_util_pct: Number(r.avg_util_pct),
    rank: Number(r.rank),
  }));
}));

// ---- RFID scan ---------------------------------------------------------------
app.post('/api/rfid/scan', q(async (req) => {
  const { rfid_tag, equipment_id, action } = req.body || {};
  if (!rfid_tag || !equipment_id) throw new Error('rfid_tag and equipment_id required');
  if (!['login', 'logout'].includes(action)) throw new Error('action must be login or logout');

  // Lookup operator by RFID tag
  const opRes = await pool.query(
    `SELECT operator_id, name FROM operators WHERE rfid_tag = $1`,
    [rfid_tag],
  );

  let operator;
  if (opRes.rowCount) {
    operator = opRes.rows[0];
  } else {
    // Auto-register: generate an operator_id and create record with this RFID tag
    const autoName = `Operator-${rfid_tag.slice(-6).toUpperCase()}`;
    const countRes = await pool.query(`SELECT COUNT(*) FROM operators`);
    const newId = `OP${String(Number(countRes.rows[0].count) + 1).padStart(3, '0')}`;
    const newOp = await pool.query(
      `INSERT INTO operators (operator_id, name, rfid_tag)
       VALUES ($1, $2, $3) RETURNING operator_id, name`,
      [newId, autoName, rfid_tag],
    );
    operator = newOp.rows[0];
    operator._auto_registered = true;
  }

  // Verify equipment exists
  const eqRes = await pool.query(
    `SELECT equipment_id, type FROM equipment WHERE equipment_id = $1`,
    [equipment_id],
  );
  if (!eqRes.rowCount) throw new Error(`Equipment ${equipment_id} not found`);

  return {
    ok: true,
    action,
    rfid_tag,
    equipment_id,
    equipment_type: eqRes.rows[0].type,
    operator_id: operator.operator_id,
    operator_name: operator.name,
    auto_registered: operator._auto_registered || false,
    scanned_at: new Date().toISOString(),
  };
}));

// ---- geofence status ---------------------------------------------------------
const GEOFENCE_RADIUS_KM = Number(process.env.GEOFENCE_RADIUS_KM) || 5;

app.get('/api/geofence/status', q(async () => {
  const result = await pool.query(`
    SELECT e.equipment_id, e.type, e.current_latitude, e.current_longitude,
           s.site_id, s.name AS site_name, s.latitude AS site_lat, s.longitude AS site_lon
      FROM equipment e
      LEFT JOIN LATERAL (
        SELECT r.site_id FROM rentals r
         WHERE r.equipment_id = e.equipment_id AND r.status = 'active'
         ORDER BY r.check_in_date DESC LIMIT 1
      ) act ON true
      LEFT JOIN sites s ON s.site_id = act.site_id
     WHERE e.current_latitude IS NOT NULL AND e.current_longitude IS NOT NULL`);

  return result.rows.map((row) => {
    const eqLat = Number(row.current_latitude);
    const eqLon = Number(row.current_longitude);
    const siteLat = Number(row.site_lat);
    const siteLon = Number(row.site_lon);

    if (!row.site_id || !siteLat || !siteLon) {
      return { equipment_id: row.equipment_id, type: row.type, site_id: null, site_name: null, status: 'unassigned', distance_km: null };
    }

    const distKm = haversineKm(eqLat, eqLon, siteLat, siteLon);
    const inRange = distKm <= GEOFENCE_RADIUS_KM;
    return {
      equipment_id: row.equipment_id,
      type: row.type,
      site_id: row.site_id,
      site_name: row.site_name,
      status: inRange ? 'in_range' : 'out_of_range',
      distance_km: Math.round(distKm * 10) / 10,
      geofence_radius_km: GEOFENCE_RADIUS_KM,
    };
  });
}));

// ---- Reallocation Advisor Agent (Anthropic tool-calling) ---------------------
app.post('/api/optimization/agent-recommend', requireAuth(), q(async (req) => {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY not configured');
  }

  const lesseeId = req.body?.lessee_id || null;

  // Gather context: active rentals with utilization
  const ctx = await pool.query(`
    WITH active AS (
      SELECT r.equipment_id, r.site_id, s.name AS site_name,
             s.latitude, s.longitude, e.type, e.daily_rate,
             e.manufacturer_threshold_hrs,
             COALESCE(AVG(td.engine_hrs), 0) AS avg_daily_hrs,
             COALESCE(AVG(td.idle_hrs), 0) AS avg_idle_hrs
        FROM rentals r
        JOIN sites s ON s.site_id = r.site_id
        JOIN equipment e ON e.equipment_id = r.equipment_id
        LEFT JOIN telemetry_daily td ON td.equipment_id = r.equipment_id AND td.date > CURRENT_DATE - 7
       WHERE r.status = 'active' ${lesseeId ? 'AND s.lessee_id = $1' : ''}
       GROUP BY r.equipment_id, r.site_id, s.name, s.latitude, s.longitude,
                e.type, e.daily_rate, e.manufacturer_threshold_hrs
    )
    SELECT *,
           ROUND((CASE WHEN manufacturer_threshold_hrs > 0
             THEN avg_daily_hrs / manufacturer_threshold_hrs * 100 ELSE 50 END)::numeric, 1) AS util_pct
      FROM active ORDER BY util_pct ASC LIMIT 20`,
    lesseeId ? [lesseeId] : [],
  );

  const fleetContext = ctx.rows.map((r) => ({
    equipment_id: r.equipment_id,
    type: r.type,
    site_id: r.site_id,
    site_name: r.site_name,
    latitude: Number(r.latitude),
    longitude: Number(r.longitude),
    daily_rate: Number(r.daily_rate),
    avg_daily_hrs: Number(r.avg_daily_hrs).toFixed(1),
    avg_idle_hrs: Number(r.avg_idle_hrs).toFixed(1),
    util_pct: Number(r.util_pct),
    manufacturer_threshold_hrs: Number(r.manufacturer_threshold_hrs),
  }));

  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY not configured');

  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

  const functionDeclarations = [
    {
      name: 'compute_net_benefit',
      description: 'Calculate net financial benefit of moving equipment from one site to another, accounting for transport cost and projected utilisation gain over 7 days.',
      parameters: {
        type: 'object',
        properties: {
          equipment_id:     { type: 'string',  description: 'Equipment identifier' },
          from_lat:         { type: 'number',  description: 'Source site latitude' },
          from_lon:         { type: 'number',  description: 'Source site longitude' },
          to_lat:           { type: 'number',  description: 'Destination site latitude' },
          to_lon:           { type: 'number',  description: 'Destination site longitude' },
          daily_rate:       { type: 'number',  description: 'Equipment daily rental rate (AUD)' },
          current_util_pct: { type: 'number',  description: 'Current utilisation percent (0-100)' },
          target_util_pct:  { type: 'number',  description: 'Expected utilisation at destination (0-100)' },
        },
        required: ['equipment_id', 'from_lat', 'from_lon', 'to_lat', 'to_lon', 'daily_rate', 'current_util_pct', 'target_util_pct'],
      },
    },
    {
      name: 'save_recommendation',
      description: 'Persist a reallocation recommendation to the database when net_benefit is positive.',
      parameters: {
        type: 'object',
        properties: {
          equipment_id:  { type: 'string', description: 'Equipment identifier' },
          from_site_id:  { type: 'string', description: 'Source site ID' },
          to_site_id:    { type: 'string', description: 'Destination site ID' },
          distance_km:   { type: 'number', description: 'Travel distance in km' },
          net_benefit:   { type: 'number', description: 'Net financial benefit in AUD' },
          reasoning:     { type: 'string', description: 'One-sentence explanation of the move' },
        },
        required: ['equipment_id', 'from_site_id', 'to_site_id', 'distance_km', 'net_benefit', 'reasoning'],
      },
    },
  ];

  const model = genAI.getGenerativeModel({
    model: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
    tools: [{ functionDeclarations }],
    systemInstruction: `You are an industrial fleet reallocation advisor for Caterpillar AssetPulse.
Analyse the fleet data and identify 2-3 high-impact reallocation opportunities.
For each candidate: call compute_net_benefit first, then call save_recommendation only if net_benefit > 0.
Focus on equipment with the lowest utilisation that can move to sites with higher demand.`,
  });

  const chat = model.startChat();
  const saved = [];
  let summary = 'Analysis complete.';
  let loopCount = 0;
  const MAX_LOOPS = 10;

  let response = await chat.sendMessage(
    `Fleet data (active equipment, 7-day avg utilisation):\n${JSON.stringify(fleetContext, null, 2)}\n\nAnalyse and generate reallocation recommendations.`,
  );

  while (loopCount < MAX_LOOPS) {
    loopCount++;
    const calls = response.response.functionCalls();

    if (!calls || calls.length === 0) {
      summary = response.response.text() || 'Analysis complete.';
      break;
    }

    const parts = [];
    for (const call of calls) {
      let result;
      if (call.name === 'compute_net_benefit') {
        const a = call.args;
        const calc = computeNetBenefit({
          fromLat: a.from_lat, fromLon: a.from_lon,
          toLat: a.to_lat,    toLon: a.to_lon,
          dailyRate: a.daily_rate,
          currentUtilPct: a.current_util_pct,
          targetUtilPct: a.target_util_pct,
        });
        result = { ...calc, equipment_id: a.equipment_id };
      } else if (call.name === 'save_recommendation') {
        const a = call.args;
        await pool.query(
          `INSERT INTO reallocation_recommendations
           (equipment_id, from_site_id, to_site_id, distance_km, net_benefit, reasoning, source)
           VALUES ($1, $2, $3, $4, $5, $6, 'agent')
           ON CONFLICT DO NOTHING`,
          [a.equipment_id, a.from_site_id, a.to_site_id, a.distance_km, a.net_benefit, a.reasoning],
        );
        saved.push({ equipment_id: a.equipment_id, net_benefit: a.net_benefit, reasoning: a.reasoning });
        result = { ok: true, saved: true };
      }
      parts.push({ functionResponse: { name: call.name, response: result } });
    }

    response = await chat.sendMessage(parts);
  }

  return { ok: true, recommendations_saved: saved.length, saved, summary };
}));

// ---- lessee reallocation accept/decline (persist intent) ---------------------
app.post('/api/optimization/lessee/:lesseeId/site-suggestions/accept', q(async (req) => {
  const { equipment_id, from_site_id, to_site_id, reasoning } = req.body || {};
  if (!equipment_id || !from_site_id || !to_site_id) throw new Error('equipment_id, from_site_id, to_site_id required');

  // Compute distance
  const siteRes = await pool.query(
    `SELECT site_id, latitude, longitude FROM sites WHERE site_id = ANY($1)`,
    [[from_site_id, to_site_id]],
  );
  const siteMap = Object.fromEntries(siteRes.rows.map((s) => [s.site_id, s]));
  const from = siteMap[from_site_id];
  const to = siteMap[to_site_id];
  const distKm = (from && to) ? haversineKm(Number(from.latitude), Number(from.longitude), Number(to.latitude), Number(to.longitude)) : 0;

  await pool.query(
    `INSERT INTO reallocation_recommendations
     (equipment_id, from_site_id, to_site_id, distance_km, net_benefit, reasoning, source, status)
     VALUES ($1, $2, $3, $4, 0, $5, 'agent', 'accepted')`,
    [equipment_id, from_site_id, to_site_id, Math.round(distKm), reasoning || 'Lessee-initiated reallocation request'],
  );
  return { ok: true };
}));

app.post('/api/optimization/lessee/:lesseeId/site-suggestions/decline', q(async (_req) => ({ ok: true })));

const PORT = 4000;
app.listen(PORT, () => console.log(`AssetPulse API on http://localhost:${PORT}`));
