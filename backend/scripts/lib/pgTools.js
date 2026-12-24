/**
 * Shared helpers for the database scripts (backup, restore check, copy, migrate).
 *
 * - Finds pg_dump / pg_restore (PATH, PG_BIN, or the default Windows install folder).
 * - Passes connection details to them through PG* environment variables, so the
 *   password never appears on the command line or in logs.
 * - Collects per-table statistics used to prove two databases hold the same data.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import pg from 'pg';

const isWindows = process.platform === 'win32';
const exe = (name) => (isWindows ? `${name}.exe` : name);

/** Hosts that count as "this computer". */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export const isLocalDatabaseUrl = (url) => {
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
};

/**
 * Safe description for logs: never the user or password, and for remote
 * servers the unique part of the host name is hidden
 * ("***.eu-central-1.aws.neon.tech/neondb").
 */
export const describeUrl = (url) => {
  try {
    const u = new URL(url);
    const host = isLocalDatabaseUrl(url) ? u.hostname : u.hostname.replace(/^[^.]+/, '***');
    return `${host}${u.port ? `:${u.port}` : ''}/${decodeURIComponent(u.pathname.slice(1))}`;
  } catch {
    return '(invalid DATABASE_URL)';
  }
};

export const databaseName = (url) => decodeURIComponent(new URL(url).pathname.slice(1));

/** Same URL pointing at another database on the same server. */
export const withDatabase = (url, dbName) => {
  const u = new URL(url);
  u.pathname = `/${encodeURIComponent(dbName)}`;
  return u.toString();
};

/** Locate a PostgreSQL client program, newest installed version first. */
export const findPgTool = (name) => {
  const candidates = [];
  if (process.env.PG_BIN) candidates.push(path.join(process.env.PG_BIN, exe(name)));

  if (isWindows) {
    const base = 'C:\\Program Files\\PostgreSQL';
    if (fs.existsSync(base)) {
      fs.readdirSync(base)
        .filter((v) => /^\d+/.test(v))
        .sort((a, b) => parseFloat(b) - parseFloat(a))
        .forEach((v) => candidates.push(path.join(base, v, 'bin', exe(name))));
    }
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  // Fall back to PATH (Linux / GitHub Actions / macOS)
  const probe = spawnSync(exe(name), ['--version'], { encoding: 'utf8' });
  if (probe.status === 0) return exe(name);

  throw new Error(
    `${name} was not found. Install the PostgreSQL client tools, or set PG_BIN to the folder that contains ${exe(name)}.`
  );
};

/** PG* environment variables for a connection URL (password stays out of argv). */
export const pgEnv = (url) => {
  const u = new URL(url);
  const env = {
    ...process.env,
    PGHOST: u.hostname.replace(/^\[|\]$/g, ''),
    PGPORT: u.port || '5432',
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: databaseName(url),
  };
  const sslmode = u.searchParams.get('sslmode');
  if (sslmode) env.PGSSLMODE = sslmode;
  else if (!isLocalDatabaseUrl(url)) env.PGSSLMODE = 'require';
  return env;
};

/** Run a program, stream its stderr, reject on a non-zero exit code. */
export const run = (command, args, { env, label = path.basename(command) } = {}) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: ['ignore', 'inherit', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) return resolve(stderr);
      reject(new Error(`${label} exited with code ${code}\n${stderr.trim()}`));
    });
  });

/** A pg client for scripts (SSL for remote hosts, certificate checked). */
export const connect = async (url) => {
  // sslmode is removed so the explicit `ssl` option below decides (full certificate check).
  const clean = new URL(url);
  clean.searchParams.delete('sslmode');
  const client = new pg.Client({
    connectionString: clean.toString(),
    ssl: isLocalDatabaseUrl(url) ? false : { rejectUnauthorized: true },
  });
  await client.connect();
  return client;
};

/**
 * Per-table facts used to prove that two databases are identical:
 * row count, highest id, and an md5 of every row (ordered by primary key),
 * plus the current value of every sequence and the number of broken references.
 */
