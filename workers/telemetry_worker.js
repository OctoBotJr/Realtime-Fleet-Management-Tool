// Worker 1 - live telemetry producer.
// Every tick: reads rented equipment from Postgres, generates a telemetry
// increment, publishes to Kafka topic 'telemetry.raw'. A separate consumer
// (workers/consumers/telemetry_consumer.js) writes the messages to Postgres.

const { pool } = require('../lib/db');
const { getProfile, tickIncrement, jitterPosition } = require('../lib/telemetry_model');
const { kafka } = require('../lib/kafka_client');

const INTERVAL = Number(process.env.TELEMETRY_INTERVAL_MS || 30000);
const log = (...a) => console.log(new Date().toISOString(), '[telemetry-producer]', ...a);

const producer = kafka.producer();

async function tick() {
  try {
    const { rows } = await pool.query(`
      SELECT e.equipment_id, e.type, e.current_latitude, e.current_longitude,
             r.rental_id, s.latitude AS site_lat, s.longitude AS site_lng
        FROM equipment e
        LEFT JOIN LATERAL (
          SELECT rental_id, site_id FROM rentals
           WHERE equipment_id = e.equipment_id AND status = 'active'
           ORDER BY check_in_date DESC LIMIT 1
        ) r ON true
        LEFT JOIN sites s ON s.site_id = r.site_id
       WHERE e.status = 'rented'`);

    if (!rows.length) {
      log('no rented equipment, skipping tick');
      return;
    }

    const messages = rows.map((row) => {
      const profile = getProfile(row.type);
      const inc = tickIncrement({ profile, rng: Math.random });
      const baseLat = row.site_lat ?? row.current_latitude;
      const baseLng = row.site_lng ?? row.current_longitude;
      const pos = jitterPosition(baseLat, baseLng, Math.random);

      return {
        key: row.equipment_id,
        value: JSON.stringify({
          equipment_id: row.equipment_id,
          rental_id: row.rental_id,
          date: new Date().toISOString().split('T')[0],
          engine_hrs: inc.engine_hrs,
          idle_hrs: inc.idle_hrs,
          fuel_burn_liters: inc.fuel_burn_liters,
          latitude: pos.latitude,
          longitude: pos.longitude,
          generated_at: new Date().toISOString(),
        }),
      };
    });

    await producer.send({ topic: 'telemetry.raw', messages });
    log(`published ${messages.length} readings`);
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
  console.error(new Date().toISOString(), '[telemetry-producer] fatal:', err);
  process.exit(1);
});
