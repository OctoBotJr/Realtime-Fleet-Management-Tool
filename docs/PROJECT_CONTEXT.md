# AssetPulse — Project Context

**Caterpillar Hackathon 2025** | Fleet Telemetry & Asset Management Platform

---

## Project Overview

AssetPulse is a full-stack fleet management platform for Caterpillar regional equipment. Judge-facing web app demonstrating AI/ML capabilities, real-time pipeline, RFID tracking, and asset optimization.

- **Backend**: Express ES modules (port 4000)
- **Frontend**: React + Vite (port 5173)
- **Database**: PostgreSQL (Apple Silicon with DATE type workaround)
- **Message Queue**: Kafka (KRaft mode, 3 topics)
- **Auth**: JWT + bcryptjs signup/login
- **AI**: Gemini 2.0 Flash (tool-calling agent for equipment reallocation)
- **ML**: Isolation Forest (anomaly detection in Python)

---

## Architecture

### Backend Stack
- **Framework**: Express (CommonJS, `"type":"module"` in package.json)
- **Auth**: jsonwebtoken (JWT, 8h expiry), bcryptjs (signup password hashing, salt=10)
- **API**: Gemini GenerativeAI SDK (`@google/generative-ai`)
- **Database**: node-postgres (pg)
- **Kafka**: kafkajs (3 topics: telemetry.raw, faults.raw, anomalies.raw)
- **Math**: haversine distance, cost-benefit reallocation scoring

### Frontend Stack
- **Framework**: React 18 + Vite
- **Routing**: React Router v6
- **Styling**: CSS custom properties (CAT brand colors)
- **API Client**: Fetch + custom wrappers (get, post, patch)
- **State**: React hooks (useState, useEffect, useMemo, usePoll)

