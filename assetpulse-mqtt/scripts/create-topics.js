'use strict';

/**
 * create-topics.js
 * Create the Kafka topics the bridge produces to, if they don't already exist.
 *
 * Usage: node scripts/create-topics.js
 *
 *   telemetry.raw → 12 partitions, replication factor 1
 *   faults.raw    → 12 partitions, replication factor 1
 */

const { Kafka } = require('kafkajs');

const BROKERS = (process.env.KAFKA_BROKERS || 'localhost:9092').split(',');
const TOPICS = [
  { topic: 'telemetry.raw', numPartitions: 12, replicationFactor: 1 },
  { topic: 'faults.raw', numPartitions: 12, replicationFactor: 1 },
];

async function main() {
  const kafka = new Kafka({ clientId: 'assetpulse-topic-admin', brokers: BROKERS });
  const admin = kafka.admin();

  await admin.connect();
  console.log(`[topics] connected to Kafka at ${BROKERS.join(',')}`);

  try {
    const existing = new Set(await admin.listTopics());
    const toCreate = TOPICS.filter((t) => !existing.has(t.topic));

    for (const t of TOPICS) {
      if (existing.has(t.topic)) {
        console.log(`[topics] already exists: ${t.topic}`);
      }
    }

    if (toCreate.length === 0) {
      console.log('[topics] nothing to create — all topics present.');
    } else {
      await admin.createTopics({ topics: toCreate, waitForLeaders: true });
      for (const t of toCreate) {
        console.log(`[topics] created: ${t.topic} (partitions=${t.numPartitions}, rf=${t.replicationFactor})`);
      }
    }
  } finally {
    await admin.disconnect();
  }
}

main().catch((err) => {
  console.error(`[topics] failed: ${err.message}`);
  process.exit(1);
});
