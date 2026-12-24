/**
 * Full database backup.
 *
 *   npm run db:backup                        backs up DATABASE_URL (must be local)
 *   npm run db:backup -- --env PROD_DATABASE_URL --allow-remote   (used by GitHub Actions)
 *   npm run db:backup -- --out ../somewhere
 *
 * Writes two files into backend/backups/ (never committed to git):
 *   <db>-<timestamp>.dump(.gpg)   pg_dump custom format, AES-256 encrypted when
 *                                 BACKUP_PASSPHRASE is set
 *   <db>-<timestamp>.json         row counts, highest ids and checksums of every
 *                                 table, used by db:verify-backup to prove the
 *                                 backup restores to exactly the same data
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  findPgTool,
  pgEnv,
  run,
  connect,
  collectStats,
  describeUrl,
  databaseName,
  isLocalDatabaseUrl,
} from './lib/pgTools.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_BACKUP_DIR = path.resolve(__dirname, '..', 'backups');

/** Encrypt a file with gpg (AES-256); the passphrase goes through stdin. */
const encryptFile = (input, output, passphrase) =>
  new Promise((resolve, reject) => {
    const child = spawn(
      'gpg',
      [
        '--batch', '--yes', '--quiet',
        '--pinentry-mode', 'loopback',
        '--passphrase-fd', '0',
        '--symmetric', '--cipher-algo', 'AES256',
        '--output', output,
        input,
      ],
      { stdio: ['pipe', 'inherit', 'pipe'] }
    );
    let stderr = '';
    child.stderr.on('data', (c) => (stderr += c));
    child.on('error', (err) =>
      reject(new Error(`gpg is needed to encrypt backups (${err.message}).`))
    );
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`gpg failed: ${stderr.trim()}`))
    );
    child.stdin.end(passphrase);
  });

/** Decrypt a .gpg backup into a temporary .dump file. */
export const decryptFile = (input, output, passphrase) =>
  new Promise((resolve, reject) => {
    const child = spawn(
      'gpg',
      [
        '--batch', '--yes', '--quiet',
        '--pinentry-mode', 'loopback',
        '--passphrase-fd', '0',
        '--decrypt', '--output', output,
        input,
      ],
      { stdio: ['pipe', 'inherit', 'pipe'] }
    );
    let stderr = '';
    child.stderr.on('data', (c) => (stderr += c));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`gpg could not decrypt: ${stderr.trim()}`))
    );
    child.stdin.end(passphrase);
  });

/**
 * Create a backup and return { file, manifestFile, stats }.
 * Throws if anything goes wrong, so callers (like db:migrate) can stop.
 */
export const createBackup = async ({ url, outDir = DEFAULT_BACKUP_DIR, label = '' }) => {
  fs.mkdirSync(outDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const base = `${databaseName(url).toLowerCase()}-${stamp}${label ? `-${label}` : ''}`;
  const dumpFile = path.join(outDir, `${base}.dump`);
  const manifestFile = path.join(outDir, `${base}.json`);

  // Facts about the data at backup time
  const client = await connect(url);
  let stats;
  let serverVersion;
  try {
    stats = await collectStats(client);
    serverVersion = (await client.query('SHOW server_version')).rows[0].server_version;
  } finally {
    await client.end();
  }

  const pgDump = findPgTool('pg_dump');
  await run(pgDump, ['--format=custom', '--no-owner', '--no-acl', '--file', dumpFile], {
    env: pgEnv(url),
    label: 'pg_dump',
  });

  const size = fs.statSync(dumpFile).size;
  if (size === 0) throw new Error('pg_dump produced an empty file.');

  let file = dumpFile;
  const passphrase = process.env.BACKUP_PASSPHRASE;
  if (passphrase) {
    file = `${dumpFile}.gpg`;
    await encryptFile(dumpFile, file, passphrase);
    fs.rmSync(dumpFile);
  }

  const manifest = {
    createdAt: new Date().toISOString(),
    source: describeUrl(url),
    serverVersion,
    file: path.basename(file),
    encrypted: Boolean(passphrase),
    bytes: fs.statSync(file).size,
    stats,
  };
  fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));

  return { file, manifestFile, stats, manifest };
};

// ---------- Command line ----------
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const args = process.argv.slice(2);
  const opt = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const envName = opt('--env') || 'DATABASE_URL';
  const url = process.env[envName];
  const outDir = opt('--out') ? path.resolve(opt('--out')) : DEFAULT_BACKUP_DIR;

  try {
    if (!url) throw new Error(`${envName} is not set.`);
    if (args.includes('--require-encryption') && !process.env.BACKUP_PASSPHRASE) {
      throw new Error('BACKUP_PASSPHRASE is not set: refusing to make an unencrypted backup.');
    }
    if (!isLocalDatabaseUrl(url) && !args.includes('--allow-remote')) {
      throw new Error(
        `${envName} points to a remote server (${describeUrl(url)}). ` +
          'Production backups run in GitHub Actions; add --allow-remote only if you really mean it.'
      );
    }
    console.log(`[backup] Backing up ${describeUrl(url)} ...`);
    const { file, manifest } = await createBackup({ url, outDir, label: opt('--label') || '' });
    const rows = Object.values(manifest.stats.tables).reduce((n, t) => n + t.rows, 0);
    console.log(
      `[backup] OK: ${file} (${(manifest.bytes / 1024).toFixed(1)} KB, ` +
        `${Object.keys(manifest.stats.tables).length} tables, ${rows} rows, ` +
        `${manifest.encrypted ? 'encrypted' : 'NOT encrypted: set BACKUP_PASSPHRASE to encrypt'})`
    );
  } catch (err) {
    console.error(`[backup] FAILED: ${err.message}`);
    process.exit(1);
  }
}
