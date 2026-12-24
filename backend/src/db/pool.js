/**
 * PostgreSQL connection pool (node-postgres).
 *
 * Tuned for Neon's free plan:
 *  - small pool (DB_POOL_MAX, default 5);
 *  - idle connections close after 10 s, so Neon can suspend the database
 *    when the store is quiet (it only bills "active" time);
 *  - opening a connection is retried for ~20 s, which covers Neon waking up;
 *  - SSL with certificate verification for any non-local database.
 *
 * Every query in the app goes through this pool and uses parameterized
 * placeholders ($1, $2, ...) so user input is never concatenated into SQL.
 */
import pg from 'pg';
import config from '../config/env.js';

const { Pool, types } = pg;

// Return NUMERIC columns (price, total) as JavaScript numbers instead of strings.
types.setTypeParser(types.builtins.NUMERIC, (value) => parseFloat(value));
// Return COUNT(*) results (BIGINT) as numbers too; our counts are small.
types.setTypeParser(types.builtins.INT8, (value) => parseInt(value, 10));

/** Remove sslmode from the URL so the explicit `ssl` option below is used. */
const cleanUrl = (url) => {
  if (!url) return url;
  try {
    const u = new URL(url);
    u.searchParams.delete('sslmode');
    return u.toString();
  } catch {
    return url;
  }
};

const pool = new Pool({
  connectionString: cleanUrl(config.db.connectionString),
  ssl: config.db.ssl ? { rejectUnauthorized: true } : false,
  max: config.db.poolMax,
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 10_000,
  keepAlive: true,
});

pool.on('error', (err) => {
  // A connection that was idle in the pool died (e.g. Neon suspended).
  // The pool drops it and opens a fresh one on the next query.
  console.error('[db] Idle connection closed by the server:', err.message);
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Get a client, retrying only the *connection* step. A query is never
 * re-sent, so a statement can never run twice.
 */
export const getClient = async (attempts = 4) => {
  let lastError;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await pool.connect();
    } catch (err) {
      lastError = err;
      if (i < attempts - 1) {
        const wait = 500 * 2 ** i; // 0.5 s, 1 s, 2 s
        console.warn(`[db] Connection failed (${err.message}); retrying in ${wait} ms`);
        await sleep(wait);
      }
    }
  }
  throw lastError;
};

/** Shortcut for a single query: query('SELECT ... WHERE id = $1', [id]) */
export const query = async (text, params) => {
  const client = await getClient();
  try {
    return await client.query(text, params);
  } finally {
    client.release();
  }
};

/**
 * Run several queries inside one SQL transaction.
 * The callback receives a dedicated client; if it throws, everything is rolled back.
 */
export const withTransaction = async (callback) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
};

export default pool;
