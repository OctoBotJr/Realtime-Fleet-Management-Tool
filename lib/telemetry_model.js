// Shared random-walk telemetry simulation. Used by both the historical backfill
// (scripts/backfill_telemetry.js) and the live worker (workers/telemetry_worker.js)
// so simulated data follows identical rules in both.

// Per-equipment-type behaviour profile.
//   engineBase  - typical engine hours in a full working day
//   engineVar   - daily variance band around the base
//   idleBase    - typical idle hours in a day
//   fuelRate    - liters burned per engine hour
const TYPE_PROFILES = {
  Excavator: { engineBase: 7.0, engineVar: 1.5, idleBase: 2.0, fuelRate: 15 },
  Bulldozer: { engineBase: 7.0, engineVar: 1.5, idleBase: 2.0, fuelRate: 18 },
  Crane:     { engineBase: 5.0, engineVar: 1.2, idleBase: 3.0, fuelRate: 10 },
  Grader:    { engineBase: 6.0, engineVar: 1.3, idleBase: 2.5, fuelRate: 12 },
  Loader:    { engineBase: 7.0, engineVar: 1.5, idleBase: 2.0, fuelRate: 14 },
  Compactor: { engineBase: 6.0, engineVar: 1.3, idleBase: 2.5, fuelRate: 11 },
};

const DEFAULT_PROFILE = { engineBase: 6.0, engineVar: 1.5, idleBase: 2.5, fuelRate: 13 };

function getProfile(type) {
  return TYPE_PROFILES[type] || DEFAULT_PROFILE;
}

// Deterministic PRNG (mulberry32) so a fixed seed reproduces the dataset.
function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round2 = (n) => Math.round(n * 100) / 100;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// One full simulated day of usage using a mean-reverting random walk.
//   prevEngine - yesterday's engine_hrs (carry the walk); null on first day.
// Returns { engine_hrs, idle_hrs, fuel_burn_liters }.
function computeDay({ profile, prevEngine, rng }) {
  const start = prevEngine == null ? profile.engineBase : prevEngine;
  const drift = (rng() - 0.5) * 2 * profile.engineVar; // random step
  let engine = start + drift * 0.5;
  engine += (profile.engineBase - engine) * 0.3; // pull back toward base
  engine = clamp(engine, 0, profile.engineBase + profile.engineVar + 2);

  // idle loosely inverse to engine, with natural slack (not a fixed shift length)
  let idle = profile.idleBase + (rng() - 0.5) * 2 - (engine - profile.engineBase) * 0.2;
  idle = clamp(idle, 0, 8);

  const fuel = engine * profile.fuelRate * (0.9 + rng() * 0.2); // ±10% noise

  return { engine_hrs: round2(engine), idle_hrs: round2(idle), fuel_burn_liters: round2(fuel) };
}

// Small increment for one live worker tick (accumulated through the day via
// INSERT ... ON CONFLICT DO UPDATE). Represents a fraction of an hour's work.
function tickIncrement({ profile, rng }) {
  const engine = round2(rng() * 0.4);
  const idle = round2(rng() * 0.2);
  const fuel = round2(engine * profile.fuelRate * (0.9 + rng() * 0.2));
  return { engine_hrs: engine, idle_hrs: idle, fuel_burn_liters: fuel };
}

// Position near a site's coordinates with small jitter (default ±0.01 degrees).
function jitterPosition(lat, lng, rng, jitter = 0.01) {
  return {
    latitude: round6(Number(lat) + (rng() - 0.5) * 2 * jitter),
    longitude: round6(Number(lng) + (rng() - 0.5) * 2 * jitter),
  };
}

const round6 = (n) => Math.round(n * 1e6) / 1e6;

module.exports = {
  TYPE_PROFILES,
  getProfile,
  makeRng,
  computeDay,
  tickIncrement,
  jitterPosition,
  round2,
  round6,
  clamp,
};
