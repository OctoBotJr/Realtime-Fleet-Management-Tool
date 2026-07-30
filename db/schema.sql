-- ============ CORE ENTITIES ============

CREATE TABLE lessors (
    lessor_id       SERIAL PRIMARY KEY,
    name            VARCHAR(100) NOT NULL,
    email           VARCHAR(100) UNIQUE NOT NULL,
    password_hash   TEXT NOT NULL,
    created_at      TIMESTAMP DEFAULT NOW()
);

CREATE TABLE lessees (
    lessee_id       SERIAL PRIMARY KEY,
    company_name    VARCHAR(100) NOT NULL,
    email           VARCHAR(100) UNIQUE NOT NULL,
    password_hash   TEXT NOT NULL,
    created_at      TIMESTAMP DEFAULT NOW()
);

CREATE TABLE sites (
    site_id         VARCHAR(10) PRIMARY KEY,
    lessee_id       INT REFERENCES lessees(lessee_id),
    name            VARCHAR(100),
    latitude        DECIMAL(9,6) NOT NULL,
    longitude       DECIMAL(9,6) NOT NULL
);

CREATE TABLE operators (
    operator_id     VARCHAR(10) PRIMARY KEY,
    lessee_id       INT REFERENCES lessees(lessee_id),
    name            VARCHAR(100)
);

CREATE TABLE equipment (
    equipment_id                VARCHAR(10) PRIMARY KEY,
    lessor_id                   INT REFERENCES lessors(lessor_id),
    type                        VARCHAR(50) NOT NULL,
    daily_rate                  DECIMAL(10,2) NOT NULL,
    manufacturer_threshold_hrs  DECIMAL(5,2),
    wear_cost_per_hr            DECIMAL(10,2),
    current_latitude            DECIMAL(9,6),
    current_longitude           DECIMAL(9,6),
    status                      VARCHAR(20) DEFAULT 'available'
        CHECK (status IN ('available','rented','maintenance'))
);

-- ============ TRANSACTIONAL ============

CREATE TABLE rentals (
    rental_id            SERIAL PRIMARY KEY,
    equipment_id         VARCHAR(10) REFERENCES equipment(equipment_id),
    site_id              VARCHAR(10) REFERENCES sites(site_id),
    operator_id          VARCHAR(10) REFERENCES operators(operator_id),
    check_in_date        DATE NOT NULL,
    check_out_date       DATE,
    expected_return_date DATE,
    rental_days          INT,
    status               VARCHAR(20) DEFAULT 'active'
        CHECK (status IN ('active','returned','overdue'))
);

CREATE TABLE telemetry_daily (
    telemetry_id      SERIAL PRIMARY KEY,
    equipment_id      VARCHAR(10) REFERENCES equipment(equipment_id),
    rental_id         INT REFERENCES rentals(rental_id),
    date              DATE NOT NULL,
    engine_hrs        DECIMAL(5,2) DEFAULT 0,
    idle_hrs          DECIMAL(5,2) DEFAULT 0,
    fuel_burn_liters  DECIMAL(6,2) DEFAULT 0,
    latitude          DECIMAL(9,6),
    longitude         DECIMAL(9,6),
    updated_at        TIMESTAMP DEFAULT NOW(),
    UNIQUE(equipment_id, date)
);

-- ============ FEATURE TABLES ============

CREATE TABLE fault_events (
    fault_id      SERIAL PRIMARY KEY,
    equipment_id  VARCHAR(10) REFERENCES equipment(equipment_id),
    cid           VARCHAR(10),
    fmi           VARCHAR(10),
    eid           VARCHAR(20),
    description   TEXT,
    occurred_at   TIMESTAMP DEFAULT NOW(),
    notified      BOOLEAN DEFAULT FALSE
);

CREATE TABLE anomalies (
    anomaly_id    SERIAL PRIMARY KEY,
    equipment_id  VARCHAR(10) REFERENCES equipment(equipment_id),
    anomaly_type  VARCHAR(30)
        CHECK (anomaly_type IN ('ghost_rental','stranded_asset','zombie_machine','overworked','site_mismatch','ml_flagged')),
    severity      VARCHAR(10) CHECK (severity IN ('low','medium','high')),
    detected_at   TIMESTAMP DEFAULT NOW(),
    resolved      BOOLEAN DEFAULT FALSE,
    details       TEXT
);

CREATE TABLE maintenance_log (
    log_id        SERIAL PRIMARY KEY,
    equipment_id  VARCHAR(10) REFERENCES equipment(equipment_id),
    -- widened from spec's VARCHAR(20): 'scheduled_maintenance' is 21 chars,
    -- so VARCHAR(20) could never satisfy its own CHECK constraint.
    event_type    VARCHAR(30) CHECK (event_type IN ('breakdown','scheduled_maintenance')),
    start_time    TIMESTAMP,
    end_time      TIMESTAMP,
    reason        VARCHAR(50)
);

CREATE TABLE demand_scores (
    demand_id       SERIAL PRIMARY KEY,
    site_id         VARCHAR(10) REFERENCES sites(site_id),
    equipment_type  VARCHAR(50),
    month           DATE,
    demand_score    DECIMAL(6,3),
    UNIQUE(site_id, equipment_type, month)
);

CREATE TABLE reallocation_recommendations (
    recommendation_id  SERIAL PRIMARY KEY,
    equipment_id        VARCHAR(10) REFERENCES equipment(equipment_id),
    from_site_id        VARCHAR(10) REFERENCES sites(site_id),
    to_site_id           VARCHAR(10) REFERENCES sites(site_id),
    distance_km          DECIMAL(6,2),
    net_benefit          DECIMAL(10,2),
    reasoning            TEXT,
    status                VARCHAR(20) DEFAULT 'pending'
        CHECK (status IN ('pending','accepted','rejected')),
    created_at            TIMESTAMP DEFAULT NOW()
);

CREATE TABLE requests (
    request_id      SERIAL PRIMARY KEY,
    lessee_id       INT REFERENCES lessees(lessee_id),
    equipment_type  VARCHAR(50),
    site_id         VARCHAR(10) REFERENCES sites(site_id),
    status          VARCHAR(20) DEFAULT 'queued'
        CHECK (status IN ('queued','approved','denied')),
    requested_at    TIMESTAMP DEFAULT NOW()
);

-- ============ INDEXES ============
CREATE INDEX idx_telemetry_equipment_date ON telemetry_daily(equipment_id, date);
CREATE INDEX idx_rentals_equipment_status ON rentals(equipment_id, status);
CREATE INDEX idx_anomalies_equipment ON anomalies(equipment_id, resolved);
CREATE INDEX idx_equipment_status ON equipment(status);
