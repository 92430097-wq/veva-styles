/**
 * Apply database migrations safely.
 *
 *   npm run db:status                     show applied / pending migrations
 *   npm run db:migrate                    backup -> verify backup -> apply pending
 *   npm run db:migrate -- --env PROD_DATABASE_URL --allow-remote   (GitHub Actions)
 *
 * If the backup or its restore check fails, NO migration is applied.
 */
import 'dotenv/config';
import path from 'node:path';
import { connect, describeUrl, isLocalDatabaseUrl } from './lib/pgTools.js';
import { createBackup } from './backup.js';
import { verifyBackup } from './verifyBackup.js';
import {
  getMigrationStatus,
  applyPendingMigrations,
  hasUserTables,
} from '../src/db/migrations.js';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const envName = opt('--env') || 'DATABASE_URL';
const statusOnly = args.includes('--status');

const main = async () => {
  const url = process.env[envName];
  if (!url) throw new Error(`${envName} is not set.`);
  if (!isLocalDatabaseUrl(url) && !args.includes('--allow-remote')) {
    throw new Error(
      `${envName} points to a remote server (${describeUrl(url)}). ` +
        'Production migrations run from GitHub Actions ("Migrate production database").'
    );
  }

  const client = await connect(url);
  try {
    const { applied, pending, modified } = await getMigrationStatus(client);
    console.log(`[migrate] Database: ${describeUrl(url)}`);
    applied.forEach((m) => console.log(`  applied  ${m.name}  (${new Date(m.applied_at).toISOString()})`));
    pending.forEach((m) => console.log(`  pending  ${m.name}`));
    modified.forEach((m) => console.log(`  EDITED   ${m.name}  <- changed after it was applied`));

    if (statusOnly) return;
    if (pending.length === 0) {
      console.log('[migrate] Nothing to do: the database is up to date.');
      return;
    }

    // ---- Backup first (skipped only for a brand-new, empty database) ----
    if (await hasUserTables(client)) {
      console.log('[migrate] Taking a backup before migrating...');
      const backup = await createBackup({ url, label: 'pre-migrate', outDir: opt('--backup-dir') && path.resolve(opt('--backup-dir')) });
      console.log(`[migrate] Backup saved: ${backup.file}`);

      const restoreServer =
        process.env.RESTORE_CHECK_URL || (isLocalDatabaseUrl(url) ? url : null);
      if (restoreServer) {
        const { problems } = await verifyBackup(backup.file, restoreServer);
        if (problems.length > 0) {
          throw new Error(`The backup did not restore correctly (${problems.join('; ')}). Nothing was migrated.`);
        }
        console.log('[migrate] Backup restore check passed.');
      } else {
        console.warn('[migrate] No local server for a restore check (RESTORE_CHECK_URL): backup not verified.');
      }
    } else {
      console.log('[migrate] Empty database: no backup needed.');
    }

    const done = await applyPendingMigrations(client);
    console.log(`[migrate] Done: applied ${done.length} migration(s).`);
  } finally {
    await client.end();
  }
};

main().catch((err) => {
  console.error(`[migrate] FAILED: ${err.message}`);
  process.exit(1);
});
