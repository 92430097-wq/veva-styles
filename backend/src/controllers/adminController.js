/**
 * Admin dashboard statistics.
 */
import { query } from '../db/pool.js';

const LOW_STOCK_THRESHOLD = 5;

/** GET /api/admin/stats */
export const getStats = async (req, res) => {
  // Independent queries run in parallel.
  const [totals, byStatus, lowStock, recent, monthly] = await Promise.all([
    query(
      `SELECT
         (SELECT COUNT(*) FROM users WHERE archived_at IS NULL)    AS total_users,
         (SELECT COUNT(*) FROM products WHERE archived_at IS NULL) AS total_products,
         (SELECT COUNT(*) FROM orders)   AS total_orders,
         -- Revenue ignores cancelled orders
         (SELECT COALESCE(SUM(total), 0) FROM orders WHERE status <> 'cancelled') AS revenue`
    ),
    query('SELECT status, COUNT(*) AS count FROM orders GROUP BY status'),
    query(
      `SELECT id, name, stock FROM products
       WHERE stock <= $1 AND archived_at IS NULL
       ORDER BY stock ASC, name ASC`,
      [LOW_STOCK_THRESHOLD]
    ),
    query(
      `SELECT o.id, o.total, o.status, o.created_at, u.name AS customer_name
       FROM orders o JOIN users u ON u.id = o.user_id
       ORDER BY o.created_at DESC, o.id DESC
       LIMIT 5`
    ),
    // Revenue for the last 6 months (for the chart)
    query(
      `SELECT TO_CHAR(DATE_TRUNC('month', created_at), 'YYYY-MM') AS month,
              COALESCE(SUM(total), 0) AS revenue,
              COUNT(*) AS orders
       FROM orders
       WHERE status <> 'cancelled' AND created_at >= DATE_TRUNC('month', NOW()) - INTERVAL '5 months'
       GROUP BY 1
       ORDER BY 1`
    ),
  ]);

  // Always return every status, even those with 0 orders.
  const ordersByStatus = { pending: 0, processing: 0, shipped: 0, delivered: 0, cancelled: 0 };
  byStatus.rows.forEach((row) => {
    ordersByStatus[row.status] = row.count;
  });

  const t = totals.rows[0];
  res.json({
    totalUsers: t.total_users,
    totalProducts: t.total_products,
    totalOrders: t.total_orders,
    revenue: t.revenue,
    ordersByStatus,
    lowStockThreshold: LOW_STOCK_THRESHOLD,
    lowStockProducts: lowStock.rows,
    recentOrders: recent.rows,
    monthlyRevenue: monthly.rows,
  });
};
