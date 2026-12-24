/**
 * Entry point: prepare the database (schema + seed), then start listening.
 */
import app from './app.js';
import config from './config/env.js';
import { initDatabase } from './db/init.js';
import pool from './db/pool.js';
import { verifyEmailConfig } from './services/emailService.js';

const start = async () => {
  try {
    await initDatabase();
  } catch (err) {
    console.error('[server] Could not initialise the database:', err.message);
    process.exit(1);
  }

  const server = app.listen(config.port, (err) => {
    // Express 5 passes listen errors (e.g. port already in use) to this callback.
    if (err) {
      console.error(
        err.code === 'EADDRINUSE'
          ? `[server] Port ${config.port} is already in use. Stop the other server or change PORT in .env.`
          : `[server] Could not start: ${err.message}`
      );
      process.exit(1);
    }
    console.log(`[server] Veva Styles API running on port ${config.port} (${config.nodeEnv})`);
    // Check the SMTP login in the background (never blocks or crashes startup).
    verifyEmailConfig();
  });

  // Graceful shutdown (Render sends SIGTERM when redeploying)
  const shutdown = () => {
    console.log('[server] Shutting down...');
    server.close(() => pool.end().then(() => process.exit(0)));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
};

start();
