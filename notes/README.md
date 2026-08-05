# AssetPulse — Production Architecture & Roadmap

> Turning the Caterpillar hackathon build into a system that would survive a real fleet.

This document is a critical evaluation of the current AssetPulse prototype and a concrete plan to reshape it into a production-grade platform. It is written to be read by an engineer deciding whether the person behind it can architect real systems — so every recommendation is justified by a tradeoff, not by fashion.

---

## 0. The reframe that drives everything

The brief says "handle millions of users." That framing is wrong, and correcting it is the most important architectural decision in this document.

AssetPulse is a **B2B fleet-telemetry platform**. Its human users are dealers and lessees — realistically **thousands to low tens of thousands of accounts**, with modest read concurrency. That is not a hard scaling problem.

The real load is **machine-generated**: potentially **millions of pieces of equipment**, each emitting telemetry (GPS, engine hours, idle time, fault codes) on a seconds-to-minutes cadence. One million assets at one sample every 10 seconds is **~100,000 writes/second, ~8.6 billion rows/day**. That is a **write-heavy, time-series ingestion problem**, and it is the axis the entire architecture must be optimized for.

Everything below follows from this: the bottleneck is ingestion throughput and time-series storage/retention, *not* API request concurrency. Design for the machines; the humans are the easy part.

---

## 1. What to keep

Keep the parts that are correct and load-bearing. Do not rewrite for the sake of it.

- **PostgreSQL as the system of record.** The relational core (users, equipment, sites, assignments, faults, recommendations) is genuinely relational with strong consistency needs. Postgres is the right call. We extend it, not replace it (§3).
- **The domain model.** Equipment / sites / operators / faults / reallocation / anomalies is a clean, correct decomposition of the problem. The two-sided lessor↔lessee model is a real product insight. This is the strongest part of the build.
- **Kafka — but repurposed.** Right now it's decorative (consumers "optional"). The instinct to put a log between producers and consumers is correct *for telemetry ingestion*. Keep it and make it load-bearing (§3, §4). Decorative Kafka is worse than no Kafka; committed Kafka is the spine.
- **JWT-based auth — hardened.** The concept stays; the implementation is replaced (§2).
- **Anomaly detection as a concept.** Isolation Forest for unsupervised outliers is a reasonable v1. Keep the idea; change how and where it runs (§2, §5).
- **Geofencing math.** Haversine + radius is fine for v1. Keep it; move evaluation into the stream (§4).
- **React + Vite frontend and the CAT-branded design system.** The UI layer is fine. Only its data-fetching strategy changes (polling → push, §3).

---

## 2. What to remove or replace

These are the things that make it a demo. Each is a specific, defensible cut.

| Remove / replace | Why it's wrong | Do instead |
|---|---|---|
| **Committed secrets + plaintext demo users** | `GEMINI_API_KEY` and demo passwords live in files. This is a breach, not a shortcut. | Rotate the leaked key immediately, purge git history, move all secrets to a secrets manager (AWS Secrets Manager / Doppler / Vault). Seed test users via migration with hashed passwords behind an env flag. |
| **LLM as the reallocation optimizer** | Reallocation is a *deterministic constrained optimization* (min-cost assignment). An LLM is non-deterministic, unbounded-latency, quota-limited (the 429s prove it), and unauditable. It cannot guarantee a constraint. | Replace with a real solver — min-cost flow / linear program (OR-Tools). The LLM only *explains* the solver's output in natural language (§5). This is the single sharpest architectural correction in the project. |
| **Synchronous Python-over-HTTP anomaly trigger** (`GET /run-isolation-forest`) | A `GET` with side effects that blocks the request thread while spawning a Python process. It won't survive concurrency and violates HTTP semantics. | Anomaly detection becomes an async stream consumer / scheduled worker writing to the `anomalies` table (§4). |
| **Polling (`usePoll`)** | N clients polling M endpoints every few seconds is O(N·M) wasted load and stale-by-design. | Server-Sent Events pushed from Redis pub/sub (§4). One-directional dashboard updates don't need WebSockets. |
| **JWT in `localStorage`** | XSS-exfiltratable. Storing `role` client-side and trusting it for routing is authz theater. | `httpOnly`, `Secure`, `SameSite` cookies; short-lived access token + rotating refresh token; **all** authorization enforced server-side. |
| **Mutable single-column `utilization_pct` as "telemetry"** | Overwriting one column destroys the time dimension — there is no real-time history to speak of. | A proper time-series table (TimescaleDB hypertable, §3). This is the core data-model gap. |
| **`SELECT COUNT(*)` to mint the next operator ID** | Race condition under concurrency; produces duplicate/colliding IDs. | Database sequence / `IDENTITY` / UUID. Never derive an ID from a count. |
| **Judge-facing `Overview` page + unconnected placeholder pages** | Pure demo scaffolding (stats strip, feature-card marketing). Zero product value. | Delete. Build the financial/forecast pages against real endpoints or remove them until they exist. |

