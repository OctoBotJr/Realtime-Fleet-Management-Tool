import express from 'express';
import cors from 'cors';
import pg from 'pg';
import dotenv from 'dotenv';
import { exec } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, join, resolve } from 'path';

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
  catch (e) { console.error(`${req.method} ${req.originalUrl} ->`, e.message); res.status(500).json({ error: e.message }); }
};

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

// Equipment heading to a lessee's sites
app.get('/api/optimization/recommendations/client/:lesseeId', q(async (req) => (await pool.query(
  `SELECT r.recommendation_id, r.equipment_id, e.type AS equipment_type,
          r.from_site_id, fs.name AS from_site_name,
          r.to_site_id, ts.name AS to_site_name,
          r.distance_km, r.net_benefit, r.reasoning, r.status, r.created_at
     FROM reallocation_recommendations r
     JOIN equipment e ON e.equipment_id = r.equipment_id
     LEFT JOIN sites fs ON fs.site_id = r.from_site_id
     JOIN sites ts ON ts.site_id = r.to_site_id
    WHERE r.status = 'pending'
      AND ts.lessee_id = $1
    ORDER BY r.net_benefit DESC`,
  [req.params.lesseeId],
)).rows));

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

const PORT = 4000;
app.listen(PORT, () => console.log(`AssetPulse read-only API on http://localhost:${PORT}`));
