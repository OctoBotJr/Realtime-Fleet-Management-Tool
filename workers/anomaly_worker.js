// Worker 3 - anomaly detection producer.
// Every tick: runs detection queries against Postgres, publishes newly-detected
// anomaly events to Kafka topic 'anomalies.raw'.
// Consumer: workers/consumers/anomaly_consumer.js performs the actual DB insert.
//
// Duplicate guard (publishIfNew) reads the anomalies table BEFORE publishing so
// the Kafka topic doesn't get flooded with the same anomaly every tick. The
// consumer also re-checks before inserting as a belt-and-suspenders safety net.

const { pool } = require('../lib/db');
const { haversineKm } = require('../lib/geo');
const { kafka } = require('../lib/kafka_client');

const INTERVAL = Number(process.env.ANOMALY_INTERVAL_MS || 60000);
const MISMATCH_KM = 10;
const log = (...a) => console.log(new Date().toISOString(), '[anomaly-producer]', ...a);

const producer = kafka.producer();

async function publishIfNew(equipment_id, anomaly_type, severity, details) {
  const dup = await pool.query(
    'SELECT 1 FROM anomalies WHERE equipment_id=$1 AND anomaly_type=$2 AND resolved=false LIMIT 1',
    [equipment_id, anomaly_type],
  );
  if (dup.rowCount) return 0;

  await producer.send({
    topic: 'anomalies.raw',
    messages: [{
      key: equipment_id,
      value: JSON.stringify({
        equipment_id,
        anomaly_type,
        severity,
        details,
        generated_at: new Date().toISOString(),
      }),
    }],
  });
  log(`published: ${anomaly_type} (${severity}) on ${equipment_id} — ${details}`);
  return 1;
}

async function detectGhost() {
  const { rows } = await pool.query(
    "SELECT DISTINCT equipment_id FROM rentals WHERE status='active' AND operator_id IS NULL",
  );
  let n = 0;
  for (const r of rows) n += await publishIfNew(r.equipment_id, 'ghost_rental', 'medium', 'active rental with no operator assigned');
  return n;
}

async function detectStranded() {
  const { rows } = await pool.query(
    "SELECT DISTINCT equipment_id FROM rentals WHERE status='active' AND site_id IS NULL",
  );
  let n = 0;
  for (const r of rows) n += await publishIfNew(r.equipment_id, 'stranded_asset', 'high', 'active rental with no site assigned');
  return n;
}

async function detectZombie() {
  const { rows } = await pool.query(
    `SELECT equipment_id, COUNT(*) c FROM telemetry_daily
      WHERE engine_hrs=0 AND date > CURRENT_DATE-5
      GROUP BY equipment_id HAVING COUNT(*)>=3`,
  );
  let n = 0;
  for (const r of rows) n += await publishIfNew(r.equipment_id, 'zombie_machine', 'medium', `${r.c} recent days with zero engine hours`);
  return n;
}

async function detectOverworked() {
  const { rows } = await pool.query(
    `SELECT t.equipment_id, COUNT(*) c, MAX(t.engine_hrs) mx, MAX(e.manufacturer_threshold_hrs) thr
       FROM telemetry_daily t JOIN equipment e USING(equipment_id)
      WHERE t.engine_hrs > e.manufacturer_threshold_hrs AND t.date > CURRENT_DATE-8
      GROUP BY t.equipment_id HAVING COUNT(*)>=3`,
  );
  let n = 0;
  for (const r of rows) n += await publishIfNew(r.equipment_id, 'overworked', 'high', `${r.c} days above threshold ${r.thr} (peak ${r.mx})`);
  return n;
}

async function detectSiteMismatch() {
  const { rows } = await pool.query(
    `SELECT t.equipment_id, t.latitude, t.longitude, s.latitude slat, s.longitude slng
       FROM telemetry_daily t
       JOIN rentals r ON r.rental_id = t.rental_id
       JOIN sites s ON s.site_id = r.site_id
      WHERE t.date > CURRENT_DATE-5 AND t.latitude IS NOT NULL`,
  );
  const flagged = new Map();
  for (const r of rows) {
    const km = haversineKm(r.latitude, r.longitude, r.slat, r.slng);
    if (km > MISMATCH_KM) flagged.set(r.equipment_id, Math.max(flagged.get(r.equipment_id) || 0, km));
  }
  let n = 0;
  for (const [id, km] of flagged) n += await publishIfNew(id, 'site_mismatch', 'medium', `telemetry ${km.toFixed(1)}km from assigned site`);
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
    log(`tick: ${total} new anomalies published`, counts);
  } catch (err) {
    log('tick error:', err.message);
  }
}

async function run() {
  await producer.connect();
  log('connected to Kafka');

  tick();
  const timer = setInterval(tick, INTERVAL);

  const shutdown = async () => {
    clearInterval(timer);
    await producer.disconnect();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

log(`starting, interval ${INTERVAL}ms`);
run().catch((err) => {
  console.error(new Date().toISOString(), '[anomaly-producer] fatal:', err);
  process.exit(1);
});
