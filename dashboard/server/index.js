// AssetPulse dashboard - thin READ-ONLY API.
// No writes, no schema changes, no write endpoints.

import express from 'express';
import cors from 'cors';
import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config({ path: new URL('../../.env', import.meta.url) });

const { Pool } = pg;
// Return DATE (OID 1082) as raw 'YYYY-MM-DD' string — prevents TZ shift in JSON.
pg.types.setTypeParser(1082, (v) => v);
const pool = new Pool({ max: 10, idleTimeoutMillis: 30000 });

const app = express();
app.use(cors({ origin: 'http://localhost:5173' }));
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
)).rows));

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

const PORT = 4000;
app.listen(PORT, () => console.log(`AssetPulse read-only API on http://localhost:${PORT}`));
