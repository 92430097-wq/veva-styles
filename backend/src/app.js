/**
 * Express application: global middleware, routes and error handling.
 * Kept separate from server.js so the app can be imported without starting a server.
 */
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import config from './config/env.js';
import { query } from './db/pool.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';

import authRoutes from './routes/authRoutes.js';
import productRoutes from './routes/productRoutes.js';
import categoryRoutes from './routes/categoryRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import userRoutes from './routes/userRoutes.js';
import adminRoutes from './routes/adminRoutes.js';

const app = express();

// ---------- Security & parsing ----------
app.use(helmet()); // secure HTTP headers

app.use(
  cors({
    origin(origin, callback) {
      // Requests without an Origin header (curl, Postman, server-to-server) are allowed.
      if (!origin || config.clientUrls.includes(origin)) return callback(null, true);
      return callback(null, false); // browser will block the response
    },
  })
);

app.use(express.json({ limit: '100kb' }));
app.use(morgan(config.nodeEnv === 'production' ? 'combined' : 'dev')); // request logging

// ---------- Health check ----------
app.get('/api/health', async (req, res) => {
  let database = 'up';
  try {
    await query('SELECT 1');
  } catch {
    database = 'down';
  }
  res.status(database === 'up' ? 200 : 503).json({
    status: database === 'up' ? 'ok' : 'degraded',
    database,
    timestamp: new Date().toISOString(),
  });
});

app.get('/', (req, res) => {
  res.json({ name: 'Veva Styles API', health: '/api/health' });
});

// ---------- API routes ----------
app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/users', userRoutes);
app.use('/api/admin', adminRoutes);

// ---------- Errors (must be last) ----------
app.use(notFound);
app.use(errorHandler);

export default app;