---

## 3. What to add

The additions that turn it into a system. Ordered by leverage.

1. **Time-series storage (TimescaleDB).** Add the TimescaleDB extension to the *existing* Postgres — one engine to operate, not a second datastore. Telemetry lands in a hypertable partitioned by time (and space, e.g. tenant/region). Get native **continuous aggregates** (pre-rolled hourly/daily utilization), **columnar compression** (10–20× on old chunks), and **retention policies** for free. Tradeoff vs. InfluxDB/Cassandra: you keep SQL, joins, and one operational surface — the right call until you've proven you've outgrown it.
2. **A real ingestion path.** A thin, stateless **ingestion API** (or MQTT broker + bridge) that authenticates the *device* (mTLS or signed device tokens — separate from user auth), validates, and produces to Kafka. Fast, horizontally scalable, does no business logic.
3. **Kafka consumers that actually consume.** Stream processors that read `telemetry.raw` and fan out: write to Timescale, evaluate geofences, run anomaly checks, update latest-state cache. This is where Kafka earns its keep.
4. **Redis as latest-state cache + pub/sub.** Dashboards read *current* equipment state from Redis (write-through from the telemetry consumer), history from Timescale continuous aggregates. A dashboard render must **never** scan raw telemetry. Redis pub/sub also backs the SSE push layer.
5. **Multi-tenancy.** `tenant_id` (org/dealer) on every row, enforced with Postgres **Row-Level Security** or a tenant-scoped query layer. Non-negotiable for a two-sided B2B product; retrofitting it later is agony.
6. **Reliability primitives.** Transactional **outbox** (reliable event emission on DB writes), **idempotency keys** on ingestion (dedup — at-least-once delivery + idempotent writes = effectively-once), and a **dead-letter queue** for poison telemetry.
7. **Deterministic reallocation solver.** OR-Tools min-cost flow / LP producing auditable recommendations into `reallocation_recommendations`. The UI reads pre-computed recs; nothing blocks on an external API.
8. **Observability baseline.** Structured JSON logs, Prometheus metrics (RED for APIs, consumer lag for streams), OpenTelemetry traces, `/healthz` + `/readyz`. You cannot operate what you cannot see; this is what separates "it runs on my Mac" from "it runs."
9. **Platform hygiene.** Versioned migrations (not `psql < schema.sql`), Docker + docker-compose for local parity, a CI pipeline (lint/test/build/scan), rate limiting at the edge, API versioning.

---

## 4. Recommended architecture

A **modular monolith + separate stateless stream-processing workers.** Not microservices — that would be a distributed monolith at this stage, buying you network failure modes and deployment complexity you haven't earned. Keep clear module seams (auth, fleet, telemetry, optimization, ai) inside one deployable API, and split out the *workers* because they scale on a different axis (throughput) than the API (request concurrency). Knowing when **not** to distribute is the mature signal.

