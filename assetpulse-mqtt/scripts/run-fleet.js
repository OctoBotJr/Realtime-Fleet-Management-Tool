'use strict';

/**
 * run-fleet.js
 * Spawn N device workers as child processes, keep them alive, aggregate stats.
 *
 * Usage: node scripts/run-fleet.js 50
 *
 * - Restarts crashed workers with a 2s backoff, max 3 restarts each
 * - Workers report each publish over IPC → fleet-wide message count
 * - Fleet stats every 30s; graceful shutdown on SIGINT
 */

const fs = require('fs');
const path = require('path');
const { fork } = require('child_process');

const WORKER = path.join(__dirname, '..', 'workers', 'device-worker.js');
const DEVICES_FILE = path.join(__dirname, '..', 'data', 'devices.json');
const RESTART_BACKOFF_MS = 2000;
const MAX_RESTARTS = 3;
const STATS_INTERVAL_MS = Number.parseInt(process.env.STATS_INTERVAL_MS || '30000', 10);

function parseCount(arg) {
  const n = Number.parseInt(arg, 10);
  if (!Number.isInteger(n) || n < 1) {
    console.error('Error: provide a positive integer, e.g. `node scripts/run-fleet.js 50`');
    process.exit(1);
  }
  return n;
}

function loadDevices() {
  try {
    return JSON.parse(fs.readFileSync(DEVICES_FILE, 'utf8'));
  } catch (e) {
    console.error(`Cannot read ${DEVICES_FILE} — run provision-devices.js first. (${e.message})`);
    process.exit(1);
  }
}

const count = parseCount(process.argv[2]);
const devices = loadDevices();
if (devices.length < count) {
  console.error(`Only ${devices.length} devices provisioned; requested ${count}. Provision more first.`);
  process.exit(1);
}

const fleet = devices.slice(0, count).map((d) => d.equipment_id);

// equipment_id -> { child, restarts, alive }
const workers = new Map();
let totalMessages = 0;
let shuttingDown = false;

function spawnWorker(equipmentId) {
  const child = fork(WORKER, [equipmentId], { stdio: ['inherit', 'inherit', 'inherit', 'ipc'] });

  const entry = workers.get(equipmentId) || { restarts: 0 };
  entry.child = child;
  entry.alive = true;
  workers.set(equipmentId, entry);

  child.on('message', (msg) => {
    if (msg && msg.type === 'published') totalMessages += 1;
  });

  child.on('exit', (code, signal) => {
    entry.alive = false;
    if (shuttingDown) return;

    console.warn(`[fleet] worker ${equipmentId} exited (code=${code} signal=${signal})`);
    if (entry.restarts >= MAX_RESTARTS) {
      console.error(`[fleet] worker ${equipmentId} exceeded ${MAX_RESTARTS} restarts — giving up`);
      return;
    }
    entry.restarts += 1;
    console.log(`[fleet] restarting ${equipmentId} in ${RESTART_BACKOFF_MS}ms (attempt ${entry.restarts}/${MAX_RESTARTS})`);
    // NOT unref'd: during the backoff gap all workers may be dead, and this timer
    // must keep the orchestrator's event loop alive so the restart actually fires.
    setTimeout(() => {
      if (!shuttingDown) spawnWorker(equipmentId);
    }, RESTART_BACKOFF_MS);
  });

  child.on('error', (err) => {
    console.error(`[fleet] worker ${equipmentId} process error: ${err.message}`);
  });
}

console.log(`[fleet] starting ${count} worker(s)…`);
for (const id of fleet) spawnWorker(id);

// ---- periodic fleet stats --------------------------------------------------
const statsTimer = setInterval(() => {
  let alive = 0;
  let dead = 0;
  for (const entry of workers.values()) entry.alive ? alive++ : dead++;
  console.log(
    `[fleet] stats — workers=${workers.size} alive=${alive} dead=${dead} messages_published=${totalMessages}`,
  );
}, STATS_INTERVAL_MS);
statsTimer.unref();

// ---- graceful shutdown -----------------------------------------------------
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(statsTimer);
  console.log(`\n[fleet] SIGINT — stopping ${workers.size} worker(s)…`);

  const pending = [];
  for (const [id, entry] of workers) {
    if (entry.child && entry.alive) {
      pending.push(
        new Promise((resolve) => {
          entry.child.once('exit', resolve);
          entry.child.kill('SIGTERM');
        }),
      );
    }
    void id;
  }

  const done = Promise.all(pending);
  const guard = new Promise((resolve) => setTimeout(resolve, 5000));
  Promise.race([done, guard]).then(() => {
    console.log(`[fleet] all workers stopped. total messages published=${totalMessages}`);
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// ---- never exit silently ---------------------------------------------------
process.on('unhandledRejection', (reason) => console.error('[fleet] unhandledRejection:', reason));
process.on('uncaughtException', (err) => console.error('[fleet] uncaughtException:', err));
