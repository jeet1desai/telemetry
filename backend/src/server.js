// ==============================
//  Server Entrypoint
// ==============================
import app from './app.js';
import { config } from './config/env.js';
import { explainDbError, pool } from './db/pool.js';
import { startFiaAutoSync } from './services/fiaDocs.js';
import { liveHub } from './services/live/hub.js';
import { ensureTelemetrySchema } from './services/openf1.js';
import { ensurePaddockSchema } from './services/paddock.js';
import { ensureTechnicalSchema } from './services/technicalUpdates.js';
import { logError, logInfo, logWarn } from './utils/logger.js';

let stopFiaSync = null;

process.on('uncaughtException', (err) => {
  logError('process', 'Uncaught exception', err);
  if (err?.code === 'EADDRINUSE') process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  const err = reason instanceof Error ? reason : new Error(String(reason));
  logError('process', 'Unhandled promise rejection', err);
});

const server = app.listen(config.port, async () => {
  logInfo('server', `Apex API (${config.nodeEnv}) listening on http://localhost:${config.port}`);
  liveHub.attach(server);
  try {
    await Promise.all([ensureTelemetrySchema(), ensurePaddockSchema(), ensureTechnicalSchema()]);
    const res = await pool.query('SELECT COUNT(*)::int AS count FROM circuits');
    logInfo(
      'db',
      `PostgreSQL connected (${config.db.database}@${config.db.host}:${config.db.port}) · ${res.rows[0].count} circuits`
    );
    stopFiaSync = startFiaAutoSync();
  } catch (err) {
    logWarn('db', `PostgreSQL notice: ${explainDbError(err)}`, err);
  }
});

function shutdown() {
  stopFiaSync?.();
  liveHub.close();
  const forceExit = setTimeout(() => process.exit(0), 5000);
  forceExit.unref();
  server.close(() => {
    pool.end().finally(() => process.exit(0));
  });
  server.closeAllConnections?.();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
