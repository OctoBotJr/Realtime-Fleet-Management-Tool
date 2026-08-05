'use strict';

/**
 * device-worker.js
 * Simulate a single piece of equipment. Publishes telemetry every 5s over MQTT.
 *
 * Usage: node workers/device-worker.js EQ0042
 *
 * - Reads its own config from data/devices.json
 * - Publishes to telemetry/{equipment_id} (QoS 1) every 5s
 * - If fault_code is non-null, ALSO publishes to faults/{equipment_id} (QoS 1)
 * - Reports each publish to the orchestrator via IPC (when forked)
 *
 * This process never imports the bridge or the orchestrator.
 */

const fs = require('fs');
const path = require('path');
const mqtt = require('mqtt');

const BROKER_URL = process.env.MQTT_URL || 'mqtt://localhost:1883';
const PUBLISH_INTERVAL_MS = 5000;
const FAULT_CODES = ['E001', 'E002', 'E003', 'E004', 'E005'];
// Spec: fault present 5% of ticks. Overridable via env for testing only.
const FAULT_PROB = Number.parseFloat(process.env.FAULT_PROB ?? '0.05');

// Base GPS per site — worker random-walks around its site's coordinate.
const SITE_COORDS = {
  site_01: { lat: -31.9505, lon: 115.8605 },
  site_02: { lat: -32.0397, lon: 115.8613 },
  site_03: { lat: -33.8688, lon: 151.2093 },
  site_04: { lat: -37.8136, lon: 144.9631 },
  site_05: { lat: -27.4698, lon: 153.0251 },
  site_06: { lat: -34.9285, lon: 138.6007 },
  site_07: { lat: -23.698, lon: 133.8807 },
  site_08: { lat: -20.7256, lon: 139.4927 },
  site_09: { lat: -42.8821, lon: 147.3272 },
};

// ---- helpers ---------------------------------------------------------------
const rand = (min, max) => min + Math.random() * (max - min);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const round = (n, d = 2) => Number(n.toFixed(d));

function loadConfig(equipmentId) {
  const file = path.join(__dirname, '..', 'data', 'devices.json');
  let devices;
  try {
    devices = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    console.error(`[${equipmentId}] cannot read ${file} — run provision-devices.js first. (${e.message})`);
    process.exit(1);
  }
  const cfg = devices.find((d) => d.equipment_id === equipmentId);
  if (!cfg) {
    console.error(`[${equipmentId}] not found in devices.json`);
    process.exit(1);
  }
  return cfg;
}

// ---- main ------------------------------------------------------------------
const equipmentId = process.argv[2];
if (!equipmentId) {
  console.error('Usage: node workers/device-worker.js <equipment_id>');
  process.exit(1);
}

const cfg = loadConfig(equipmentId);
const base = SITE_COORDS[cfg.site_id] || { lat: 0, lon: 0 };

// mutable simulation state
const state = {
  engineHours: rand(500, 15000),
  idleHoursToday: rand(0, 3),
  utilization: rand(30, 90),
  lat: base.lat + rand(-0.002, 0.002),
  lon: base.lon + rand(-0.002, 0.002),
};

let published = 0;
let timer = null;
let shuttingDown = false;

const client = mqtt.connect(BROKER_URL, {
  clientId: `worker-${equipmentId}-${process.pid}`,
  reconnectPeriod: 2000,
  connectTimeout: 10000,
  clean: true,
});

client.on('connect', () => {
  console.log(`[${equipmentId}] connected to ${BROKER_URL}`);
  if (!timer) {
    tick(); // publish immediately, then on interval
    timer = setInterval(tick, PUBLISH_INTERVAL_MS);
  }
});
client.on('reconnect', () => console.log(`[${equipmentId}] reconnecting…`));
client.on('offline', () => console.log(`[${equipmentId}] offline`));
client.on('error', (err) => console.error(`[${equipmentId}] mqtt error: ${err.message}`));

function buildPayload() {
  // drift the simulated signals
  state.utilization = clamp(state.utilization + rand(-2, 2), 0, 100);
  state.idleHoursToday = clamp(state.idleHoursToday + rand(-0.05, 0.1), 0, 8);
  state.lat = clamp(state.lat + rand(-0.0004, 0.0004), base.lat - 0.05, base.lat + 0.05);
  state.lon = clamp(state.lon + rand(-0.0004, 0.0004), base.lon - 0.05, base.lon + 0.05);

  let status;
  if (state.utilization < 3) status = 'offline';
  else if (state.utilization < 22) status = 'idle';
  else status = 'active';

  // engine hours accrue only while running (compressed sim time: ~1 min / tick)
  if (status !== 'offline') state.engineHours += 5 / 60;

  const faultCode = Math.random() < FAULT_PROB ? FAULT_CODES[Math.floor(Math.random() * FAULT_CODES.length)] : null;

  return {
    equipment_id: cfg.equipment_id,
    timestamp: new Date().toISOString(),
    site_id: cfg.site_id,
    type: cfg.type,
    engine_hours: round(state.engineHours, 3),
    idle_hours_today: round(state.idleHoursToday, 2),
    utilization_pct: round(state.utilization, 1),
    gps: { lat: round(state.lat, 6), lon: round(state.lon, 6) },
    fault_code: faultCode,
    status,
  };
}

function publish(topic, payload) {
  client.publish(topic, JSON.stringify(payload), { qos: 1 }, (err) => {
    if (err) {
      console.error(`[${equipmentId}] publish failed on ${topic}: ${err.message}`);
      return;
    }
    published += 1;
    console.log(`${payload.timestamp} ${equipmentId} → ${topic} fault=${payload.fault_code ?? 'none'}`);
    if (process.send) {
      try {
        process.send({ type: 'published', equipment_id: equipmentId, topic });
      } catch (_) {
        /* IPC channel closed during shutdown — ignore */
      }
    }
  });
}

function tick() {
  if (shuttingDown || !client.connected) return;
  const payload = buildPayload();
  publish(`telemetry/${equipmentId}`, payload);
  if (payload.fault_code) publish(`faults/${equipmentId}`, payload);
}

// ---- graceful shutdown -----------------------------------------------------
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[${equipmentId}] ${signal} — shutting down (published ${published})`);
  if (timer) clearInterval(timer);
  client.end(false, () => process.exit(0));
  // hard stop if broker never acks the disconnect
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// ---- never exit silently ---------------------------------------------------
process.on('unhandledRejection', (reason) => {
  console.error(`[${equipmentId}] unhandledRejection:`, reason);
});
process.on('uncaughtException', (err) => {
  console.error(`[${equipmentId}] uncaughtException:`, err);
  // let the orchestrator restart us
  process.exit(1);
});