```mermaid
flowchart TB
    subgraph Edge["Edge / Devices"]
        DEV["Equipment telemetry<br/>(GPS, engine hrs, faults)"]
    end

    subgraph Ingest["Ingestion tier (stateless, autoscaled)"]
        ING["Ingestion API / MQTT bridge<br/>device auth · validate · dedup"]
    end

    subgraph Bus["Kafka (partitioned by equipment_id)"]
        T1["telemetry.raw"]
        T2["faults.raw"]
        T3["geofence.events"]
        T4["anomalies.detected"]
        T5["notifications.out"]
    end

    subgraph Workers["Stream processors (scale on throughput)"]
        W1["Telemetry writer<br/>batch → Timescale"]
        W2["Geofence evaluator"]
        W3["Anomaly / RUL models"]
        W4["Aggregator → latest-state"]
        W5["Notifier"]
    end

    subgraph Data["Data tier"]
        PG[("PostgreSQL + TimescaleDB<br/>relational + hypertables")]
        RE[("Redis<br/>latest-state · pub/sub")]
        OBJ[("Object store<br/>model artifacts · exports")]
    end

    subgraph App["Application tier (modular monolith)"]
        API["REST/GraphQL API<br/>auth · fleet · workflows · tenancy"]
        SSE["SSE gateway"]
        OPT["Reallocation solver (OR-Tools)"]
        AI["AI copilot + explainer (read-only)"]
    end

    UI["React dashboards"]

    DEV --> ING --> T1 & T2
    T1 --> W1 --> PG
    T1 --> W2 --> T3
    T1 --> W3 --> T4
    T1 --> W4 --> RE
    T3 & T4 --> W5 --> T5 --> SSE
    W4 --> RE --> SSE --> UI
    API --> PG & RE
    API --> OPT --> PG
    API --> AI --> PG
    UI --> API
```

**Read path (dashboard render):** Redis for current state, Timescale continuous aggregates for trends. Sub-100ms, no raw scans.
**Write path (telemetry):** device → ingestion API → Kafka → batched consumer → Timescale. Decoupled, backpressure-tolerant, survives a DB blip because the log buffers.
**Workflow path (ACK fault / accept reallocation):** synchronous API → Postgres transaction → outbox → Kafka. Strong consistency where it matters.

---

## 5. AI and agent opportunities

Discipline here is what makes the AI look credible instead of bolted-on. The rule: **AI proposes, deterministic systems and humans dispose.** No model ever holds write authority over operational state.

**High-value, keep/build:**

- **Predictive maintenance (ML — the real operational leverage).** Move beyond unsupervised anomaly flags to **remaining-useful-life / time-to-failure** prediction on telemetry (the XGBoost downtime model from the original design fits here). This is the AI that saves real money — unplanned downtime is the expensive event. Runs as a batch/stream worker, never in the request path.
- **Anomaly detection (ML).** Keep Isolation Forest as the unsupervised layer; add per-signal thresholds and the named taxonomy (Ghost Rental, Stranded Asset, Zombie Machine, etc.). Async workers, results persisted.
- **Ops copilot (LLM — bounded, read-only).** Natural-language querying: *"Which excavators in the North region are under 40% utilization and overdue for service?"* The LLM does **read-only, tenant-scoped tool-calling** over your own APIs and returns structured results. Genuine analyst self-service; safe because it can only read.
- **Recommendation explainer + incident summarizer (LLM).** The LLM narrates the solver's deterministic reallocation math in plain language, and turns a cluster of fault codes + telemetry into a one-paragraph incident brief with a recommended action. High value, fully async, low blast radius.

**Explicitly demote:**

- **LLM as optimizer — gone.** Covered in §2. This is the credibility test: an interviewer who sees an LLM doing constrained optimization assumes you don't know the difference. Replacing it with a solver and using the LLM for explanation shows you do.

