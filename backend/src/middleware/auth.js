/**
 * Authentication and role-based access control (RBAC) middleware.
 *
 *   router.get('/me', authenticate, handler)                     -> any logged-in user
 *   router.post('/', authenticate, authorize('admin'), handler)  -> admins only
 */
import jwt from 'jsonwebtoken';
import config from '../config/env.js';
import { query } from '../db/pool.js';
import ApiError from '../utils/ApiError.js';

/** Create a signed JWT for a user. Only the id and role go in the token. */
export const signToken = (user) =>
  jwt.sign({ id: user.id, role: user.role }, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn,
  });

/**
 * Verify the "Authorization: Bearer <token>" header.
 * The user is loaded from the database, so a deleted user or a changed role
 * takes effect immediately even if the old token has not expired yet.
 */
export const authenticate = async (req, res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return next(ApiError.unauthorized('Authentication required. Please log in.'));
  }

  let payload;
  try {
    payload = jwt.verify(token, config.jwt.secret);
  } catch {
    return next(ApiError.unauthorized('Your session is invalid or has expired. Please log in again.'));
  }

  try {
    const { rows } = await query(
      `SELECT id, name, email, phone, role, created_at, password_changed_at
         FROM users WHERE id = $1 AND archived_at IS NULL`,
      [payload.id]
    );
    if (rows.length === 0) {
      return next(ApiError.unauthorized('This account is no longer active.'));
    }
    const { password_changed_at: changedAt, ...user } = rows[0];
    // A session created before the last password reset no longer works.
    if (changedAt && payload.iat < Math.floor(new Date(changedAt).getTime() / 1000)) {
      return next(ApiError.unauthorized('Your password was changed. Please log in again.'));
    }
    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
};

/** Allow the request only if the logged-in user has one of the given roles. */
export const authorize =
  (...allowedRoles) =>
  (req, res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!allowedRoles.includes(req.user.role)) {
      return next(ApiError.forbidden('Access denied: this action requires admin privileges.'));
    }
    return next();
  };

/**
 * Like authenticate, but a request without a (valid) token simply continues
 * as a guest. Used on public routes that show more to admins (archived items).
 */
export const optionalAuthenticate = (req, res, next) => {
  if (!req.headers.authorization) return next();
  return authenticate(req, res, (err) => {
    if (err) req.user = undefined; // bad/expired token on a public route = guest
    next();
  });
};

export const isAdmin = (req) => req.user?.role === 'admin';
