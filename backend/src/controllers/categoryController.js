/**
 * Categories: public list, admin create / update / archive / restore.
 */
import { query } from '../db/pool.js';
import ApiError from '../utils/ApiError.js';
import { isAdmin } from '../middleware/auth.js';

/** GET /api/categories (?archived=active|archived|all, admins only for the last two)
 *  product_count counts active products only. */
export const listCategories = async (req, res) => {
  const requested = ['active', 'archived', 'all'].includes(req.query.archived) ? req.query.archived : 'active';
  const archived = isAdmin(req) ? requested : 'active';
  const where = {
    active: 'WHERE c.archived_at IS NULL',
    archived: 'WHERE c.archived_at IS NOT NULL',
    all: '',
  }[archived];

  const { rows } = await query(
    `SELECT c.id, c.name, c.description, c.archived_at,
            COUNT(p.id) FILTER (WHERE p.archived_at IS NULL) AS product_count
     FROM categories c
     LEFT JOIN products p ON p.category_id = c.id
     ${where}
     GROUP BY c.id
     ORDER BY c.name`
  );
  res.json({ categories: rows });
};

/** GET /api/categories/:id */
export const getCategory = async (req, res) => {
  const { rows } = await query('SELECT * FROM categories WHERE id = $1', [req.params.id]);
  if (rows.length === 0) throw ApiError.notFound('Category not found.');
  res.json({ category: rows[0] });
};

/** POST /api/categories (admin). Duplicate names -> 409 via errorHandler. */
export const createCategory = async (req, res) => {
  const { name, description } = req.body;
  const { rows } = await query(
    'INSERT INTO categories (name, description) VALUES ($1, $2) RETURNING *',
    [name, description || null]
  );
  res.status(201).json({ category: rows[0] });
};

/** PUT /api/categories/:id (admin) */
export const updateCategory = async (req, res) => {
  const { name, description } = req.body;
  const { rows } = await query(
    'UPDATE categories SET name = $1, description = $2 WHERE id = $3 RETURNING *',
    [name, description || null, req.params.id]
  );
  if (rows.length === 0) throw ApiError.notFound('Category not found.');
  res.json({ category: rows[0] });
};

/** PATCH /api/categories/:id/archive (admin), also DELETE /api/categories/:id
 *  Refused while active products are still in the category: move them first. */
export const archiveCategory = async (req, res) => {
  const { rows } = await query(
    `SELECT c.id, COUNT(p.id) FILTER (WHERE p.archived_at IS NULL) AS active_products
     FROM categories c LEFT JOIN products p ON p.category_id = c.id
     WHERE c.id = $1 GROUP BY c.id`,
    [req.params.id]
  );
  if (rows.length === 0) throw ApiError.notFound('Category not found.');
  const count = rows[0].active_products;
  if (count > 0) {
    throw ApiError.conflict(
      `This category still has ${count} product${count === 1 ? '' : 's'}. Move ${count === 1 ? 'it' : 'them'} to another category first.`
    );
  }

  await query('UPDATE categories SET archived_at = COALESCE(archived_at, NOW()) WHERE id = $1', [
    req.params.id,
  ]);
  res.json({ message: 'Category archived. You can restore it from the Archived list.' });
};

/** PATCH /api/categories/:id/restore (admin) */
export const restoreCategory = async (req, res) => {
  const { rowCount } = await query('UPDATE categories SET archived_at = NULL WHERE id = $1', [
    req.params.id,
  ]);
  if (rowCount === 0) throw ApiError.notFound('Category not found.');
  res.json({ message: 'Category restored.' });
};
