// Worker 2 - fault event producer.
// Every tick: rented equipment has a small probability of emitting a fault.
// Publishes to Kafka topic 'faults.raw' instead of writing directly to Postgres.
// Consumer: workers/consumers/fault_consumer.js

const { pool } = require('../lib/db');
const { pickFault } = require('../lib/fault_codes');
const { kafka } = require('../lib/kafka_client');

const INTERVAL = Number(process.env.FAULT_INTERVAL_MS || 120000);
const FAULT_PROB = 0.025; // ~2.5% per rented equipment per tick
const log = (...a) => console.log(new Date().toISOString(), '[fault-producer]', ...a);

const producer = kafka.producer();

async function tick() {
  try {
    const { rows } = await pool.query("SELECT equipment_id FROM equipment WHERE status='rented'");
    const messages = [];

    for (const row of rows) {
      if (Math.random() > FAULT_PROB) continue;
      const f = pickFault(Math.random);
      messages.push({
        key: row.equipment_id,
        value: JSON.stringify({
          equipment_id: row.equipment_id,
          cid: f.cid,
          fmi: f.fmi,
          eid: f.eid,
          description: f.description,
          generated_at: new Date().toISOString(),
        }),
      });
      log(`queued fault: ${row.equipment_id} CID ${f.cid}/FMI ${f.fmi} - ${f.description}`);
    }

    if (messages.length > 0) {
      await producer.send({ topic: 'faults.raw', messages });
      log(`published ${messages.length} fault(s) across ${rows.length} rented equipment`);
    } else {
      log(`fault tick: 0 faults across ${rows.length} rented equipment`);
    }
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
  console.error(new Date().toISOString(), '[fault-producer] fatal:', err);
  process.exit(1);
});
