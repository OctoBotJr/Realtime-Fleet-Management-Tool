# AssetPulse

**Real-time fleet telemetry & asset-intelligence platform for heavy equipment.**

AssetPulse simulates a regional fleet of construction/mining machines (excavators,
dozers, graders, cranes), streams their telemetry through an MQTT → Kafka pipeline
into PostgreSQL, runs ML on top of it (demand forecasting, cost-optimized
reallocation, downtime prediction, anomaly detection), and surfaces everything in an
Apple-inspired React dashboard for dealers (fleet owners) and clients (renters).

It is a fully local, dependency-light stack — no cloud, no Docker required — meant to
demonstrate an end-to-end IIoT data platform on a single machine.

---

## Table of contents

- [Architecture](#architecture)
- [What's inside](#whats-inside)
- [Repository layout](#repository-layout)
- [Tech stack](#tech-stack)
- [Ingestion pipeline](#ingestion-pipeline)
- [Data model](#data-model)
- [Getting started](#getting-started)
- [Running the stack](#running-the-stack)
- [Environment variables](#environment-variables)
- [Script reference](#script-reference)
- [Verification status](#verification-status)
- [Roadmap](#roadmap)

---

## Architecture

Four layers: **edge/ingestion → streaming → storage + intelligence → presentation.**

```mermaid
flowchart LR
  subgraph Edge["Edge / Simulation"]
    DW["device-worker × N<br/>(edge/)"]
    KW["DB-driven producers<br/>(pipeline/producers)"]
  end

  MOSQ["Mosquitto<br/>:1883"]
  BR["Bridge<br/>validate · dedup · enrich · batch"]

  subgraph Stream["Streaming"]
    K[("Apache Kafka :9092<br/>telemetry.raw · faults.raw · anomalies.raw")]
    CONS["Consumers<br/>(pipeline/consumers)"]
  end

  PG[("PostgreSQL")]

  subgraph ML["Intelligence (Python)"]
    F["demand_forecast"]
    C["cost_optimizer"]
    D["downtime_predictor"]
    A["isolation_forest"]
  end

  WEB["React Dashboard<br/>frontend/ :5180"]

  DW -->|MQTT QoS1| MOSQ --> BR --> K
  KW --> K
  K --> CONS --> PG
  PG --> F & C & D & A
  F & C & D & A -->|scores · recs · anomalies| PG
  PG -.->|REST / mock| WEB
```

---

## What's inside

### Ingestion — two interchangeable synthetic sources
- **`edge/`** — realistic edge path. A provisioned fleet of device workers publishes
  telemetry over MQTT to Mosquitto; a single **bridge** validates every message,
  dedups (60s TTL), enriches (`ingested_at`, `auth_method`), batches, and produces to
  Kafka with retry/backoff. An orchestrator supervises the fleet (crash restart with
  backoff, IPC stats, graceful shutdown).
- **`pipeline/`** — DB-driven Kafka producers (`telemetry_worker`, `fault_worker`,
  `anomaly_worker`) plus matching consumers that persist to PostgreSQL, and the shared
  `lib/` (db, kafka client, geo, telemetry model) and `seed/` scripts.

### Storage
- **PostgreSQL** — 13-table relational model (equipment, sites, rentals, telemetry,
  faults, anomalies, demand scores, reallocation recommendations, requests…), see
  [`db/schema.sql`](db/schema.sql).

### Intelligence — Python ML services
| Service | Output |
| --- | --- |
| `demand_forecast.py` | Per-site/type demand scores → `demand_scores` |
| `cost_optimizer.py` | Utilization-lifting reallocation moves → `reallocation_recommendations` |
| `downtime_predictor.py` | XGBoost downtime risk (persisted `downtime_model.pkl`) |
| `isolation_forest_anomalies.py` | Unsupervised multivariate anomaly flags → `anomalies` |

### Presentation
- **`frontend/`** — React 18 + Vite + TypeScript + Tailwind dashboard. Apple-inspired
  design, full dark/light theming, Recharts visualizations, dealer & client
  workspaces, live-updating fleet grid, geofence + fault + reallocation views. Ships
  on a typed mock-data layer (`frontend/src/lib/mockApi.ts`) that mirrors the real API
  shape — swap that one file for live REST.

---

## Repository layout

```
caterpillar/
├── frontend/            # React + TS + Tailwind dashboard
├── edge/                # MQTT device fleet + MQTT→Kafka bridge (Node)
│   ├── scripts/         #   provision-devices · run-fleet · create-topics
│   ├── workers/         #   device-worker.js (one process per machine)
│   └── bridge/          #   index.js (validate · dedup · enrich · batch → Kafka)
├── pipeline/            # DB-driven Kafka backend (Node)
│   ├── lib/             #   shared: db · kafka_client · geo · telemetry_model
│   ├── producers/       #   telemetry / fault / anomaly producers
│   ├── consumers/       #   consumers → PostgreSQL
│   └── seed/            #   seed_reference_data · backfill_telemetry
├── ml/                  # Python ML (forecast · optimize · downtime · anomaly)
├── db/                  # schema.sql
├── infra/               # mosquitto/broker.conf
├── docs/                # PROJECT_CONTEXT · notes
└── package.json         # root orchestration scripts
```

---

## Tech stack

| Layer | Technology |
| --- | --- |
| Messaging (edge) | MQTT — Eclipse Mosquitto |
| Streaming | Apache Kafka (KRaft mode) via `kafkajs` |
| Storage | PostgreSQL via `pg` / `psycopg2` |
| Backend runtime | Node.js (CommonJS) |
| ML | Python · pandas · scikit-learn · XGBoost |
| Frontend | React 18 · Vite · TypeScript · Tailwind · Recharts · Framer Motion |

---

## Ingestion pipeline

The MQTT bridge is the resilient core of the edge path — it never crashes on bad
input and never loses the whole batch on a transient Kafka error.

```mermaid
flowchart TD
  M["MQTT message<br/>telemetry/# · faults/#"] --> P{"JSON parse ok?"}
  P -- no --> L1["log raw · skip"]
  P -- yes --> V{"schema valid?"}
  V -- no --> L2["log reason · skip"]
  V -- yes --> DD{"seen in 60s<br/>dedup window?"}
  DD -- yes --> L3["count deduped · skip"]
  DD -- no --> EN["enrich<br/>+ ingested_at<br/>+ auth_method"]
  EN --> BUF["batch buffer"]
  BUF -->|"≥ 50 msgs or every 100ms"| FL["flush → producer.sendBatch()"]
  FL --> OK{"produced?"}
  OK -- yes --> KT["telemetry.raw / faults.raw"]
  OK -- "no (retry 200/400/800ms ×3)" --> DR["log · drop batch<br/>(bridge stays up)"]
```

Every message is keyed by `equipment_id` in Kafka; telemetry routes to
`telemetry.raw`, faults to `faults.raw`. Throughput (received / invalid / deduped /
produced / dropped) is logged every 10s.

---

## Data model

Core relational schema (subset — full definition in `db/schema.sql`):

```mermaid
erDiagram
  LESSORS   ||--o{ EQUIPMENT : owns
  SITES     ||--o{ EQUIPMENT : hosts
  LESSEES   ||--o{ RENTALS : signs
  EQUIPMENT ||--o{ RENTALS : "leased in"
  EQUIPMENT ||--o{ TELEMETRY_DAILY : reports
  EQUIPMENT ||--o{ FAULT_EVENTS : raises
  EQUIPMENT ||--o{ ANOMALIES : flags
  LESSEES   ||--o{ OPERATORS : employs
  EQUIPMENT ||--o{ REALLOCATION_RECOMMENDATIONS : targets

  EQUIPMENT {
    string equipment_id PK
    string type
    string status
    float  current_latitude
    float  current_longitude
  }
  SITES {
    string site_id PK
    float  latitude
    float  longitude
  }
  RENTALS {
    string rental_id PK
    string equipment_id FK
    string lessee_id FK
  }
  TELEMETRY_DAILY {
    string equipment_id FK
    date   day
    float  engine_hours
    float  utilization_pct
  }
  FAULT_EVENTS {
    string equipment_id FK
    string fault_code
    string severity
  }
```

---

## Getting started

### Prerequisites

| Dependency | Port | Notes |
| --- | --- | --- |
| Node.js ≥ 18 | — | backend + frontend |
| Python ≥ 3.10 | — | ML services |
| PostgreSQL | 5432 | primary store |
| Apache Kafka (KRaft) | 9092 | streaming |
| Eclipse Mosquitto | 1883 | MQTT broker (`infra/mosquitto/broker.conf`) |

### Install

```bash
# 1. Root Node deps (pipeline: producers, consumers, seed)
npm install

# 2. Python ML deps
pip install -r ml/requirements.txt

# 3. MQTT edge simulation
cd edge && npm install && cd ..

# 4. Frontend
cd frontend && npm install && cd ..
```

### Initialize the database

```bash
npm run schema          # apply db/schema.sql
npm run seed            # seed reference data + backfill historical telemetry
```

---

## Running the stack

Start infrastructure first (Postgres, Kafka on :9092, Mosquitto on :1883), then:

### A) Kafka pipeline (DB-driven producers + consumers)

```bash
npm run kafka-pipeline   # all producers + consumers together
# or granularly:
npm run producers        # telemetry / fault / anomaly producers
npm run consumers        # matching consumers → PostgreSQL
```

### B) MQTT edge fleet + bridge

```bash
# from repo root (npm passthroughs), or cd edge and call node directly
npm run edge:provision -- 80   # → edge/data/devices.json
npm run edge:topics            # telemetry.raw, faults.raw (12 partitions)
npm run edge:bridge            # MQTT → Kafka bridge
npm run edge:fleet -- 10       # 10 devices publishing every 5s
```

### C) ML services (on demand or scheduled)

```bash
npm run forecast             # demand forecast → demand_scores
npm run optimize             # reallocation recommendations
npm run predict-downtime     # XGBoost downtime risk
npm run anomaly-isolation    # isolation-forest anomalies
```

### D) Frontend

```bash
npm run web                  # http://localhost:5180  (alias for frontend dev server)
```

Demo logins: `dealer@assetpulse.com` / `cat1234` · `client@assetpulse.com` / `cat1234`.

---

## Environment variables

Read from a root `.env` (via `dotenv`):

| Variable | Used by | Default |
| --- | --- | --- |
| `PGHOST` `PGPORT` `PGDATABASE` `PGUSER` `PGPASSWORD` | Node + Python DB access | standard libpq |
| `KAFKA_BROKERS` | bridge / topic admin | `localhost:9092` |
| `MQTT_URL` | bridge / device workers | `mqtt://localhost:1883` |
| `TELEMETRY_INTERVAL_MS` | telemetry producer | `30000` |
| `FAULT_PROB` | device worker (test hook) | `0.05` |
| `STATS_INTERVAL_MS` | fleet orchestrator (test hook) | `30000` |

---

## Script reference

Root `package.json`:

| Script | Action |
| --- | --- |
| `npm run schema` | Apply `db/schema.sql` |
| `npm run seed` | Seed reference data + backfill telemetry |
| `npm run producers` | Run telemetry/fault/anomaly Kafka producers |
| `npm run consumers` | Run Kafka consumers → PostgreSQL |
| `npm run kafka-pipeline` | Producers + consumers together |
| `npm run forecast` | Demand forecast ML |
| `npm run optimize` | Cost-optimized reallocation ML |
| `npm run predict-downtime` | Downtime prediction (add `-retrain` to retrain) |
| `npm run anomaly-isolation` | Isolation-forest anomaly detection |
| `npm run web` | Start the frontend dev server (:5180) |
| `npm run edge:provision -- N` | Provision N MQTT devices |
| `npm run edge:topics` | Create Kafka topics for the bridge |
| `npm run edge:bridge` | Start the MQTT→Kafka bridge |
| `npm run edge:fleet -- N` | Launch N MQTT device workers |

---

## Verification status

The MQTT edge pipeline is verified live against a real Mosquitto broker:

- ✅ Provisioning — even type/site distribution
- ✅ Device worker — telemetry + fault publish, correct payload schema, QoS 1
- ✅ Orchestrator — spawn, IPC stats, crash-restart (2s backoff), graceful shutdown
- ✅ Bridge transform logic — schema validation, dedup + TTL sweep, enrichment
   (18/18 offline unit checks)

Kafka-dependent end-to-end (`create-topics` → produce → consume) runs once a broker
is available on `:9092`.

---

## Roadmap

- MQTT authentication (per-device credentials; bridge already stamps `auth_method`)
- Wire `frontend/` to the live REST/WebSocket API (replace `mockApi.ts`)
- Schedule ML services (cron) instead of manual runs
- Consumer-side dead-letter topic for invalid/dropped messages
