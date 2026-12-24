/**
 * Copy the whole local database into a new, EMPTY database (e.g. Neon).
 *
 *   npm run db:copy-to-new
 *
 * Source: DATABASE_URL (must be on this computer).
 * Target: NEW_DATABASE_URL (may be remote; must not contain any tables yet).
 *
 * The copy is restored in ONE transaction: if anything fails, the target is
 * left empty. Afterwards every table is compared: row counts, highest ids,
 * an md5 of every row, sequence values and broken references.
 * The source database is only read, never changed.
 */
import 'dotenv/config';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  findPgTool,
  pgEnv,
  run,
  connect,
  collectStats,
  compareStats,
  printStats,
  describeUrl,
  isLocalDatabaseUrl,
} from './lib/pgTools.js';

const main = async () => {
  const source = process.env.DATABASE_URL;
  const target = process.env.NEW_DATABASE_URL;
  if (!source) throw new Error('DATABASE_URL (the source) is not set.');
  if (!target) throw new Error('NEW_DATABASE_URL (the target) is not set in backend/.env.');
  if (!isLocalDatabaseUrl(source)) throw new Error('The source (DATABASE_URL) must be your local database.');
  if (source === target) throw new Error('Source and target are the same database.');

  console.log(`[copy] Source: ${describeUrl(source)}`);
  console.log(`[copy] Target: ${describeUrl(target)}`);

  // ---- The target must be empty ----
  const targetClient = await connect(target);
  try {
    const { rows } = await targetClient.query(
      "SELECT COUNT(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'"
    );
    if (rows[0].n > 0) {
      throw new Error(
        `The target already has ${rows[0].n} table(s). Nothing was copied, so nothing can be overwritten.`
      );
    }
    const version = (await targetClient.query('SHOW server_version')).rows[0].server_version;
    console.log(`[copy] Target is empty (PostgreSQL ${version}).`);
  } finally {
    await targetClient.end();
  }

  // ---- Dump the source ----
  const sourceClient = await connect(source);
  let sourceStats;
  try {
    sourceStats = await collectStats(sourceClient);
  } finally {
    await sourceClient.end();
  }

  const dumpFile = path.join(os.tmpdir(), `veva-copy-${Date.now()}.dump`);
  try {
    await run(findPgTool('pg_dump'), ['--format=custom', '--no-owner', '--no-acl', '--file', dumpFile], {
      env: pgEnv(source),
      label: 'pg_dump',
    });

    // ---- Restore into the target, all or nothing ----
    console.log('[copy] Restoring into the target (single transaction)...');
    await run(
      findPgTool('pg_restore'),
      ['--no-owner', '--no-acl', '--exit-on-error', '--single-transaction', '--dbname', pgEnv(target).PGDATABASE, dumpFile],
      { env: pgEnv(target), label: 'pg_restore' }
    );
  } finally {
    fs.rmSync(dumpFile, { force: true });
  }

  // ---- Compare ----
  const check = await connect(target);
  let targetStats;
  try {
    targetStats = await collectStats(check);
  } finally {
    await check.end();
  }

  console.log('[copy] Target now contains:');
  printStats(targetStats);
  const problems = compareStats(sourceStats, targetStats);
  if (problems.length > 0) {
    console.error('[copy] MISMATCH between source and target:');
    problems.forEach((p) => console.error(`  - ${p}`));
    process.exit(1);
  }
  console.log(
    '[copy] OK: identical row counts, ids, row contents, sequences and references. ' +
      'The source database was not changed.'
  );
};

main().catch((err) => {
  console.error(`[copy] FAILED: ${err.message}`);
  process.exit(1);
});
