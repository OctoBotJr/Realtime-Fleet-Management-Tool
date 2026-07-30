// Phase 3 - Historical telemetry backfill.
// For every rental, emit one telemetry_daily row per day of its duration using the
// shared random-walk model. Deliberately injects guaranteed anomaly test cases:
//   Zombie Machine   - forced 3+ day engine_hrs=0 streak (5-8 equipment)
//   Overworked Asset - engine_hrs held above manufacturer threshold (3-5 equipment)
//   Site Mismatch    - daily positions placed outside the assigned site (2-3 equipment)
// Also seeds maintenance_log. Deterministic via fixed seed.

const { pool } = require('../lib/db');
const { getProfile, makeRng, computeDay, jitterPosition, round2 } = require('../lib/telemetry_model');

const rng = makeRng(7);
const DAY_MS = 86400000;
const today = new Date(); today.setHours(0, 0, 0, 0);
// local calendar date (not UTC) so DATE columns match Postgres CURRENT_DATE
const isoDate = (d) =>
  [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
const addDays = (d, n) => new Date(d.getTime() + n * DAY_MS);
const daysBetween = (a, b) => Math.round((b - a) / DAY_MS);
const randInt = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
const pick = (arr) => arr[Math.floor(rng() * arr.length)];

async function main() {
  const client = await pool.connect();
  try {
    // -- load reference state ----------------------------------------------
    const equipMap = new Map();
    for (const e of (await client.query(
      'SELECT equipment_id,type,manufacturer_threshold_hrs,current_latitude,current_longitude FROM equipment'
    )).rows) {
      equipMap.set(e.equipment_id, {
        type: e.type,
        threshold: Number(e.manufacturer_threshold_hrs),
        lat: Number(e.current_latitude),
        lng: Number(e.current_longitude),
      });
    }
    const siteMap = new Map();
    for (const s of (await client.query('SELECT site_id,latitude,longitude FROM sites')).rows) {
      siteMap.set(s.site_id, { lat: Number(s.latitude), lng: Number(s.longitude) });
    }
    const rentals = (await client.query(
      `SELECT rental_id,equipment_id,site_id,check_in_date,check_out_date,expected_return_date,status
         FROM rentals ORDER BY equipment_id, check_in_date`
    )).rows;

    // -- choose deterministic injection targets from active rentals ---------
    const active = rentals.filter((r) => r.status === 'active');
    const activeEquip = [...new Set(active.map((r) => r.equipment_id))].sort();
    const activeWithSite = [...new Set(active.filter((r) => r.site_id).map((r) => r.equipment_id))].sort();

    const zombieSet = new Set(activeEquip.slice(0, 6));
    const overworkedSet = new Set(activeEquip.slice(6, 10));
    const mismatchSet = new Set(
      activeWithSite.filter((id) => !zombieSet.has(id) && !overworkedSet.has(id)).slice(0, 3)
    );

    // -- generate telemetry -------------------------------------------------
    const prevEngine = new Map(); // carry random walk across an equipment's rentals
    let rows = 0;
    await client.query('BEGIN');
    for (const r of rentals) {
      const eq = equipMap.get(r.equipment_id);
      const profile = getProfile(eq.type);
      const start = new Date(r.check_in_date);
      let end = r.status === 'active'
        ? today
        : new Date(r.check_out_date || r.expected_return_date);
      if (end > today) end = today;
      if (end < start) continue;

      const base = r.site_id && siteMap.has(r.site_id) ? siteMap.get(r.site_id) : eq;

      for (let i = 0; i <= daysBetween(start, end); i++) {
        const d = addDays(start, i);
        const daysAgo = daysBetween(d, today);
        let reading = computeDay({ profile, prevEngine: prevEngine.get(r.equipment_id), rng });
        prevEngine.set(r.equipment_id, reading.engine_hrs);
        let pos = jitterPosition(base.lat, base.lng, rng);

        // ---- deliberate anomaly injections (only near-present days) ----
        if (zombieSet.has(r.equipment_id) && daysAgo <= 3) {
          reading = { engine_hrs: 0, idle_hrs: round2(rng() * 1.5), fuel_burn_liters: 0 };
        }
        if (overworkedSet.has(r.equipment_id) && daysAgo <= 6) {
          const engine = round2(eq.threshold + 1 + rng() * 2); // above threshold
          reading = { engine_hrs: engine, idle_hrs: round2(rng()), fuel_burn_liters: round2(engine * profile.fuelRate) };
        }
        if (mismatchSet.has(r.equipment_id) && daysAgo <= 3) {
          pos = { latitude: round2(base.lat + 0.3), longitude: round2(base.lng + 0.3) }; // ~40km off
        }

        await client.query(
          `INSERT INTO telemetry_daily(equipment_id,rental_id,date,engine_hrs,idle_hrs,fuel_burn_liters,latitude,longitude)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8)
           ON CONFLICT (equipment_id,date) DO UPDATE SET
             rental_id=EXCLUDED.rental_id, engine_hrs=EXCLUDED.engine_hrs, idle_hrs=EXCLUDED.idle_hrs,
             fuel_burn_liters=EXCLUDED.fuel_burn_liters, latitude=EXCLUDED.latitude,
             longitude=EXCLUDED.longitude, updated_at=NOW()`,
          [r.equipment_id, r.rental_id, isoDate(d), reading.engine_hrs, reading.idle_hrs,
           reading.fuel_burn_liters, pos.latitude, pos.longitude]
        );
        rows++;
      }
    }

    // -- maintenance_log for ~15-20% of equipment --------------------------
    const allEquip = [...equipMap.keys()];
    const REASONS = ['hydraulic_failure', 'engine_fault', 'awaiting_parts', 'brake_service', 'coolant_leak'];
    let mlogRows = 0;
    for (const id of allEquip) {
      if (rng() > 0.18) continue;
      const n = randInt(1, 3);
      for (let k = 0; k < n; k++) {
        const breakdown = rng() < 0.5;
        const startAgo = randInt(10, 160);
        const startT = addDays(today, -startAgo);
        const durHrs = breakdown ? randInt(12, 96) : randInt(2, 8);
        const endT = new Date(startT.getTime() + durHrs * 3600 * 1000);
        await client.query(
          `INSERT INTO maintenance_log(equipment_id,event_type,start_time,end_time,reason)
           VALUES($1,$2,$3,$4,$5)`,
          [id, breakdown ? 'breakdown' : 'scheduled_maintenance', startT.toISOString(),
           endT.toISOString(), breakdown ? pick(REASONS) : 'routine_service']
        );
        mlogRows++;
      }
    }

    await client.query('COMMIT');

    // -- verification -------------------------------------------------------
    console.log('=== telemetry backfill complete ===');
    console.log(`  telemetry_daily rows   ${rows}`);
    console.log(`  maintenance_log rows   ${mlogRows}`);
    console.log(`  injected zombie        ${[...zombieSet].join(', ')}`);
    console.log(`  injected overworked    ${[...overworkedSet].join(', ')}`);
    console.log(`  injected site_mismatch ${[...mismatchSet].join(', ')}`);

    // gap check: continuous daily rows per rental (no missing days)
    const gaps = await pool.query(
      `SELECT COUNT(*)::int AS n FROM (
         SELECT rental_id,
                MAX(date)-MIN(date)+1 AS span,
                COUNT(*) AS got
           FROM telemetry_daily WHERE rental_id IS NOT NULL GROUP BY rental_id
       ) t WHERE span <> got`
    );
    console.log(`  rentals with day gaps  ${gaps.rows[0].n} (expect 0)`);

    // one targeted query per injected anomaly type
    const zombie = await pool.query(
      `SELECT COUNT(DISTINCT equipment_id)::int n FROM (
         SELECT equipment_id, COUNT(*) c FROM telemetry_daily
          WHERE engine_hrs=0 AND date > CURRENT_DATE-5 GROUP BY equipment_id HAVING COUNT(*)>=3
       ) z`
    );
    const overworked = await pool.query(
      `SELECT COUNT(DISTINCT t.equipment_id)::int n FROM telemetry_daily t
         JOIN equipment e USING(equipment_id)
        WHERE t.engine_hrs > e.manufacturer_threshold_hrs AND t.date > CURRENT_DATE-8`
    );
    console.log('=== anomaly cases verifiable in data ===');
    console.log(`  zombie (>=3 zero days)   ${zombie.rows[0].n}`);
    console.log(`  overworked (>threshold)  ${overworked.rows[0].n}`);
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