### Database (PostgreSQL)
```sql
-- Users table (signup/login)
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(50) NOT NULL, -- 'dealer' or 'client'
  name VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Operators table (RFID auto-registration)
CREATE TABLE operators (
  operator_id VARCHAR(10) PRIMARY KEY,
  lessee_id VARCHAR(50),
  name VARCHAR(255),
  rfid_tag VARCHAR(50)
);

-- Equipment table
CREATE TABLE equipment (
  equipment_id VARCHAR(20) PRIMARY KEY,
  site_id VARCHAR(50),
  type VARCHAR(50),
  utilization_pct DECIMAL(5,2),
  daily_rate DECIMAL(10,2),
  last_updated TIMESTAMP
);

-- Sites table (with lat/lon for geofencing)
CREATE TABLE sites (
  site_id VARCHAR(50) PRIMARY KEY,
  name VARCHAR(255),
  latitude DECIMAL(9,6),
  longitude DECIMAL(9,6),
  region VARCHAR(50)
);

-- Fault events (diagnostics)
CREATE TABLE fault_events (
  id SERIAL PRIMARY KEY,
  equipment_id VARCHAR(20),
  fault_code VARCHAR(50),
  severity VARCHAR(20),
  notified BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Reallocation recommendations (AI agent output)
CREATE TABLE reallocation_recommendations (
  id SERIAL PRIMARY KEY,
  equipment_id VARCHAR(20),
  lessee_id VARCHAR(50),
  from_site_id VARCHAR(50),
  to_site_id VARCHAR(50),
  net_benefit DECIMAL(12,2),
  reason TEXT,
  accepted BOOLEAN,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Anomalies table (ML detection)
CREATE TABLE anomalies (
  id SERIAL PRIMARY KEY,
  equipment_id VARCHAR(20),
  anomaly_type VARCHAR(50),
  severity VARCHAR(20),
  detection_method VARCHAR(50),
  details JSONB,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

---

## Environment Variables

```bash
# .env file (dashboard/ directory)
DATABASE_URL=postgresql://user:password@localhost:5432/assetpulse
JWT_SECRET=assetpulse-cat-secret-2025
GEMINI_API_KEY=AQ.Ab8RN6J-sbMoR1IJT3PfZ4xSVlyaBr88s0qJIMMV0qft5plUIg
GEMINI_MODEL=gemini-2.0-flash  # Override with any available model
GEOFENCE_RADIUS_KM=5
```

---

## Key Features Implemented

### 1. Auth System (Full Stack)
- **Signup**: Name, email, password (6+ chars), role selection (dealer/client)
- **Login**: Demo quick-cards + standard form
- **Demo Users** (always available, plain-text):
  - dealer@assetpulse.com / cat1234 (Fleet Owner)
  - client@assetpulse.com / cat1234 (Client/Renter)
- **DB Users**: bcryptjs hashing, duplicate email check, re-login with bcrypt.compare
- **JWT Storage**: token + role + name in localStorage (ap_token, ap_role, ap_name)
- **Auto-Redirect**: "/" → "/dealer" or "/client" based on stored role

### 2. Dashboard Pages

#### Dealer Dashboard (`/dealer`)
- **RFID Panel**: Scan log with time/action/equipment/operator/RFID/status, Clear button, active assignments via useMemo
- **Equipment Grid**: Real-time telemetry, utilization bars
- **Diagnostics Panel**: Fault list with ACK button (PATCH /api/fault-events/:id/acknowledge)
- **Site Performance**: Ranked by 7-day utilization (High/Normal/Low labels), utilization bars
- **Geofence Badges**: IN RANGE / OUT with blink animation (haversine check), geo-alert count

#### Client Dashboard (`/client`)
- **Equipment Grid**: Browse available units with utilization, daily rate
- **Reallocation Suggestions**: AI-generated move recommendations per equipment
  - Accept/Decline buttons (per-card tracking via `acceptedIds`/`declinedIds` sets)
  - Net benefit score, reason text
- **AI Agent Button**: Fetch fresh suggestions via Gemini tool-calling (429 handling)

#### Overview Page (`/overview`)
- **Stats Strip**: 80 equipment, 9 sites, 3 ML models, 6 anomaly types, 3 Kafka topics, live tick
- **Feature Cards** (4 groups):
  - AI & ML (yellow): demand forecast, cost optimization, downtime prediction, equipment queue
  - Real-Time Pipeline (blue): Kafka topics, telemetry, fault detection, anomalies
  - Fleet Operations (green): RFID tracking, geofencing, equipment assignments, performance ranking
  - Access & Workflow (purple): JWT auth, signup, fault ACK, reallocation accept
- **Tech Stack Badges**: PostgreSQL, Gemini, Kafka, Python, React, Express

#### Financials, Forecast, Queue
- Data tables, charts (placeholder → connect to real endpoints as needed)

### 3. API Endpoints

#### Auth
```
POST   /api/auth/login            { email, password } → { token, role, name }
POST   /api/auth/signup           { email, password, role, name? } → { token, role, name }
```

#### RFID
```
POST   /api/rfid/scan             { operator_rfid, equipment_id } → scan event
GET    /api/equipment             → [{ equipment_id, site_id, type, utilization_pct, daily_rate }]
```

#### Diagnostics
```
GET    /api/fault-events          → [{ id, equipment_id, fault_code, severity, notified }]
PATCH  /api/fault-events/:id/acknowledge  → sets notified=TRUE
```

#### Geofencing
```
GET    /api/geofence/status       → [{ equipment_id, site_id, in_range, distance_km }]
```

#### Site Performance
```
GET    /api/sites/performance     → [{ site_id, name, avg_utilization_7d, label (High/Normal/Low) }]
```

#### Reallocation (AI Agent)
```
POST   /api/optimization/agent-recommend
  body: { current_utilization_by_equipment, current_assignments }
  response: Gemini tool-calling loop → [{ equipment_id, to_site_id, net_benefit, reason }]

POST   /api/optimization/lessee/:lesseeId/site-suggestions/accept
  body: { equipment_id, from_site_id, to_site_id }
  → persists accept to reallocation_recommendations table

GET    /api/optimization/suggestions
  → [{ equipment_id, from_site_id, to_site_id, net_benefit, reason, accepted }]
