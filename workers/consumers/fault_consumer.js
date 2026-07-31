// Consumer: faults.raw → Postgres fault_events.
// Replaces the direct pool.query(INSERT) that used to live in fault_worker.js.

const { kafka } = require('../../lib/kafka_client');
const { pool } = require('../../lib/db');

const consumer = kafka.consumer({ groupId: 'fault-consumer-group' });
const log = (...a) => console.log(new Date().toISOString(), '[fault-consumer]', ...a);

async function run() {
  await consumer.connect();
  await consumer.subscribe({ topic: 'faults.raw', fromBeginning: false });
  log('connected, subscribed to faults.raw');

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
          `INSERT INTO fault_events (equipment_id, cid, fmi, eid, description, notified)
           VALUES ($1, $2, $3, $4, $5, false)`,
          [data.equipment_id, data.cid, data.fmi, data.eid, data.description],
        );
        log(`wrote fault: ${data.equipment_id} CID ${data.cid}/FMI ${data.fmi} — ${data.description}`);
      } catch (err) {
        log(`failed to write fault for ${data?.equipment_id}:`, err.message);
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
  console.error(new Date().toISOString(), '[fault-consumer] fatal:', err);
  process.exit(1);
});