**Guardrails (state these — they're part of looking senior):** LLM tool-use is read-only and tenant-scoped; every AI call is rate-limited and cached; a circuit breaker around the provider means the deterministic path always works when the model is down or over quota; model outputs are logged for auditability.

---

## 6. Scalability and reliability

The tradeoffs, stated as an engineer would defend them in an interview.

- **Partition for parallelism and ordering.** Kafka partitioned by `equipment_id` gives per-device ordering *and* horizontal consumer parallelism. Timescale hypertable chunked by time (+ space) keeps writes on recent chunks and lets old chunks compress. Partition key choice = the whole ballgame for a telemetry system.
- **Effectively-once, not exactly-once.** Exactly-once end-to-end is a myth in distributed systems. Use at-least-once delivery + idempotent writes (dedup on `(equipment_id, ts)` or an idempotency key). Cheaper, simpler, correct.
- **Backpressure is a feature.** If a consumer falls behind, Kafka buffers instead of dropping. Monitor **consumer lag** as a first-class SLO; autoscale consumers off it. The log absorbs spikes the DB couldn't.
- **Graceful degradation.** External AI down → deterministic recommendations still serve. DB read replica lags → dashboards show a staleness indicator, not an error. Redis cold → fall back to Timescale, slower but correct. Every dependency has a defined failure mode.
- **Read/write separation.** Dashboards hit read replicas + Redis; the primary is protected for writes and transactions. Continuous aggregates mean trend queries never touch raw rows.
- **Data lifecycle.** Raw telemetry (hot, days) → continuous aggregates (warm, months) → compressed/cold storage (years). Retention policies enforce it automatically. You do not keep 8.6 billion raw rows/day forever.
- **Tenant isolation.** RLS or scoped queries so one dealer can never read another's fleet — a correctness *and* security property.
- **Operational readiness.** Zero-downtime migrations (expand/contract), blue-green or rolling deploys, point-in-time-recovery backups, defined SLOs (ingestion lag, API p99, freshness), and alerting on all of them.

---

## 7. Execution plan

Phased so that value and safety come first and each phase is independently defensible. Rough effort assumes one focused engineer.

**Phase 0 — Security triage (do today, ~1 day).**
Rotate the leaked key, purge git history, move secrets to a manager, kill plaintext demo users, switch JWT to httpOnly cookies + refresh rotation, enforce all authz server-side. *Nothing else ships until this is done.*

**Phase 1 — Foundation (~1 week).**
Refactor the single `index.js` into layered modules (routes → services → repositories). Add versioned migrations, Dockerize, stand up CI, add structured logging + `/healthz` + `/readyz`. No new features — just make it a codebase.

**Phase 2 — The telemetry spine (~2 weeks). The centerpiece.**
Add TimescaleDB hypertable + continuous aggregates. Build the ingestion API with device auth. Make Kafka consumers real (telemetry writer, geofence evaluator, aggregator). Add Redis latest-state + SSE push; delete polling. This phase is where the demo becomes a system.

**Phase 3 — Correct the intelligence (~1.5 weeks).**
Replace the LLM optimizer with an OR-Tools solver. Move anomaly detection to async workers. Add the predictive-maintenance (RUL) model. Add the outbox pattern and DLQ.

**Phase 4 — Scale hardening + AI surface (~1.5 weeks).**
Multi-tenancy with RLS. Read replicas + retention/compression policies. Metrics/traces/SLOs/alerting. Ship the read-only AI copilot and the explainer/summarizer. Load-test the ingestion path and publish the numbers.

**Portfolio payoff:** a `docs/ARCHITECTURE.md` with the diagram above, a documented load test (*"sustained X k telemetry writes/sec at p99 < Y ms"*), and a one-paragraph writeup of the three sharpest calls — reframing scale to devices, replacing the LLM optimizer with a solver, and making Kafka load-bearing. Those three sentences are what get remembered in an interview.

---

### Appendix: the three decisions to lead with

If you only defend three things, defend these:

1. **This is a device-ingestion problem, not a user-concurrency problem** — and the architecture is optimized for the axis the load actually lives on.
2. **The LLM was doing a solver's job** — replaced with min-cost optimization, LLM demoted to explanation. Knowing the boundary is the point.
3. **Kafka went from decorative to load-bearing** — the log is what makes the system survive spikes, DB blips, and slow consumers without dropping a single telemetry event.
