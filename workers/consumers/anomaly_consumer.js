// Consumer: anomalies.raw → Postgres anomalies table.
// Replaces the direct pool.query(INSERT) that used to live in anomaly_worker.js.
// Re-checks for duplicates before inserting — the producer also checks, but this
// guard is retained here so the DB stays clean if messages are ever replayed.

const { kafka } = require('../../lib/kafka_client');
const { pool } = require('../../lib/db');

const consumer = kafka.consumer({ groupId: 'anomaly-consumer-group' });
const log = (...a) => console.log(new Date().toISOString(), '[anomaly-consumer]', ...a);

async function run() {
  await consumer.connect();
  await consumer.subscribe({ topic: 'anomalies.raw', fromBeginning: false });
  log('connected, subscribed to anomalies.raw');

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
        // Belt-and-suspenders duplicate guard — producer already filtered, but
        // replay/restart scenarios could re-deliver messages.
        const dup = await pool.query(
          'SELECT 1 FROM anomalies WHERE equipment_id=$1 AND anomaly_type=$2 AND resolved=false LIMIT 1',
          [data.equipment_id, data.anomaly_type],
        );
        if (dup.rowCount) {
          log(`skipping duplicate: ${data.anomaly_type} on ${data.equipment_id}`);
          return;
        }

        await pool.query(
          'INSERT INTO anomalies (equipment_id, anomaly_type, severity, details) VALUES ($1, $2, $3, $4)',
          [data.equipment_id, data.anomaly_type, data.severity, data.details],
        );
        log(`wrote: ${data.anomaly_type} (${data.severity}) on ${data.equipment_id} — ${data.details}`);
      } catch (err) {
        log(`failed to write anomaly for ${data?.equipment_id}:`, err.message);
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
  console.error(new Date().toISOString(), '[anomaly-consumer] fatal:', err);
  process.exit(1);
});
