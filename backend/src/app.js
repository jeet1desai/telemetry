// ==============================
//  Express Application Setup
// ==============================
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { config } from './config/env.js';
import { explainDbError } from './db/pool.js';
import circuitsRouter from './routes/circuits.js';
import fiaDocsRouter from './routes/fiaDocs.js';
import liveRouter from './routes/live.js';
import paddockRouter from './routes/paddock.js';
import technicalUpdatesRouter from './routes/technicalUpdates.js';
import telemetryRouter from './routes/telemetry.js';
import { logError } from './utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDistDir = path.resolve(__dirname, '../../frontend/dist');
const frontendIndexPath = path.join(frontendDistDir, 'index.html');

const app = express();

app.disable('x-powered-by');
if (config.trustProxy !== false) {
  app.set('trust proxy', config.trustProxy);
}

const frameAncestors =
  config.corsOrigin === '*'
    ? '*'
    : `'self' ${Array.isArray(config.corsOrigin) ? config.corsOrigin.join(' ') : ''}`.trim();

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.path.startsWith('/api/fia-docs/') && req.path.endsWith('/pdf')) {
    res.setHeader('Content-Security-Policy', `frame-ancestors ${frameAncestors}`);
  } else {
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  }
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (config.isProd && req.secure) {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
  next();
});

app.use(
  cors({
    origin: config.isProd ? config.corsOrigin : true,
  })
);
app.use(express.json({ limit: '1mb' }));

app.use('/api', circuitsRouter);
app.use('/api', paddockRouter);
app.use('/api', fiaDocsRouter);
app.use('/api', technicalUpdatesRouter);
app.use('/api', telemetryRouter);
app.use('/api', liveRouter);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

if (config.serveFrontend && fs.existsSync(frontendIndexPath)) {
  app.use(
    express.static(frontendDistDir, {
      index: false,
      setHeaders(res, filePath) {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else if (path.basename(filePath) === 'index.html') {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/ws')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(frontendIndexPath);
  });
}

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((err, req, res, _next) => {
  const status =
    Number.isInteger(err?.statusCode) && err.statusCode >= 400 && err.statusCode < 600
      ? err.statusCode === 401 || err.statusCode === 403
        ? 503
        : err.statusCode
      : 500;
  logError('api', `${req.method} ${req.originalUrl} -> HTTP ${status}`, err);
  res.status(status).json({
    error: err?.liveRestricted
      ? 'Telemetry temporarily paused'
      : status >= 500
        ? 'Internal server error'
        : err.message,
    ...(config.isProd && status >= 500 ? {} : { details: explainDbError(err) }),
  });
});

export default app;
