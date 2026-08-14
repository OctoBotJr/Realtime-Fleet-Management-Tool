// Phase 2 - Synthetic reference data.
// Reproducible via fixed seeds. Populates lessors, lessees, sites, operators,
// equipment and rentals, with deliberate data-quality issues baked in
// (Ghost Rental / Stranded Asset / Overdue) for downstream anomaly detection.

const { faker } = require('@faker-js/faker');
const { pool } = require('../lib/db');
const { makeRng } = require('../lib/telemetry_model');

faker.seed(1234);
const rng = makeRng(42);

// ---- deterministic helpers -------------------------------------------------
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
const randInt = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const pad = (n, w) => String(n).padStart(w, '0');
const DAY_MS = 86400000;
const today = new Date();
today.setHours(0, 0, 0, 0);
// local calendar date (not UTC) so DATE columns match Postgres CURRENT_DATE
const isoDate = (d) => [d.getFullYear(), pad(d.getMonth() + 1, 2), pad(d.getDate(), 2)].join('-');
const addDays = (d, n) => new Date(d.getTime() + n * DAY_MS);

// ---- static config ---------------------------------------------------------
const EQUIP_TYPES = ['Excavator', 'Bulldozer', 'Crane', 'Grader', 'Loader', 'Compactor'];
const TYPE_RATES = {
  Excavator: [700, 950], Bulldozer: [650, 900], Crane: [1000, 1500],
  Grader: [500, 750], Loader: [450, 650], Compactor: [400, 600],
};
const TYPE_WEAR = {
  Excavator: [35, 55], Bulldozer: [30, 50], Crane: [40, 60],
  Grader: [25, 40], Loader: [20, 35], Compactor: [18, 30],
};
// three geographic clusters (~within 100km radius each)
const REGIONS = [
  { name: 'Perth Metro', lat: -31.95, lng: 115.86 },
  { name: 'Pilbara', lat: -22.60, lng: 117.80 },
  { name: 'Goldfields', lat: -30.75, lng: 121.47 },
];

const COUNTS = { lessees: 6, sites: 12, operators: 25, equipment: 80 };

