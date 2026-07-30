// Worker 3 - anomaly detection.
// Every tick: scan current state and insert anomalies rows for newly-detected
// conditions. Skips any equipment that already has an unresolved anomaly of the
// same type (avoids duplicate spam every tick).

const { pool } = require('../lib/db');
const { haversineKm } = require('../lib/geo');

const INTERVAL = Number(process.env.ANOMALY_INTERVAL_MS || 60000);
const MISMATCH_KM = 10; // telemetry more than this from assigned site = mismatch
const log = (...a) => console.log(new Date().toISOString(), ...a);

// Insert only if no unresolved anomaly of this type exists for the equipment.
async function insertIfNew(equipment_id, anomaly_type, severity, details) {
  const dup = await pool.query(
    'SELECT 1 FROM anomalies WHERE equipment_id=$1 AND anomaly_type=$2 AND resolved=false LIMIT 1',
    [equipment_id, anomaly_type]
  );
  if (dup.rowCount) return 0;
  await pool.query(
    'INSERT INTO anomalies(equipment_id,anomaly_type,severity,details) VALUES($1,$2,$3,$4)',
    [equipment_id, anomaly_type, severity, details]
  );
  log(`anomaly: ${anomaly_type} (${severity}) on ${equipment_id} - ${details}`);
  return 1;
}

async function detectGhost() {
  const { rows } = await pool.query(
    "SELECT DISTINCT equipment_id FROM rentals WHERE status='active' AND operator_id IS NULL"
  );
  let n = 0;
  for (const r of rows) n += await insertIfNew(r.equipment_id, 'ghost_rental', 'medium', 'active rental with no operator assigned');
  return n;
}

async function detectStranded() {
  const { rows } = await pool.query(
    "SELECT DISTINCT equipment_id FROM rentals WHERE status='active' AND site_id IS NULL"
  );
  let n = 0;
  for (const r of rows) n += await insertIfNew(r.equipment_id, 'stranded_asset', 'high', 'active rental with no site assigned');
  return n;
}

async function detectZombie() {
  const { rows } = await pool.query(
    `SELECT equipment_id, COUNT(*) c FROM telemetry_daily
      WHERE engine_hrs=0 AND date > CURRENT_DATE-5
      GROUP BY equipment_id HAVING COUNT(*)>=3`
  );
  let n = 0;
  for (const r of rows) n += await insertIfNew(r.equipment_id, 'zombie_machine', 'medium', `${r.c} recent days with zero engine hours`);
  return n;
}

async function detectOverworked() {
  const { rows } = await pool.query(
    `SELECT t.equipment_id, COUNT(*) c, MAX(t.engine_hrs) mx, MAX(e.manufacturer_threshold_hrs) thr
       FROM telemetry_daily t JOIN equipment e USING(equipment_id)
      WHERE t.engine_hrs > e.manufacturer_threshold_hrs AND t.date > CURRENT_DATE-8
      GROUP BY t.equipment_id HAVING COUNT(*)>=3`
  );
  let n = 0;
  for (const r of rows) n += await insertIfNew(r.equipment_id, 'overworked', 'high', `${r.c} days above threshold ${r.thr} (peak ${r.mx})`);
  return n;
}

async function detectSiteMismatch() {
  const { rows } = await pool.query(
    `SELECT t.equipment_id, t.latitude, t.longitude, s.latitude slat, s.longitude slng
       FROM telemetry_daily t
       JOIN rentals r ON r.rental_id = t.rental_id
       JOIN sites s ON s.site_id = r.site_id
      WHERE t.date > CURRENT_DATE-5 AND t.latitude IS NOT NULL`
  );
  const flagged = new Map();
  for (const r of rows) {
    const km = haversineKm(r.latitude, r.longitude, r.slat, r.slng);
    if (km > MISMATCH_KM) flagged.set(r.equipment_id, Math.max(flagged.get(r.equipment_id) || 0, km));
  }
  let n = 0;
  for (const [id, km] of flagged) n += await insertIfNew(id, 'site_mismatch', 'medium', `telemetry ${km.toFixed(1)}km from assigned site`);
  return n;
}

async function tick() {
  try {
    const counts = {
      ghost_rental: await detectGhost(),
      stranded_asset: await detectStranded(),
      zombie_machine: await detectZombie(),
      overworked: await detectOverworked(),
      site_mismatch: await detectSiteMismatch(),
    };
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    log(`anomaly tick: ${total} new`, counts);
  } catch (e) {
    log('anomaly tick ERROR:', e.message);
  }
}

log(`anomaly_worker started, interval ${INTERVAL}ms`);
tick();
const timer = setInterval(tick, INTERVAL);
process.on('SIGINT', () => { clearInterval(timer); pool.end().finally(() => process.exit(0)); });
process.on('SIGTERM', () => { clearInterval(timer); pool.end().finally(() => process.exit(0)); });
