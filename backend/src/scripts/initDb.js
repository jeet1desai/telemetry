// ==============================
//  CLI Script: Initialize PostgreSQL Schema on a New Database
//  Usage: npm run db:init
// ==============================
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config/env.js';
import { explainDbError, pool } from '../db/pool.js';
import { ensureTelemetrySchema } from '../services/openf1.js';
import { ensurePaddockSchema } from '../services/paddock.js';
import { ensureTechnicalSchema } from '../services/technicalUpdates.js';
import { logError, logInfo } from '../utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = path.resolve(__dirname, '../db/schema.sql');

async function main() {
  const schemaSql = await fs.readFile(SCHEMA_PATH, 'utf8');
  await pool.query(schemaSql);
  await Promise.all([ensureTelemetrySchema(), ensurePaddockSchema(), ensureTechnicalSchema()]);

  const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM circuits');
  logInfo(
    'db:init',
    `Schema initialized on ${config.db.database}@${config.db.host}:${config.db.port} (${rows[0].count} circuits present)`
  );
}

main()
  .catch((err) => {
    logError('db:init', `Schema initialization failed: ${explainDbError(err)}`, err);
    process.exitCode = 1;
  })
  .finally(() => {
    pool.end().catch(() => {});
  });