async function main() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // clean slate so re-runs are reproducible
    await client.query(
      `TRUNCATE lessors,lessees,sites,operators,equipment,rentals,telemetry_daily,
        fault_events,anomalies,maintenance_log,demand_scores,
        reallocation_recommendations,requests RESTART IDENTITY CASCADE`
    );

    // -- lessors (2) --------------------------------------------------------
    const lessorIds = [];
    for (const name of ['Caterpillar Regional Dealer', `${faker.company.name()} Equipment Co`]) {
      const email = faker.internet.email({ firstName: name.split(' ')[0], provider: 'lessor.example' }).toLowerCase();
      const r = await client.query(
        'INSERT INTO lessors(name,email,password_hash) VALUES($1,$2,$3) RETURNING lessor_id',
        [name, email, faker.string.alphanumeric(60)]
      );
      lessorIds.push(r.rows[0].lessor_id);
    }

    // -- lessees ------------------------------------------------------------
    const lesseeIds = [];
    for (let i = 0; i < COUNTS.lessees; i++) {
      const company = `${faker.company.name()} ${pick(['Construction', 'Mining', 'Civil', 'Earthworks', 'Contractors'])}`;
      const email = faker.internet.email({ provider: `lessee${i}.example` }).toLowerCase();
      const r = await client.query(
        'INSERT INTO lessees(company_name,email,password_hash) VALUES($1,$2,$3) RETURNING lessee_id',
        [company, email, faker.string.alphanumeric(60)]
      );
      lesseeIds.push(r.rows[0].lessee_id);
    }

    // -- sites (clustered into regions) ------------------------------------
    const sites = [];
    for (let i = 1; i <= COUNTS.sites; i++) {
      const region = REGIONS[i % REGIONS.length];
      const site_id = `S${pad(i, 3)}`;
      const lat = round(region.lat + (rng() - 0.5) * 1.0, 6); // ±0.5deg ≈ ±55km
      const lng = round(region.lng + (rng() - 0.5) * 1.0, 6);
      const lessee_id = pick(lesseeIds);
      const name = `${region.name} ${pick(['North', 'South', 'East', 'West', 'Central'])} Site`;
      await client.query(
        'INSERT INTO sites(site_id,lessee_id,name,latitude,longitude) VALUES($1,$2,$3,$4,$5)',
        [site_id, lessee_id, name, lat, lng]
      );
      sites.push({ site_id, lessee_id, lat, lng });
    }

    // -- operators (some intentionally left off rentals via NULL injection) --
    const operatorIds = [];
    for (let i = 1; i <= COUNTS.operators; i++) {
      const operator_id = `OP${pad(i, 3)}`;
      await client.query(
        'INSERT INTO operators(operator_id,lessee_id,name) VALUES($1,$2,$3)',
        [operator_id, pick(lesseeIds), faker.person.fullName()]
      );
      operatorIds.push(operator_id);
    }

    // -- equipment ----------------------------------------------------------
    const equipment = [];
    for (let i = 1; i <= COUNTS.equipment; i++) {
      const equipment_id = `EQ${pad(i, 4)}`;
      const type = pick(EQUIP_TYPES);
      const [rlo, rhi] = TYPE_RATES[type];
      const [wlo, whi] = TYPE_WEAR[type];
      const home = pick(sites);
      const lat = round(home.lat + (rng() - 0.5) * 0.05, 6);
      const lng = round(home.lng + (rng() - 0.5) * 0.05, 6);
      await client.query(
        `INSERT INTO equipment(equipment_id,lessor_id,type,daily_rate,manufacturer_threshold_hrs,
           wear_cost_per_hr,current_latitude,current_longitude,status)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,'available')`,
        [equipment_id, pick(lessorIds), type, round(rlo + rng() * (rhi - rlo)),
         round(9.5 + rng(), 2), round(wlo + rng() * (whi - wlo)), lat, lng]
      );
      equipment.push({ equipment_id, type });
    }

    // -- rentals: sequential non-overlapping timeline per equipment ---------
    // Guarantees no telemetry_daily (equipment_id,date) collisions in backfill.
    // 1-4 rentals each; ~40% of equipment end on an ongoing (active) rental.
    const rentals = [];
    const rentedEquip = new Set();
    for (const eq of equipment) {
      const count = randInt(1, 4);
      const endsActive = rng() < 0.4;
      let cursor = addDays(today, -randInt(150, 180));
      for (let j = 0; j < count; j++) {
        const isLast = j === count - 1;
        const days = randInt(5, 45);
        const site = pick(sites);
        const operator = pick(operatorIds);

        if (isLast && endsActive) {
          // ongoing rental: started recently, not yet returned
          const checkIn = addDays(today, -randInt(1, Math.max(1, days - 1)));
          rentals.push({
            equipment_id: eq.equipment_id, site_id: site.site_id, operator_id: operator,
            check_in: checkIn, check_out: null, expected: addDays(checkIn, days),
            rental_days: days, status: 'active',
          });
          rentedEquip.add(eq.equipment_id);
          break;
        }

        const checkIn = cursor;
        const expected = addDays(checkIn, days);
        if (expected >= addDays(today, -3)) break; // no room left for a returned rental
        rentals.push({
          equipment_id: eq.equipment_id, site_id: site.site_id, operator_id: operator,
          check_in: checkIn, check_out: addDays(expected, randInt(-2, 3)),
          expected, rental_days: days, status: 'returned',
        });
        cursor = addDays(expected, randInt(3, 14));
        if (cursor >= addDays(today, -6)) break;
      }
    }

    // -- inject data-quality issues ----------------------------------------
    const activeIdx = rentals.map((r, i) => (r.status === 'active' ? i : -1)).filter((i) => i >= 0);
    const allIdx = rentals.map((_, i) => i);
    const shuffle = (a) => a.map((v) => [rng(), v]).sort((x, y) => x[0] - y[0]).map((p) => p[1]);

    // Ghost Rental: ~10% of all rentals get NULL operator
    for (const i of shuffle(allIdx).slice(0, Math.ceil(rentals.length * 0.10))) {
      rentals[i].operator_id = null;
    }
    // Stranded Asset: ~5% of ACTIVE rentals get NULL site (kept active)
    for (const i of shuffle(activeIdx).slice(0, Math.max(2, Math.ceil(activeIdx.length * 0.10)))) {
      rentals[i].site_id = null;
      rentals[i].status = 'active';
    }
    // Overdue: ~5% of ACTIVE rentals pushed past due but still active
    for (const i of shuffle(activeIdx).slice(0, Math.max(2, Math.ceil(activeIdx.length * 0.10)))) {
      rentals[i].expected = addDays(today, -randInt(3, 20));
      rentals[i].status = 'active';
    }

    for (const r of rentals) {
      await client.query(
        `INSERT INTO rentals(equipment_id,site_id,operator_id,check_in_date,check_out_date,
           expected_return_date,rental_days,status)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
        [r.equipment_id, r.site_id, r.operator_id, isoDate(r.check_in),
         r.check_out ? isoDate(r.check_out) : null, isoDate(r.expected), r.rental_days, r.status]
      );
    }

    // -- equipment status: rented (active) + a few maintenance --------------
    for (const id of rentedEquip) {
      await client.query('UPDATE equipment SET status=$1 WHERE equipment_id=$2', ['rented', id]);
    }
    const availableEquip = equipment.filter((e) => !rentedEquip.has(e.equipment_id));
    for (const e of shuffle(availableEquip.map((x) => x.equipment_id)).slice(0, 5)) {
      await client.query('UPDATE equipment SET status=$1 WHERE equipment_id=$2', ['maintenance', e]);
    }

    await client.query('COMMIT');

    // -- row counts ---------------------------------------------------------
    const tables = ['lessors', 'lessees', 'sites', 'operators', 'equipment', 'rentals'];
    console.log('=== reference data seeded ===');
    for (const t of tables) {
      const { rows } = await pool.query(`SELECT COUNT(*)::int AS n FROM ${t}`);
      console.log(`  ${t.padEnd(12)} ${rows[0].n}`);
    }
    const ghost = await pool.query("SELECT COUNT(*)::int n FROM rentals WHERE operator_id IS NULL");
    const stranded = await pool.query("SELECT COUNT(*)::int n FROM rentals WHERE site_id IS NULL AND status='active'");
    const overdue = await pool.query("SELECT COUNT(*)::int n FROM rentals WHERE status='active' AND expected_return_date < CURRENT_DATE");
    const rented = await pool.query("SELECT COUNT(*)::int n FROM equipment WHERE status='rented'");
    console.log('=== injected data-quality cases ===');
    console.log(`  ghost_rental (NULL operator)     ${ghost.rows[0].n}`);
    console.log(`  stranded_asset (NULL site,active) ${stranded.rows[0].n}`);
    console.log(`  overdue (active past due)         ${overdue.rows[0].n}`);
    console.log(`  equipment rented                  ${rented.rows[0].n}`);
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
