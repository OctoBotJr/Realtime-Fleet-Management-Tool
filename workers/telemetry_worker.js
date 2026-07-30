// Worker 1 - live telemetry.
// Every tick: for each rented equipment, accumulate today's telemetry_daily row
// via INSERT ... ON CONFLICT DO UPDATE, and update the equipment's live position.

const { pool } = require('../lib/db');
const { getProfile, tickIncrement, jitterPosition } = require('../lib/telemetry_model');

const INTERVAL = Number(process.env.TELEMETRY_INTERVAL_MS || 30000);
const log = (...a) => console.log(new Date().toISOString(), ...a);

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

    let updated = 0;
    for (const row of rows) {
      const profile = getProfile(row.type);
      const inc = tickIncrement({ profile, rng: Math.random });
      const baseLat = row.site_lat ?? row.current_latitude;
      const baseLng = row.site_lng ?? row.current_longitude;
      const pos = jitterPosition(baseLat, baseLng, Math.random);

      await pool.query(
        `INSERT INTO telemetry_daily(equipment_id,rental_id,date,engine_hrs,idle_hrs,fuel_burn_liters,latitude,longitude)
         VALUES($1,$2,CURRENT_DATE,$3,$4,$5,$6,$7)
         ON CONFLICT (equipment_id,date) DO UPDATE SET
           engine_hrs = telemetry_daily.engine_hrs + EXCLUDED.engine_hrs,
           idle_hrs = telemetry_daily.idle_hrs + EXCLUDED.idle_hrs,
           fuel_burn_liters = telemetry_daily.fuel_burn_liters + EXCLUDED.fuel_burn_liters,
           latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude,
           rental_id = COALESCE(telemetry_daily.rental_id, EXCLUDED.rental_id),
           updated_at = NOW()`,
        [row.equipment_id, row.rental_id, inc.engine_hrs, inc.idle_hrs, inc.fuel_burn_liters,
         pos.latitude, pos.longitude]
      );
      await pool.query(
        'UPDATE equipment SET current_latitude=$1, current_longitude=$2 WHERE equipment_id=$3',
        [pos.latitude, pos.longitude, row.equipment_id]
      );
      updated++;
    }
    log(`telemetry tick: updated ${updated} rented equipment`);
  } catch (e) {
    log('telemetry tick ERROR:', e.message);
  }
}

log(`telemetry_worker started, interval ${INTERVAL}ms`);
tick();
const timer = setInterval(tick, INTERVAL);
process.on('SIGINT', () => { clearInterval(timer); pool.end().finally(() => process.exit(0)); });
process.on('SIGTERM', () => { clearInterval(timer); pool.end().finally(() => process.exit(0)); });
