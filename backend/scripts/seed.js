/**
 * Add the sample categories and products (for local testing only).
 *
 *   npm run db:seed
 *
 * Refuses to run when NODE_ENV=production or when DATABASE_URL is not a
 * database on this computer. Does nothing if the store already has products.
 */
import 'dotenv/config';
import { connect, describeUrl, isLocalDatabaseUrl } from './lib/pgTools.js';
import { categories, products } from '../src/db/seedData.js';

const main = async () => {
  const url = process.env.DATABASE_URL;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed: NODE_ENV is production.');
  }
  if (!url || !isLocalDatabaseUrl(url)) {
    throw new Error(`Refusing to seed: ${url ? describeUrl(url) : 'DATABASE_URL'} is not a local database.`);
  }

  const client = await connect(url);
  try {
    const { rows } = await client.query('SELECT COUNT(*)::int AS n FROM products');
    if (rows[0].n > 0) {
      console.log(`[seed] The store already has ${rows[0].n} products: nothing added.`);
      return;
    }

    await client.query('BEGIN');
    const categoryIds = {};
    for (const cat of categories) {
      const result = await client.query(
        `INSERT INTO categories (name, description) VALUES ($1, $2)
         ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description
         RETURNING id`,
        [cat.name, cat.description]
      );
      categoryIds[cat.name] = result.rows[0].id;
    }
    for (const p of products) {
      await client.query(
        `INSERT INTO products (name, description, price, stock, image_url, sizes, category_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [p.name, p.description, p.price, p.stock, p.image_url, p.sizes, categoryIds[p.category]]
      );
    }
    await client.query('COMMIT');
    console.log(`[seed] Added ${categories.length} categories and ${products.length} sample products.`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
};

main().catch((err) => {
  console.error(`[seed] FAILED: ${err.message}`);
  process.exit(1);
});
