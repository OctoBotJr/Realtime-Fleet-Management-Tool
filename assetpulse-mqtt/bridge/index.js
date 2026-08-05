'use strict';

/**
 * bridge/index.js
 * MQTT → Kafka bridge. Single privileged process.
 *
 *   MQTT  telemetry/#, faults/#   (QoS 1)
 *     → validate → dedup → enrich → batch → Kafka  telemetry.raw / faults.raw
 *
 * Resilient: malformed/invalid messages are logged and skipped (never crash);
 * Kafka produce failures retry with backoff then drop the batch (never crash).
 *
 * Run:  node bridge/index.js
 * The live wiring only starts when executed directly (require.main === module),
 * so the pure transform helpers can be unit-tested in isolation.
 *
 * This process never imports the workers or the orchestrator.
 */

// Silence kafkajs v2 partitioner migration notice (we use the modern default).
process.env.KAFKAJS_NO_PARTITIONER_WARNING = process.env.KAFKAJS_NO_PARTITIONER_WARNING || '1';

const mqtt = require('mqtt');
const { Kafka } = require('kafkajs');

// ---- config ----------------------------------------------------------------
const BROKER_URL = process.env.MQTT_URL || 'mqtt://localhost:1883';
const KAFKA_BROKERS = (process.env.KAFKA_BROKERS || 'localhost:9092').split(',');

const DEDUP_TTL_MS = 60000;
const DEDUP_SWEEP_MS = 10000;
const BATCH_MAX = 50;
const BATCH_FLUSH_MS = 100;
const THROUGHPUT_MS = 10000;
const RETRY_BACKOFFS = [200, 400, 800]; // 3 retries after the first attempt

const TOPIC_MAP = [
  { prefix: 'telemetry/', kafkaTopic: 'telemetry.raw' },
  { prefix: 'faults/', kafkaTopic: 'faults.raw' },
];

// ---- state -----------------------------------------------------------------
const dedup = new Map(); // key `${equipment_id}:${timestamp}` -> firstSeenMs
let buffer = []; // [{ kafkaTopic, key, value }]
let producerReady = false;
let shuttingDown = false;

const win = { received: 0, invalid: 0, deduped: 0, produced: 0, dropped: 0 };

// producer is constructed here (no network) — it only connects inside main()
const kafka = new Kafka({ clientId: 'assetpulse-bridge', brokers: KAFKA_BROKERS });
const producer = kafka.producer({ allowAutoTopicCreation: false });

// ---- pure helpers (unit-testable) -----------------------------------------
const STATUSES = new Set(['active', 'idle', 'offline']);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isStr = (v) => typeof v === 'string';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Returns null when valid, otherwise a human-readable reason string. */
function validate(m) {
  if (typeof m !== 'object' || m === null) return 'payload is not an object';
  if (!isStr(m.equipment_id)) return 'equipment_id missing/not string';
  if (!isStr(m.timestamp)) return 'timestamp missing/not string';
  if (!isStr(m.site_id)) return 'site_id missing/not string';
  if (!isStr(m.type)) return 'type missing/not string';
  if (!isNum(m.engine_hours)) return 'engine_hours missing/not number';
  if (!isNum(m.idle_hours_today)) return 'idle_hours_today missing/not number';
  if (!isNum(m.utilization_pct)) return 'utilization_pct missing/not number';
  if (typeof m.gps !== 'object' || m.gps === null) return 'gps missing/not object';
  if (!isNum(m.gps.lat) || !isNum(m.gps.lon)) return 'gps.lat/lon missing/not number';
  if (!(m.fault_code === null || isStr(m.fault_code))) return 'fault_code not string|null';
  if (!isStr(m.status) || !STATUSES.has(m.status)) return 'status invalid';
  return null;
}

function kafkaTopicFor(mqttTopic) {
  const match = TOPIC_MAP.find((t) => mqttTopic.startsWith(t.prefix));
  return match ? match.kafkaTopic : null;
}

function enrich(msg) {
  return {
    ...msg,
    ingested_at: new Date().toISOString(),
    auth_method: 'plaintext', // updated once auth is added
  };
}

// ---- dedup -----------------------------------------------------------------
function seenBefore(key) {
  if (dedup.has(key)) return true;
  dedup.set(key, Date.now());
  return false;
}
function sweepDedup(now = Date.now()) {
  const cutoff = now - DEDUP_TTL_MS;
  for (const [key, ts] of dedup) {
    if (ts < cutoff) dedup.delete(key);
  }
}

