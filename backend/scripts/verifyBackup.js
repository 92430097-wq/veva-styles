/**
 * Prove that a backup can be restored.
 *
 *   npm run db:verify-backup                       newest backup in backend/backups/
 *   npm run db:verify-backup -- backups/x.dump.gpg a specific file
 *
 * Steps: decrypt (if .gpg) -> create a temporary database "restore_check_<time>"
 * on a LOCAL PostgreSQL server -> pg_restore into it -> compare row counts,
 * highest ids, row checksums and sequences with the backup's .json manifest
 * -> drop the temporary database. The source database is never touched.
 *
 * The local server comes from RESTORE_CHECK_URL, or DATABASE_URL if it is local.
 */
import 'dotenv/config';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  findPgTool,
  pgEnv,
  run,
  connect,
  collectStats,
  compareStats,
  printStats,
  isLocalDatabaseUrl,
  withDatabase,
} from './lib/pgTools.js';
import { DEFAULT_BACKUP_DIR, decryptFile } from './backup.js';

/** Newest backup file in a folder. */
const newestBackup = (dir) => {
  if (!fs.existsSync(dir)) return null;
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.dump') || f.endsWith('.dump.gpg'))
    .map((f) => path.join(dir, f))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return files[0] || null;
};

export const verifyBackup = async (backupFile, serverUrl) => {
  const manifestFile = backupFile.replace(/\.dump(\.gpg)?$/, '.json');
  if (!fs.existsSync(manifestFile)) throw new Error(`Manifest not found: ${manifestFile}`);
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));

  let dumpFile = backupFile;
  let tempDump = null;
  if (backupFile.endsWith('.gpg')) {
    if (!process.env.BACKUP_PASSPHRASE) throw new Error('BACKUP_PASSPHRASE is needed to decrypt this backup.');
    tempDump = path.join(os.tmpdir(), `verify-${Date.now()}.dump`);
    await decryptFile(backupFile, tempDump, process.env.BACKUP_PASSPHRASE);
    dumpFile = tempDump;
  }

  const scratchName = `restore_check_${Date.now()}`;
  const admin = await connect(withDatabase(serverUrl, 'postgres'));
  try {
    await admin.query(`CREATE DATABASE ${admin.escapeIdentifier(scratchName)}`);
    const scratchUrl = withDatabase(serverUrl, scratchName);
    try {
      await run(
        findPgTool('pg_restore'),
        ['--no-owner', '--no-acl', '--exit-on-error', '--dbname', scratchName, dumpFile],
        { env: pgEnv(scratchUrl), label: 'pg_restore' }
      );

      const client = await connect(scratchUrl);
      let restored;
      try {
        restored = await collectStats(client);
      } finally {
        await client.end();
      }
      return { manifest, restored, problems: compareStats(manifest.stats, restored) };
    } finally {
      // Only ever drops the temporary database created above.
      await admin.query(`DROP DATABASE IF EXISTS ${admin.escapeIdentifier(scratchName)} WITH (FORCE)`);
    }
  } finally {
    await admin.end();
    if (tempDump) fs.rmSync(tempDump, { force: true });
  }
};

// ---------- Command line ----------
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  try {
    const arg = process.argv[2];
    const file = arg ? path.resolve(arg) : newestBackup(DEFAULT_BACKUP_DIR);
    if (!file || !fs.existsSync(file)) throw new Error('No backup file found. Run npm run db:backup first.');

    const serverUrl = process.env.RESTORE_CHECK_URL || process.env.DATABASE_URL;
    if (!serverUrl || !isLocalDatabaseUrl(serverUrl)) {
      throw new Error('Restore checks run on a local PostgreSQL server. Set RESTORE_CHECK_URL to one.');
    }

    console.log(`[verify] Restoring ${path.basename(file)} into a temporary database...`);
    const { manifest, restored, problems } = await verifyBackup(file, serverUrl);
    printStats(restored);
    if (problems.length > 0) {
      console.error('[verify] FAILED: the restored data does not match the backup:');
      problems.forEach((p) => console.error(`  - ${p}`));
      process.exit(1);
    }
    console.log(
      `[verify] OK: backup from ${manifest.createdAt} restores to identical data ` +
        '(row counts, ids, row checksums, sequences, references).'
    );
  } catch (err) {
    console.error(`[verify] FAILED: ${err.message}`);
    process.exit(1);
  }
}
