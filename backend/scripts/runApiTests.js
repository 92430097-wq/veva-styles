/**
 * Run the API tests safely.
 *
 *   npm test        (same as npm run test:api)
 *
 *  1. Creates a brand-new local database "veva_test_<time>" (never The_Gent,
 *     never Neon: the server must be on this computer).
 *  2. Applies the migrations and the sample products.
 *  3. Starts the API on port 5055 with NOTIFY_MODE=log and every SMTP / Twilio
 *     setting emptied, so no e-mail or SMS can leave this computer.
 *  4. Runs scripts/smokeTest.js against it, then scripts/testEmailProviders.js
 *     (the Gmail and Brevo code against fake Google/Brevo servers on this computer).
 *  5. Fails if the server log shows any message that was really sent.
 *  6. Stops the server and drops the test database, so no test users or
 *     orders are left behind (even when a test fails).
 */
import 'dotenv/config';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { connect, isLocalDatabaseUrl, withDatabase } from './lib/pgTools.js';
import { applyPendingMigrations } from '../src/db/migrations.js';
import { categories, products } from '../src/db/seedData.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = path.resolve(__dirname, '..');
const PORT = 5055;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const serverUrl = process.env.DATABASE_URL;
if (!serverUrl || !isLocalDatabaseUrl(serverUrl)) {
  console.error('Tests need a local PostgreSQL server (DATABASE_URL on localhost).');
  process.exit(1);
}

const testDb = `veva_test_${Date.now()}`;
const testUrl = withDatabase(serverUrl, testDb);

// Environment for the test server and the test script: no real delivery possible.
const testEnv = {
  ...process.env,
  NODE_ENV: 'development',
  DATABASE_URL: testUrl,
  NEW_DATABASE_URL: '',
  PORT: String(PORT),
  NOTIFY_MODE: 'log',
  DEV_EMAIL_ALLOWLIST: 'nobody@example.com',
  SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', SMTP_FROM: '',
  EMAIL_PROVIDER: 'none', BREVO_API_KEY: '', GMAIL_CLIENT_ID: '', GMAIL_CLIENT_SECRET: '', GMAIL_REFRESH_TOKEN: '',
  EMAIL_FROM: 'store-test@example.com', STORE_EMAIL: 'store-test@example.com',
  STORE_ADDRESS: 'Andaket, Akkar, Lebanon', STORE_PHONE: '', STORE_INSTAGRAM_URL: '', STORE_FACEBOOK_URL: '', STORE_TIKTOK_URL: '',
  TWILIO_ACCOUNT_SID: '', TWILIO_AUTH_TOKEN: '', TWILIO_FROM_NUMBER: '',
  ADMIN_NAME: 'Test Admin',
  ADMIN_EMAIL: 'test-admin@example.com',
  ADMIN_PASSWORD: `Test-${crypto.randomBytes(12).toString('hex')}`,
  JWT_SECRET: crypto.randomBytes(32).toString('hex'),
  SMOKE_API_URL: `http://localhost:${PORT}`,
  VEVA_TEST_RUN: '1',
  // The server log is mirrored here so the test can read the development-only
  // password-reset link (never printed in production).
  VEVA_TEST_SERVER_LOG: path.join(os.tmpdir(), `veva-test-server-${Date.now()}.log`),
};

const prepareDatabase = async () => {
  const admin = await connect(withDatabase(serverUrl, 'postgres'));
  try {
    await admin.query(`CREATE DATABASE ${admin.escapeIdentifier(testDb)}`);
  } finally {
    await admin.end();
  }
  const client = await connect(testUrl);
  try {
    await applyPendingMigrations(client, () => {});
    const ids = {};
    for (const c of categories) {
      const r = await client.query('INSERT INTO categories (name, description) VALUES ($1, $2) RETURNING id', [c.name, c.description]);
      ids[c.name] = r.rows[0].id;
    }
    for (const p of products) {
      await client.query(
        `INSERT INTO products (name, description, price, stock, image_url, sizes, category_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [p.name, p.description, p.price, p.stock, p.image_url, p.sizes, ids[p.category]]
      );
    }
  } finally {
    await client.end();
  }
};

const dropDatabase = async () => {
  if (!/^veva_test_\d+$/.test(testDb)) return; // only ever the database made above
  const admin = await connect(withDatabase(serverUrl, 'postgres'));
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${admin.escapeIdentifier(testDb)} WITH (FORCE)`);
  } finally {
    await admin.end();
  }
};

const waitForHealth = async () => {
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(`http://localhost:${PORT}/health`);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await sleep(500);
  }
  throw new Error('The test server did not start.');
};

const main = async () => {
  let server;
  let serverLog = '';
  let exitCode = 1;
  try {
    console.log(`[test] Creating test database ${testDb} ...`);
    await prepareDatabase();

    server = spawn(process.execPath, ['src/server.js'], { cwd: BACKEND, env: testEnv });
    const mirror = (d) => {
      serverLog += d;
      fs.appendFileSync(testEnv.VEVA_TEST_SERVER_LOG, d);
    };
    server.stdout.on('data', mirror);
    server.stderr.on('data', mirror);
    await waitForHealth();

    const tests = spawn(process.execPath, ['scripts/smokeTest.js'], { cwd: BACKEND, env: testEnv, stdio: 'inherit' });
    exitCode = await new Promise((resolve) => tests.on('close', resolve));

    // Gmail and Brevo code against fake servers on this computer (same test database).
    const brevo = spawn(process.execPath, ['scripts/testEmailProviders.js'], { cwd: BACKEND, env: testEnv, stdio: 'inherit' });
    const brevoCode = await new Promise((resolve) => brevo.on('close', resolve));
    if (brevoCode !== 0) exitCode = 1;

    const sent = serverLog.split('\n').filter((l) => /\[(email|sms)\] Sent/.test(l));
    const logged = serverLog.split('\n').filter((l) => /\[(email|sms)\] Not sent/.test(l)).length;
    if (sent.length > 0) {
      console.error(`[test] FAILED: ${sent.length} message(s) were really sent:`);
      sent.forEach((l) => console.error(`  ${l}`));
      exitCode = 1;
    } else {
      console.log(`[test] No e-mail or SMS was sent (${logged} message(s) only logged).`);
    }
  } catch (err) {
    console.error(`[test] ${err.message}`);
    if (serverLog) console.error(serverLog.slice(-2000));
  } finally {
    if (server) server.kill();
    await sleep(500);
    await dropDatabase().catch((err) => console.error(`[test] Could not drop ${testDb}: ${err.message}`));
    fs.rmSync(testEnv.VEVA_TEST_SERVER_LOG, { force: true });
    console.log(`[test] Test database ${testDb} removed.`);
  }
  process.exit(exitCode);
};

main();
