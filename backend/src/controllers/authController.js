/**
 * Authentication: signup, login and "who am I".
 * Note: we use Express 5, which forwards errors thrown in async handlers to the
 * error middleware automatically, so no try/catch wrapper is needed.
 */
import bcrypt from 'bcryptjs';
import { query } from '../db/pool.js';
import { signToken } from '../middleware/auth.js';
import ApiError from '../utils/ApiError.js';
import { notifySignup } from '../services/notificationService.js';

// Columns that are safe to send to the client (never the password hash).
export const PUBLIC_USER_COLUMNS = 'id, name, email, phone, role, created_at';

/** POST /api/auth/signup */
export const signup = async (req, res) => {
  const { name, email, password, phone } = req.body;

  const passwordHash = await bcrypt.hash(password, 10);

  // Duplicate e-mails are caught by the UNIQUE constraint -> 409 in errorHandler.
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
  // cannot find out which e-mails are registered.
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
