/**
 * Versioned database migrations.
 *
 * Each file in ./migrations is named NNN_description.sql and runs ONCE, inside
 * a transaction, in number order. Applied versions are recorded in the
 * schema_migrations table together with a checksum of the file, so an applied
 * migration that was edited afterwards is detected instead of silently ignored.
 *
 * The server never applies migrations by itself: it only checks that the
 * database is up to date (see server.js). Migrations are applied by
 * `npm run db:migrate`, which takes a backup first.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(__dirname, 'migrations');
const LOCK_ID = 7_274_301; // any constant: makes two migration runs wait for each other

/** All migration files, sorted by version. */
export const listMigrations = () =>
  fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d{3}_[\w-]+\.sql$/.test(f))
    .sort()
    .map((file) => {
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      return {
        version: Number(file.slice(0, 3)),
        name: file,
        sql,
        checksum: crypto.createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex'),
      };
    });

const ensureTable = (client) =>
  client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    INT PRIMARY KEY,
      name       TEXT NOT NULL,
      checksum   TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);

/**
 * { applied, pending, modified }
 *  - pending:  files not applied yet
 *  - modified: applied files whose content changed since (must be fixed by hand)
 * Read-only: does not create the schema_migrations table.
 */
export const getMigrationStatus = async (client) => {
  const files = listMigrations();
  const { rows: exists } = await client.query(
    "SELECT to_regclass('public.schema_migrations') IS NOT NULL AS ok"
  );
  const applied = exists[0].ok
    ? (await client.query('SELECT version, name, checksum, applied_at FROM schema_migrations ORDER BY version')).rows
    : [];
  const appliedByVersion = new Map(applied.map((m) => [m.version, m]));

  return {
    applied,
    pending: files.filter((f) => !appliedByVersion.has(f.version)),
    modified: files.filter(
      (f) => appliedByVersion.has(f.version) && appliedByVersion.get(f.version).checksum !== f.checksum
    ),
  };
};

/** Does the database have any tables of its own yet? */
export const hasUserTables = async (client) => {
  const { rows } = await client.query(
    "SELECT COUNT(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'"
  );
  return rows[0].n > 0;
};

/**
 * Apply every pending migration. Each one runs in its own transaction:
 * if it fails, it is rolled back and the following ones are not attempted.
 * Returns the list of applied migration names.
 */
export const applyPendingMigrations = async (client, log = console.log) => {
  await client.query('SELECT pg_advisory_lock($1)', [LOCK_ID]);
  try {
    await ensureTable(client);
    const { pending, modified } = await getMigrationStatus(client);
    if (modified.length > 0) {
      throw new Error(
        `Applied migrations were edited afterwards: ${modified.map((m) => m.name).join(', ')}. ` +
          'Restore the original file and put the change in a new migration.'
      );
    }

    const done = [];
    for (const migration of pending) {
      log(`[migrate] Applying ${migration.name} ...`);
      await client.query('BEGIN');
      try {
        await client.query(migration.sql);
        await client.query(
          'INSERT INTO schema_migrations (version, name, checksum) VALUES ($1, $2, $3)',
          [migration.version, migration.name, migration.checksum]
        );
        await client.query('COMMIT');
        done.push(migration.name);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`${migration.name} failed and was rolled back: ${err.message}`);
      }
    }
    return done;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]);
  }
};