```

#### Anomalies
```
GET    /api/anomalies/run-isolation-forest  → triggers Python script, returns anomaly list
GET    /api/anomalies                        → [{ id, equipment_id, anomaly_type, severity, detection_method, details }]
```

---

## Demo Flows

### 1. Login
```
POST /api/auth/login
{
  "email": "dealer@assetpulse.com",
  "password": "cat1234"
}
→ 200 OK
{
  "token": "eyJhbGc...",
  "role": "dealer",
  "name": "Demo Dealer"
}
```

### 2. Signup
```
POST /api/auth/signup
{
  "email": "judge@test.com",
  "password": "judge123",
  "role": "client",
  "name": "Judge Panel"
}
→ 200 OK
{
  "token": "eyJhbGc...",
  "role": "client",
  "name": "Judge Panel"
}
```

### 3. RFID Scan
```
POST /api/rfid/scan
{
  "operator_rfid": "OP001",
  "equipment_id": "EQ0042"
}
→ 200 OK { success: true }
```

### 4. AI Reallocation Agent
```
POST /api/optimization/agent-recommend
{
  "current_utilization_by_equipment": { "EQ0001": 0.85, ... },
  "current_assignments": { "EQ0001": "site_a", ... }
}
→ 200 OK
{
  "suggestions": [
    {
      "equipment_id": "EQ0042",
      "from_site_id": "site_a",
      "to_site_id": "site_c",
      "net_benefit": 1250,
      "reason": "..."
    }
  ]
}
```

---

## Key Technical Details

### JWT & Auth
- **Token Expiry**: 8 hours
- **Secret**: `JWT_SECRET` from env
- **Headers**: `Authorization: Bearer <token>` on all protected endpoints
- **Middleware**: Soft attach (req.user = verifyToken(req); next()), requireAuth(role) for routes
- **Demo Users**: Always available, not in DB, checked first before DB query

### Password Hashing
- **Algorithm**: bcryptjs (not crypto)
- **Salt Rounds**: 10
- **Signup**: bcrypt.hash(password, 10) → store hash in users.password_hash
- **Login**: bcrypt.compare(inputPassword, storedHash) → boolean

### RFID Auto-Registration
- **Format**: OP### (OP001, OP002, ...)
- **Lookup**: SELECT COUNT(*) FROM operators → compute next ID
- **Insert**: INSERT INTO operators (operator_id, name, rfid_tag) VALUES (...)
- **Note**: `operators` table has no `license_class` column (removed)

### Equipment IDs
- **Format**: EQ#### (EQ0001, EQ0042, etc.)
- **NOT**: CAT-001, CAT-002 (wrong format, changed in code)

### Geofencing
- **Check**: haversineKm(equipment.lat, equipment.lon, site.lat, site.lon) < GEOFENCE_RADIUS_KM
- **Radius**: 5 km (GEOFENCE_RADIUS_KM env var)
- **Badge**: IN RANGE (green) / OUT (red blink animation)

### Reallocation Scoring
- **Net Benefit** formula in `lib/reallocation_math.js`:
  ```javascript
  benefit = (targetUtilPct - currentUtilPct) * dailyRate * distance_km_discount
  ```
- **Tool-calling loop**: Gemini receives equipment list + current utilization, calls tools to score moves, returns top recommendations

### Gemini API Integration
- **Model**: gemini-2.0-flash (configurable via GEMINI_MODEL)
- **SDK**: @google/generative-ai
- **Method**: startChat() → sendMessage() in loop, check functionCalls()
- **Tool-calling**: System instruction + functionDeclarations array
- **Error Handling**:
  - Free tier daily quota → HTTP 429 (not 500), message: "Gemini API daily quota reached. Try again tomorrow or upgrade the API plan."
  - Missing GEMINI_API_KEY → early guard error

### Kafka Integration
- **Mode**: KRaft (no Zookeeper)
- **Topics**: telemetry.raw, faults.raw, anomalies.raw
- **Producers**: Emit data on RFID scan, fault events, anomalies
- **Consumers**: Backend polls for real-time updates (optional, depending on handlers)

### Anomaly Detection (Python)
- **Script**: `services/isolation_forest_anomalies.py`
- **Algorithm**: sklearn IsolationForest (contamination=0.05)
- **Output**: PostgreSQL anomalies table with `detection_method='isolation_forest'`

### Styling & Branding
- **CAT Colors**:
  - `--cat-yellow: #FFCD11`
  - `--cat-black: #1A1A1A`
  - `--cat-charcoal: #2E2725`
  - `--cat-steel: #4A4A48`
  - `--cat-off-white: #F5F5F5`
