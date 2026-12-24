/**
 * Central configuration.
 * Loads variables from the .env file (in development) and exposes them as one
 * object, so the rest of the code never reads process.env directly.
 *
 * Safety checks run at import time:
 *  - production refuses to start without DATABASE_URL, a strong JWT_SECRET,
 *    ADMIN_EMAIL, a strong ADMIN_PASSWORD and FRONTEND_URL;
 *  - development refuses to use a database that is not on this computer, so a
 *    laptop can never write to the production database by accident.
 */
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

/** Split a comma separated string into a clean array ("a, b" -> ["a", "b"]). */
const toList = (value = '') =>
  value
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const isLocalUrl = (url) => {
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
};

// Values that must never be used in production.
const WEAK_SECRETS = new Set([
  'dev-only-secret-change-me',
  'change-this-to-a-long-random-string',
]);
const WEAK_PASSWORDS = new Set(['admin@123', 'admin123', 'password', 'changeme']);

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';
const databaseUrl = process.env.DATABASE_URL || '';

const frontendUrls = toList(process.env.FRONTEND_URL || process.env.CLIENT_URL || '');
if (!isProduction && !frontendUrls.includes('http://localhost:5173')) {
  frontendUrls.push('http://localhost:5173', 'http://127.0.0.1:5173');
}

const config = {
  nodeEnv,
  isProduction,
  port: Number(process.env.PORT) || 5000,

  db: {
    connectionString: databaseUrl,
    // Hosted Postgres (Neon) needs SSL; a local server usually does not.
    ssl: process.env.DB_SSL ? process.env.DB_SSL === 'true' : !isLocalUrl(databaseUrl),
    poolMax: Number(process.env.DB_POOL_MAX) || 5,
  },

  jwt: {
    secret: process.env.JWT_SECRET || (isProduction ? '' : 'dev-only-secret-change-me'),
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },

  // Allowed front-end origins for CORS (comma separated in FRONTEND_URL)
  frontendUrls,
  frontendUrl: frontendUrls[0] || 'http://localhost:5173',
  // Public URL of this API (used in links such as e-mails)
  apiUrl: (process.env.API_URL || `http://localhost:${Number(process.env.PORT) || 5000}`).replace(/\/+$/, ''),

  // Admin account created on start if it does not exist yet (never overwritten).
  // No defaults: without ADMIN_EMAIL and ADMIN_PASSWORD no admin is created.
  admin: {
    name: process.env.ADMIN_NAME || 'Store Admin',
    email: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
    password: process.env.ADMIN_PASSWORD || '',
  },

  // Real sending or log only (see services/deliveryGuard.js).
  // Default: "send" in production, "log" everywhere else (laptop and tests).
  notify: {
    mode: ['send', 'log'].includes(process.env.NOTIFY_MODE)
      ? process.env.NOTIFY_MODE
      : isProduction ? 'send' : 'log',
    devAllowlist: toList(process.env.DEV_EMAIL_ALLOWLIST || 'elyasemaan285@gmail.com').map((e) => e.toLowerCase()),
  },

  // Optional e-mail notifications (nodemailer). Leave empty to disable.
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'Veva Styles <no-reply@vevastyles.com>',
  },

  // Optional SMS notifications (Twilio REST API). Leave empty to disable.
  twilio: {
    accountSid: process.env.TWILIO_ACCOUNT_SID || '',
    authToken: process.env.TWILIO_AUTH_TOKEN || '',
    fromNumber: process.env.TWILIO_FROM_NUMBER || '',
  },
};

/** Returns a list of problems that must stop the server. */
export const checkConfig = () => {
  const problems = [];

  if (!databaseUrl) problems.push('DATABASE_URL is not set.');

  if (isProduction) {
    const secret = process.env.JWT_SECRET || '';
    if (!secret) problems.push('JWT_SECRET is not set.');
    else if (WEAK_SECRETS.has(secret) || secret.length < 32) {
      problems.push('JWT_SECRET is a default or too short (use at least 32 random characters).');
    }

    if (!config.admin.email) problems.push('ADMIN_EMAIL is not set.');
    const pw = config.admin.password;
    if (!pw) problems.push('ADMIN_PASSWORD is not set.');
    else if (WEAK_PASSWORDS.has(pw.toLowerCase()) || pw.length < 12) {
      problems.push('ADMIN_PASSWORD is a default or too short (use at least 12 characters).');
    }

    if (frontendUrls.length === 0) problems.push('FRONTEND_URL is not set (the store website address).');
  } else if (databaseUrl && !isLocalUrl(databaseUrl)) {
    problems.push(
      'DATABASE_URL points to a remote server, but NODE_ENV is not production. ' +
        'Development must use a local database (this protects the real store data).'
    );
  }

  return problems;
};

export default config;
