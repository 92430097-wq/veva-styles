/**
 * Authentication: signup, login, "who am I" and password reset.
 * Note: we use Express 5, which forwards errors thrown in async handlers to the
 * error middleware automatically, so no try/catch wrapper is needed.
 */
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import config from '../config/env.js';
import { query, withTransaction } from '../db/pool.js';
import { signToken } from '../middleware/auth.js';
import ApiError from '../utils/ApiError.js';
import { notifySignup, notifyPasswordReset } from '../services/notificationService.js';

// Columns that are safe to send to the client (never the password hash).
export const PUBLIC_USER_COLUMNS = 'id, name, email, phone, role, created_at';

/** POST /api/auth/signup */
export const signup = async (req, res) => {
  const { name, email, password, phone } = req.body;

  const passwordHash = await bcrypt.hash(password, 10);

  // Duplicate emails are caught by the UNIQUE constraint -> 409 in errorHandler.
  // New accounts are always customers; the role cannot be chosen at signup.
  const { rows } = await query(
    `INSERT INTO users (name, email, password_hash, phone)
     VALUES ($1, $2, $3, $4)
     RETURNING ${PUBLIC_USER_COLUMNS}`,
    [name, email, passwordHash, phone || null]
  );
  const user = rows[0];

  notifySignup(user);

  res.status(201).json({ token: signToken(user), user });
};

/** POST /api/auth/login */
export const login = async (req, res) => {
  const { email, password } = req.body;

  const { rows } = await query(
    `SELECT ${PUBLIC_USER_COLUMNS}, password_hash, archived_at FROM users WHERE email = $1`,
    [email]
  );
  const found = rows[0];

  // Same message for "no such user" and "wrong password" so attackers
  // cannot find out which emails are registered.
  const passwordOk = found && (await bcrypt.compare(password, found.password_hash));
  if (!passwordOk) {
    throw ApiError.unauthorized('Invalid email or password.');
  }

  if (found.archived_at) {
    throw ApiError.forbidden('This account has been deactivated. Please contact the store.');
  }

  const { password_hash: _ignored, archived_at: _archived, ...user } = found;
  res.json({ token: signToken(user), user });
};

/** GET /api/auth/me (authenticate middleware already loaded req.user) */
export const me = async (req, res) => {
  res.json({ user: req.user });
};

/* ------------------------------------------------------------------ */
/* Password reset                                                      */
/* ------------------------------------------------------------------ */

const RESET_MINUTES = 60;
const RESET_MAX_PER_HOUR = 3; // per account, on top of the per-IP limit in the route
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

const FORGOT_MESSAGE =
  `If an account exists for this email, we have sent a link to choose a new password. ` +
  `It works for ${RESET_MINUTES} minutes. Check your spam folder if you do not see it.`;

/** Create a token and email the link. Runs after the response is sent. */
const startPasswordReset = async (email, ip) => {
  const { rows } = await query(
    'SELECT id, name, email FROM users WHERE email = $1 AND archived_at IS NULL',
    [email]
  );
  const user = rows[0];
  if (!user) return; // unknown or deactivated: do nothing, say nothing

  // 32 random bytes in the link; only the SHA-256 hash is stored.
  const token = crypto.randomBytes(32).toString('base64url');
  const created = await withTransaction(async (client) => {
    // Lock the user row so two requests at the same moment are counted one after the other.
    await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [user.id]);
    const { rows: recent } = await client.query(
      "SELECT COUNT(*)::int AS n FROM password_reset_tokens WHERE user_id = $1 AND created_at > NOW() - INTERVAL '1 hour'",
      [user.id]
    );
    if (recent[0].n >= RESET_MAX_PER_HOUR) return false;

    // Only the newest link works.
    await client.query(
      'UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL',
      [user.id]
    );
    await client.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, requested_ip)
       VALUES ($1, $2, NOW() + make_interval(mins => $3), $4)`,
      [user.id, hashToken(token), RESET_MINUTES, ip || null]
    );
    return true;
  });
  if (!created) {
    console.log(`[auth] Password reset for user #${user.id} not sent: ${RESET_MAX_PER_HOUR} links already sent this hour.`);
    return;
  }

  // The token is in the #fragment, so it is never sent to any server in a
  // request line or Referer header, and never appears in access logs.
  const link = `${config.frontendUrl}/reset-password#token=${token}`;
  notifyPasswordReset(user, link, RESET_MINUTES);
};

/**
 * POST /api/auth/forgot-password  { email }
 * Always the same answer, and the work happens after answering, so the
 * response does not reveal whether an email is registered.
 */
export const forgotPassword = async (req, res) => {
  const { email } = req.body;
  res.json({ message: FORGOT_MESSAGE });
  startPasswordReset(email, req.ip).catch((err) =>
    console.error(`[auth] Password reset could not be started: ${err.message}`)
  );
};

/** POST /api/auth/reset-password  { token, password } */
export const resetPassword = async (req, res) => {
  const { token, password } = req.body;
  const passwordHash = await bcrypt.hash(password, 10);

  const userId = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT t.id, t.user_id
         FROM password_reset_tokens t
         JOIN users u ON u.id = t.user_id AND u.archived_at IS NULL
        WHERE t.token_hash = $1 AND t.used_at IS NULL AND t.expires_at > NOW()
        FOR UPDATE OF t`,
      [hashToken(token)]
    );
    const found = rows[0];
    if (!found) {
      throw ApiError.badRequest('This link is invalid, already used or expired. Please ask for a new one.');
    }
    await client.query(
      'UPDATE users SET password_hash = $1, password_changed_at = NOW() WHERE id = $2',
      [passwordHash, found.user_id]
    );
    // This link and any other open link of this account stop working.
    await client.query(
      'UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL',
      [found.user_id]
    );
    return found.user_id;
  });

  console.log(`[auth] Password reset completed for user #${userId}.`);
  res.json({ message: 'Your password has been changed. You can now log in with the new password.' });
};
