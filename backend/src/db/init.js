/**
 * Database checks run once when the server starts.
 *
 * This file NEVER creates, drops, resets or seeds tables. It only:
 *   1. checks that every migration has been applied (otherwise the server
 *      refuses to start and tells you to run `npm run db:migrate`);
 *   2. creates the admin account from ADMIN_EMAIL / ADMIN_PASSWORD if no user
 *      with that e-mail exists yet. An existing account is never changed.
 *
 * Sample products are added only by hand with `npm run db:seed`.
 */
import bcrypt from 'bcryptjs';
import { getClient, query } from './pool.js';
import config from '../config/env.js';
import { getMigrationStatus } from './migrations.js';

const checkMigrations = async () => {
  const client = await getClient(6);
  try {
    const { pending, modified } = await getMigrationStatus(client);
    if (modified.length > 0) {
      throw new Error(
        `migrations were edited after being applied: ${modified.map((m) => m.name).join(', ')}`
      );
    }
    if (pending.length > 0) {
      throw new Error(
        `the database is missing ${pending.length} migration(s) (${pending.map((m) => m.name).join(', ')}). ` +
          (config.isProduction
            ? 'Run the "Migrate production database" GitHub Action.'
            : 'Run: npm run db:migrate')
      );
    }
  } finally {
    client.release();
  }
  console.log('[db] Schema is up to date');
};

const ensureAdmin = async () => {
  const { name, email, password } = config.admin;
  if (!email || !password) {
    console.warn('[db] ADMIN_EMAIL / ADMIN_PASSWORD not set: no admin account was created.');
    return;
  }

  const existing = await query('SELECT id FROM users WHERE email = $1', [email]);
  if (existing.rowCount > 0) return;

  const passwordHash = await bcrypt.hash(password, 12);
  await query(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (email) DO NOTHING`,
    [name, email, passwordHash]
  );
  console.log(`[db] Admin account created: ${email}`);
};

export const initDatabase = async () => {
  await checkMigrations();
  await ensureAdmin();
};

export default initDatabase;