- **Typography**: Monospace labels, sans-serif body
- **Components**: Hex backgrounds (SVG), badges, role indicators, geo animations

---

## File Structure

```
caterpillar/
├── .env                          # Secrets & config
├── dashboard/
│   ├── package.json              # Frontend deps + build script
│   ├── vite.config.js
│   ├── server/
│   │   ├── index.js              # Express app, auth, API, Gemini agent
│   │   └── lib/
│   │       └── reallocation_math.js  # haversine, net benefit calc
│   └── src/
│       ├── App.jsx               # Routes, ProtectedRoute
│       ├── api.js                # Fetch wrappers, auth helpers
│       ├── theme.css             # CAT brand, component styles
│       ├── components/
│       │   └── Nameplate.jsx     # Header nav, logout, user name/role
│       └── pages/
│           ├── Login.jsx         # Tabbed login/signup UI
│           ├── Landing.jsx       # Auto-redirect based on role
│           ├── Overview.jsx      # Features showcase for judges
│           ├── DealerDashboard.jsx
│           ├── DealerFinancials.jsx
│           ├── DealerForecast.jsx
│           ├── DealerQueue.jsx
│           ├── ClientDashboard.jsx
│           └── ClientFinancials.jsx
├── services/
│   └── isolation_forest_anomalies.py  # ML detection script
└── package.json                  # Root (contains anomaly-isolation script)
```

---

## Running the Project

### 1. Install Dependencies
```bash
npm install                    # Root
cd dashboard && npm install    # Frontend
```

### 2. Setup Database
```bash
createdb assetpulse
psql -d assetpulse < schema.sql  # Run DDL statements from above
```

### 3. Start Backend
```bash
cd dashboard && node server/index.js
# Listens on http://localhost:4000
```

### 4. Start Frontend
```bash
cd dashboard && npm run dev
# Listens on http://localhost:5173
```

### 5. Demo Flows
- Open http://localhost:5173 → redirects to login
- Click "Dealer / Fleet Owner" quick-card or type credentials
- Explore "/dealer", "/overview", "/dealer/financials", etc.
- Switch to Client view, try AI agent button (may return 429 if quota exhausted)
- Signup new account to test bcryptjs flow

---

## Known Limitations & Notes

1. **Gemini API Quota**: Free tier has daily limits. If 429 error:
   - Wait until tomorrow, OR
   - Upgrade API plan, OR
   - Set `GEMINI_MODEL` to alternate model if available

2. **Date Type Handling**: PostgreSQL DATE columns need `pg.types.setTypeParser(1082, v => v)` to avoid accidental string→Date conversion on Apple Silicon

3. **RFID Scan Log**: Stored in React local state (scanLog), not persisted to DB. Clears on page refresh. Can be persisted by adding DB table + POST endpoint

4. **Geofence Animation**: Blink animation uses `@keyframes` in theme.css, triggers when `out_of_range` class set

5. **Fault ACK**: Sets `notified=TRUE` in DB, persists across sessions (unlike RFID log)

6. **Equipment Dropdown**: Shows `[OperatorName]` suffix when occupied by RFID scan

7. **ProtectedRoute**: Reads getToken() on every render to avoid stale closure; auto-redirects to /login if no token

---

## Testing Checklist

- [ ] Demo login with both roles
- [ ] Signup new account (name optional, email unique, password 6+ chars)
- [ ] Duplicate email rejection
- [ ] Re-login with DB account
- [ ] Auto-redirect "/" based on role
- [ ] Logout clears token + redirects to /login
- [ ] RFID scan creates log entry with time/status
- [ ] Fault ACK persists notified=true
- [ ] Geofence badges show IN RANGE / OUT
- [ ] Site Performance ranked by utilization
- [ ] AI agent button fetches suggestions (or 429 on quota)
- [ ] Accept/Decline suggestions per card
- [ ] Overview page visible to both roles
- [ ] User name displays in Nameplate header
- [ ] All nav links route correctly

---

## Contact & Attribution

- **Project**: AssetPulse v0.1 — Caterpillar Hackathon 2025
- **Tech Lead**: Sanjeev Prasanna (apesoncaffeine@gmail.com)
- **Stack**: Express + React + PostgreSQL + Gemini + Kafka + Python
