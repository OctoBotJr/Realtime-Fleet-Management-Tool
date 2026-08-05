# AssetPulse — MQTT fleet simulation + Kafka bridge

Local-dev telemetry pipeline. Simulated equipment publish over MQTT (Mosquitto);
a bridge validates, dedups, enriches, and batches them into Kafka.

```
device-worker × N ──MQTT(QoS1)──► Mosquitto :1883 ──► bridge ──batch──► Kafka :9092
   telemetry/{id}                    telemetry/#          validate         telemetry.raw
   faults/{id}                       faults/#             dedup 60s        faults.raw
                                                          enrich (ingested_at, auth_method)
```

No build step. Node only. Dependencies: `mqtt`, `kafkajs`.

## Install

```bash
cd assetpulse-mqtt
npm install
```

## Run (in this order)

```bash
# 1. Provision N device identities → data/devices.json
node scripts/provision-devices.js 80

# 2. Create Kafka topics (telemetry.raw, faults.raw — 12 partitions, rf 1)
node scripts/create-topics.js

# 3. Start the bridge (connects to Mosquitto + Kafka, waits for messages)
node bridge/index.js

# 4. Start the fleet (10 workers, each publishing every 5s)
node scripts/run-fleet.js 10

# 5. Watch bridge throughput logs (every 10s):
#    [bridge] 10s — received=.. invalid=.. deduped=.. produced=.. dropped=..

# 6. Confirm enriched JSON landed in Kafka:
kafka-console-consumer.sh --topic telemetry.raw \
  --bootstrap-server localhost:9092 --from-beginning
```

## Prerequisites

- **Mosquitto** on `localhost:1883` (plaintext; auth is a later phase).
- **Kafka** (KRaft) on `localhost:9092`.

Override endpoints with env vars: `MQTT_URL`, `KAFKA_BROKERS`.

## Components

| File | Role |
| --- | --- |
| `scripts/provision-devices.js N` | Generate N devices (EQ0001…), 9 sites, 4 types → `data/devices.json` |
| `workers/device-worker.js EQ####` | One device; publishes telemetry every 5s, faults on the fault branch |
| `scripts/run-fleet.js N` | Spawn N workers, restart crashes (2s backoff, max 3), IPC stats every 30s, graceful SIGINT |
| `scripts/create-topics.js` | Create Kafka topics if absent |
| `bridge/index.js` | MQTT→Kafka: validate, dedup (60s TTL), enrich, batch (50 msg / 100ms), retry+drop |

## Notes

- Workers, bridge, and orchestrator are fully separate processes — none import
  another. Each runs standalone with a single `node` command.
- Every process installs `unhandledRejection` / `uncaughtException` handlers and
  never exits silently.
- Bridge startup is guarded by `require.main === module`, so its transform
  helpers (`validate`, `enrich`, dedup) are unit-testable without a live broker.
- Test-only env hooks: `FAULT_PROB` (worker fault rate, default `0.05`),
  `STATS_INTERVAL_MS` (orchestrator stats cadence, default `30000`).
