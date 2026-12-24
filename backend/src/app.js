/**
 * Express application: global middleware, routes and error handling.
 * Kept separate from server.js so the app can be imported without starting a server.
 */
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import config from './config/env.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';

import authRoutes from './routes/authRoutes.js';
import productRoutes from './routes/productRoutes.js';
import categoryRoutes from './routes/categoryRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import userRoutes from './routes/userRoutes.js';
import adminRoutes from './routes/adminRoutes.js';

const app = express();

// ---------- Security & parsing ----------
app.set('trust proxy', 1); // Render puts one proxy in front of the app
app.use(helmet()); // secure HTTP headers

app.use(
  cors({
    origin(origin, callback) {
      // Requests without an Origin header (curl, Postman, server-to-server) are allowed.
      if (!origin || config.frontendUrls.includes(origin)) return callback(null, true);
      return callback(null, false); // browser will block the response
    },
  })
);

app.use(express.json({ limit: '100kb' }));
app.use(morgan(config.nodeEnv === 'production' ? 'combined' : 'dev')); // request logging

// ---------- Health check ----------
// Answers 200 without touching the database, so uptime pings keep the API
// awake but let Neon suspend the database when nobody is shopping.
const health = (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ status: 'ok', uptime: Math.round(process.uptime()), timestamp: new Date().toISOString() });
};
app.get('/health', health);
app.get('/api/health', health);

app.get('/', (req, res) => {
  res.json({ name: 'Veva Styles API', health: '/health' });
});

// ---------- Store details (footer contact info, from env; no database) ----------
app.get('/api/store', (req, res) => {
  res.set('Cache-Control', 'public, max-age=300');
  const { name, address, email, phone, instagram, facebook, tiktok } = config.store;
  res.json({ store: { name, address, email, phone, instagram, facebook, tiktok } });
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
