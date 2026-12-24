/**
 * Central configuration.
 * Loads variables from the .env file (in development) and exposes them as one
 * typed object, so the rest of the code never reads process.env directly.
 */
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

/** Split a comma separated string into a clean array ("a, b" -> ["a", "b"]). */
const toList = (value = '') =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,

  db: {
    connectionString: process.env.DATABASE_URL,
    // Render (and most hosted Postgres) requires SSL; local Postgres usually does not.
    ssl: process.env.DB_SSL === 'true',
  },

  jwt: {
    secret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },

  // Allowed front-end origins for CORS, e.g. "http://localhost:5173,https://user.github.io"
  clientUrls: toList(process.env.CLIENT_URL || 'http://localhost:5173'),

  // Default admin account created on first start
  admin: {
    name: process.env.ADMIN_NAME || 'Store Admin',
    email: process.env.ADMIN_EMAIL || 'admin@vevastyles.com',
    password: process.env.ADMIN_PASSWORD || 'Admin@123',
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

if (!config.db.connectionString) {
  console.warn('[config] DATABASE_URL is not set. The server cannot connect to PostgreSQL.');
}
if (config.nodeEnv === 'production' && !process.env.JWT_SECRET) {
  console.warn('[config] JWT_SECRET is not set. Using an insecure default secret!');
}

export default config;