// ---- message handling ------------------------------------------------------
function onMessage(topic, raw) {
  win.received += 1;

  let msg;
  try {
    msg = JSON.parse(raw.toString());
  } catch (_) {
    win.invalid += 1;
    console.warn(`[bridge] malformed JSON on ${topic}: ${raw.toString().slice(0, 200)}`);
    return;
  }

  const reason = validate(msg);
  if (reason) {
    win.invalid += 1;
    console.warn(`[bridge] invalid message on ${topic} (${reason})`);
    return;
  }

  const dedupKey = `${msg.equipment_id}:${msg.timestamp}`;
  if (seenBefore(dedupKey)) {
    win.deduped += 1;
    console.log(`[bridge] duplicate skipped ${dedupKey}`);
    return;
  }

  const kafkaTopic = kafkaTopicFor(topic);
  if (!kafkaTopic) {
    win.invalid += 1;
    console.warn(`[bridge] no kafka mapping for topic ${topic}`);
    return;
  }

  buffer.push({ kafkaTopic, key: msg.equipment_id, value: JSON.stringify(enrich(msg)) });
  if (buffer.length >= BATCH_MAX) flush().catch(() => {});
}

// ---- batching + produce ----------------------------------------------------
async function flush() {
  if (!producerReady || buffer.length === 0) return;
  const batch = buffer;
  buffer = [];

  const byTopic = new Map();
  for (const m of batch) {
    if (!byTopic.has(m.kafkaTopic)) byTopic.set(m.kafkaTopic, []);
    byTopic.get(m.kafkaTopic).push({ key: m.key, value: m.value });
  }
  const topicMessages = [...byTopic.entries()].map(([topic, messages]) => ({ topic, messages }));

  await sendWithRetry(topicMessages, batch.length);
}

async function sendWithRetry(topicMessages, count) {
  for (let attempt = 0; attempt <= RETRY_BACKOFFS.length; attempt++) {
    try {
      await producer.sendBatch({ topicMessages });
      win.produced += count;
      return;
    } catch (err) {
      if (attempt < RETRY_BACKOFFS.length) {
        const delay = RETRY_BACKOFFS[attempt];
        console.warn(`[bridge] produce attempt ${attempt + 1} failed (${err.message}) — retrying in ${delay}ms`);
        await sleep(delay);
      } else {
        win.dropped += count;
        console.error(`[bridge] produce failed after ${RETRY_BACKOFFS.length} retries — dropping ${count} message(s): ${err.message}`);
      }
    }
  }
}

// ---- live wiring (only when run directly) ----------------------------------
function main() {
  const client = mqtt.connect(BROKER_URL, {
    clientId: `bridge-${process.pid}`,
    reconnectPeriod: 2000,
    connectTimeout: 10000,
    clean: true,
  });

  client.on('connect', () => {
    console.log(`[bridge] MQTT connected → ${BROKER_URL}`);
    client.subscribe('telemetry/#', { qos: 1 }, (err) =>
      err ? console.error(`[bridge] subscribe telemetry/# failed: ${err.message}`) : console.log('[bridge] subscribed telemetry/# (QoS 1)'),
    );
    client.subscribe('faults/#', { qos: 1 }, (err) =>
      err ? console.error(`[bridge] subscribe faults/# failed: ${err.message}`) : console.log('[bridge] subscribed faults/# (QoS 1)'),
    );
  });
  client.on('reconnect', () => console.log('[bridge] MQTT reconnecting…'));
  client.on('offline', () => console.log('[bridge] MQTT offline'));
  client.on('error', (err) => console.error(`[bridge] MQTT error: ${err.message}`));
  client.on('message', onMessage);

  const flushTimer = setInterval(() => flush().catch(() => {}), BATCH_FLUSH_MS);
  const sweepTimer = setInterval(() => sweepDedup(), DEDUP_SWEEP_MS);
  const throughputTimer = setInterval(() => {
    console.log(
      `[bridge] 10s — received=${win.received} invalid=${win.invalid} deduped=${win.deduped} produced=${win.produced} dropped=${win.dropped} (buffer=${buffer.length} dedup=${dedup.size})`,
    );
    win.received = win.invalid = win.deduped = win.produced = win.dropped = 0;
  }, THROUGHPUT_MS);

  async function start() {
    await producer.connect();
    producerReady = true;
    console.log(`[bridge] Kafka producer connected → ${KAFKA_BROKERS.join(',')}`);
  }

  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[bridge] ${signal} — draining…`);
    clearInterval(flushTimer);
    clearInterval(sweepTimer);
    clearInterval(throughputTimer);
    try {
      await flush();
    } catch (err) {
      console.error(`[bridge] final flush error: ${err.message}`);
    }
    try {
      await producer.disconnect();
    } catch (_) {
      /* ignore */
    }
    client.end(true, () => {
      console.log('[bridge] stopped.');
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 4000).unref();
  }
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  start().catch((err) => {
    console.error(`[bridge] failed to start Kafka producer: ${err.message}`);
    process.exit(1);
  });
}

// ---- never exit silently ---------------------------------------------------
process.on('unhandledRejection', (reason) => console.error('[bridge] unhandledRejection:', reason));
process.on('uncaughtException', (err) => console.error('[bridge] uncaughtException:', err));

if (require.main === module) main();

module.exports = { validate, kafkaTopicFor, enrich, seenBefore, sweepDedup, dedup, DEDUP_TTL_MS };