export const collectStats = async (client) => {
  // Timestamps are printed in the session time zone; use UTC so a local
  // server (Asia/Beirut) and Neon (UTC) produce the same checksums.
  await client.query("SET TIME ZONE 'UTC'");
  await client.query("SET DateStyle = 'ISO, YMD'");
  await client.query('SET extra_float_digits = 3');

  const { rows: tables } = await client.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name`);

  const result = { tables: {}, sequences: {}, brokenReferences: 0 };

  for (const { table_name: table } of tables) {
    const t = client.escapeIdentifier(table);
    const { rows: cols } = await client.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1 AND column_name = 'id'`,
      [table]
    );
    const hasId = cols.length > 0;
    const order = hasId ? 'ORDER BY id' : 'ORDER BY 1';
    const { rows } = await client.query(
      `SELECT COUNT(*)::int AS count,
              ${hasId ? 'MAX(id)' : 'NULL'} AS max_id,
              md5(COALESCE(string_agg(md5(x::text), '' ${order}), '')) AS checksum
       FROM ${t} x`
    );
    result.tables[table] = {
      rows: rows[0].count,
      maxId: rows[0].max_id === null ? null : Number(rows[0].max_id),
      checksum: rows[0].checksum,
    };
  }

  const { rows: seqs } = await client.query(`
    SELECT sequencename AS name, COALESCE(last_value, 0)::bigint AS last_value
    FROM pg_sequences WHERE schemaname = 'public' ORDER BY sequencename`);
  for (const s of seqs) result.sequences[s.name] = Number(s.last_value);

  // Every foreign key: count child rows whose parent does not exist.
  const { rows: fks } = await client.query(`
    SELECT tc.table_name AS child, kcu.column_name AS col,
           ccu.table_name AS parent, ccu.column_name AS parent_col
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON kcu.constraint_name = tc.constraint_name AND kcu.table_schema = tc.table_schema
    JOIN information_schema.constraint_column_usage ccu
      ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
    WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'`);
  for (const fk of fks) {
    const { rows } = await client.query(
      `SELECT COUNT(*)::int AS n FROM ${client.escapeIdentifier(fk.child)} c
       WHERE c.${client.escapeIdentifier(fk.col)} IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM ${client.escapeIdentifier(fk.parent)} p
                         WHERE p.${client.escapeIdentifier(fk.parent_col)} = c.${client.escapeIdentifier(fk.col)})`
    );
    result.brokenReferences += rows[0].n;
  }

  return result;
};

/** Compare two stats objects; returns a list of human readable differences. */
export const compareStats = (expected, actual) => {
  const problems = [];
  const tables = new Set([...Object.keys(expected.tables), ...Object.keys(actual.tables)]);
  for (const table of tables) {
    const a = expected.tables[table];
    const b = actual.tables[table];
    if (!a || !b) {
      problems.push(`table "${table}" exists only in ${a ? 'the source' : 'the copy'}`);
      continue;
    }
    if (a.rows !== b.rows) problems.push(`${table}: ${a.rows} rows vs ${b.rows}`);
    if (a.maxId !== b.maxId) problems.push(`${table}: highest id ${a.maxId} vs ${b.maxId}`);
    if (a.checksum !== b.checksum) problems.push(`${table}: row contents differ`);
  }
  const seqs = new Set([...Object.keys(expected.sequences), ...Object.keys(actual.sequences)]);
  for (const s of seqs) {
    if (expected.sequences[s] !== actual.sequences[s]) {
      problems.push(`sequence ${s}: ${expected.sequences[s]} vs ${actual.sequences[s]}`);
    }
  }
  if (actual.brokenReferences > 0) {
    problems.push(`${actual.brokenReferences} rows point to records that do not exist`);
  }
  return problems;
};

/** Print a stats object as a small table. */
export const printStats = (stats) => {
  for (const [table, t] of Object.entries(stats.tables)) {
    console.log(`  ${table.padEnd(20)} ${String(t.rows).padStart(6)} rows   max id ${t.maxId ?? '-'}`);
  }
};
