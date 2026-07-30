// Worker 2 - fault events.
// Every tick: each rented equipment has a small probability of emitting a
// fault_events row drawn from the predefined CID/FMI/EID lookup table.

const { pool } = require('../lib/db');
const { pickFault } = require('../lib/fault_codes');

const INTERVAL = Number(process.env.FAULT_INTERVAL_MS || 120000);
const FAULT_PROB = 0.025; // ~2.5% per rented equipment per tick
const log = (...a) => console.log(new Date().toISOString(), ...a);

async function tick() {
  try {
    const { rows } = await pool.query("SELECT equipment_id FROM equipment WHERE status='rented'");
    let inserted = 0;
    for (const row of rows) {
      if (Math.random() > FAULT_PROB) continue;
      const f = pickFault(Math.random);
      await pool.query(
        `INSERT INTO fault_events(equipment_id,cid,fmi,eid,description,notified)
         VALUES($1,$2,$3,$4,$5,false)`,
        [row.equipment_id, f.cid, f.fmi, f.eid, f.description]
      );
      inserted++;
      log(`fault: ${row.equipment_id} CID ${f.cid}/FMI ${f.fmi} - ${f.description}`);
    }
    log(`fault tick: ${inserted} new fault(s) across ${rows.length} rented equipment`);
  } catch (e) {
    log('fault tick ERROR:', e.message);
  }
}

log(`fault_worker started, interval ${INTERVAL}ms`);
tick();
const timer = setInterval(tick, INTERVAL);
process.on('SIGINT', () => { clearInterval(timer); pool.end().finally(() => process.exit(0)); });
process.on('SIGTERM', () => { clearInterval(timer); pool.end().finally(() => process.exit(0)); });
