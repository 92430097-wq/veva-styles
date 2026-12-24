/**
 * Users.
 *  - Any logged-in user: update their own profile (/api/users/me).
 *  - Admins: list users, view one, change roles, archive / restore users.
 *    An admin can never demote or archive their own account, so the store
 *    always keeps at least one admin. Archived users cannot log in, but they
 *    and their orders stay in the database.
 */
import bcrypt from 'bcryptjs';
import { query } from '../db/pool.js';
import ApiError from '../utils/ApiError.js';
import { PUBLIC_USER_COLUMNS } from './authController.js';

/** PUT /api/users/me */
export const updateMyProfile = async (req, res) => {
  const { name, email, phone, password, currentPassword } = req.body;

  let passwordHash = null;
  if (password) {
    // Changing the password requires the current one.
    const { rows } = await query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    const ok = await bcrypt.compare(currentPassword || '', rows[0].password_hash);
    if (!ok) throw ApiError.badRequest('Your current password is incorrect.');
    passwordHash = await bcrypt.hash(password, 10);
  }

  // COALESCE keeps the existing value when a field is not sent.
  // Phone: undefined = keep, '' = remove, anything else = new value.
  const { rows } = await query(
    `UPDATE users SET
       name          = COALESCE($1, name),
       email         = COALESCE($2, email),
       phone         = CASE WHEN $3::text IS NULL THEN phone ELSE NULLIF($3::text, '') END,
       password_hash = COALESCE($4, password_hash)
     WHERE id = $5
     RETURNING ${PUBLIC_USER_COLUMNS}`,
    [name ?? null, email ?? null, phone ?? null, passwordHash, req.user.id]
  );

  res.json({ user: rows[0], message: 'Profile updated.' });
};

/** GET /api/users (admin) with the number of orders per user. ?archived=active|archived|all */
export const listUsers = async (req, res) => {
  const where = {
    active: 'WHERE u.archived_at IS NULL',
    archived: 'WHERE u.archived_at IS NOT NULL',
    all: '',
  }[['active', 'archived', 'all'].includes(req.query.archived) ? req.query.archived : 'active'];

  const { rows } = await query(
    `SELECT u.id, u.name, u.email, u.phone, u.role, u.created_at, u.archived_at,
            COUNT(o.id) AS order_count
     FROM users u
     LEFT JOIN orders o ON o.user_id = u.id
     ${where}
     GROUP BY u.id
     ORDER BY u.created_at DESC, u.id DESC`
  );
  res.json({ users: rows });
};

/** GET /api/users/:id (admin) */
export const getUser = async (req, res) => {
  const { rows } = await query(`SELECT ${PUBLIC_USER_COLUMNS} FROM users WHERE id = $1`, [
    req.params.id,
  ]);
  if (rows.length === 0) throw ApiError.notFound('User not found.');
  res.json({ user: rows[0] });
};

/** PATCH /api/users/:id/role (admin) */
export const changeUserRole = async (req, res) => {
  if (Number(req.params.id) === Number(req.user.id)) {
    throw ApiError.badRequest('You cannot change your own role.');
  }
  const { rows } = await query(
    `UPDATE users SET role = $1 WHERE id = $2 RETURNING ${PUBLIC_USER_COLUMNS}`,
    [req.body.role, req.params.id]
  );
  if (rows.length === 0) throw ApiError.notFound('User not found.');
  res.json({ user: rows[0], message: `Role changed to ${req.body.role}.` });
};

/** PATCH /api/users/:id/archive (admin), also DELETE /api/users/:id
 *  The account can no longer log in; the user and their orders are kept. */
export const archiveUser = async (req, res) => {
  if (Number(req.params.id) === Number(req.user.id)) {
    throw ApiError.badRequest('You cannot archive your own account.');
  }
  const { rows } = await query(
    `UPDATE users SET archived_at = COALESCE(archived_at, NOW())
     WHERE id = $1 RETURNING id`,
    [req.params.id]
  );
  if (rows.length === 0) throw ApiError.notFound('User not found.');
  res.json({ message: 'User archived. They can no longer log in; their orders are kept.' });
};

/** PATCH /api/users/:id/restore (admin) */
export const restoreUser = async (req, res) => {
  const { rowCount } = await query('UPDATE users SET archived_at = NULL WHERE id = $1', [
    req.params.id,
  ]);
  if (rowCount === 0) throw ApiError.notFound('User not found.');
  res.json({ message: 'User restored. They can log in again.' });
};
