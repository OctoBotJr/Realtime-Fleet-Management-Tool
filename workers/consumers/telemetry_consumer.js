// Consumer: telemetry.raw → Postgres telemetry_daily + equipment position.
// Replaces the direct pool.query(INSERT) that used to live in telemetry_worker.js.
// Accumulates per-equipment-per-day via ON CONFLICT DO UPDATE (same semantics as before).

const { kafka } = require('../../lib/kafka_client');
const { pool } = require('../../lib/db');

const consumer = kafka.consumer({ groupId: 'telemetry-consumer-group' });
const log = (...a) => console.log(new Date().toISOString(), '[telemetry-consumer]', ...a);

async function run() {
  await consumer.connect();
  await consumer.subscribe({ topic: 'telemetry.raw', fromBeginning: false });
  log('connected, subscribed to telemetry.raw');

  await consumer.run({
    eachMessage: async ({ message }) => {
      let data;
      try {
        data = JSON.parse(message.value.toString());
      } catch (err) {
        log('bad JSON in message, skipping:', err.message);
        return;
      }

      try {
        await pool.query(
          `INSERT INTO telemetry_daily
             (equipment_id, rental_id, date, engine_hrs, idle_hrs, fuel_burn_liters, latitude, longitude)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (equipment_id, date) DO UPDATE SET
             engine_hrs        = telemetry_daily.engine_hrs + EXCLUDED.engine_hrs,
             idle_hrs          = telemetry_daily.idle_hrs + EXCLUDED.idle_hrs,
             fuel_burn_liters  = telemetry_daily.fuel_burn_liters + EXCLUDED.fuel_burn_liters,
             latitude          = EXCLUDED.latitude,
             longitude         = EXCLUDED.longitude,
             rental_id         = COALESCE(telemetry_daily.rental_id, EXCLUDED.rental_id),
             updated_at        = NOW()`,
          [
            data.equipment_id, data.rental_id, data.date,
            data.engine_hrs, data.idle_hrs, data.fuel_burn_liters,
            data.latitude, data.longitude,
          ],
        );

        await pool.query(
          'UPDATE equipment SET current_latitude=$1, current_longitude=$2 WHERE equipment_id=$3',
          [data.latitude, data.longitude, data.equipment_id],
        );

        log(`wrote ${data.equipment_id} (${data.date})`);
      } catch (err) {
        // Log and continue — don't crash on a single bad message
        log(`failed to write ${data?.equipment_id}:`, err.message);
      }
    },
  });
}

async function shutdown() {
  await consumer.disconnect();
  await pool.end();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

log('starting');
run().catch((err) => {
  console.error(new Date().toISOString(), '[telemetry-consumer] fatal:', err);
  process.exit(1);
});
