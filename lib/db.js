// Shared Postgres connection pool. Reads PG* vars from .env via dotenv.
require('dotenv').config();
const { Pool } = require('pg');

// node-postgres picks up PGHOST/PGPORT/PGDATABASE/PGUSER/PGPASSWORD from env
// automatically; the Pool call below just makes that explicit and adds sizing.
const pool = new Pool({
  max: 10,
  idleTimeoutMillis: 30000,
});

module.exports = { pool };
