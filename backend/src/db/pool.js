// ==============================
//  PostgreSQL Connection Pool
// ==============================
import pg from 'pg';
import { config } from '../config/env.js';

const { Pool } = pg;

export function createPool(databaseOverride) {
  return new Pool({
    host: config.db.host,
    port: config.db.port,
    user: config.db.user,
    password: config.db.password,
    database: databaseOverride || config.db.database,
    ssl: config.db.ssl || undefined,
    max: config.db.max,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });
}

export const pool = createPool();

export function explainDbError(err) {
  if (!err) return 'Unknown database error';
  if (err.code === '28P01' || /password/i.test(err.message)) {
    return 'PostgreSQL authentication failed. Set PGPASSWORD (or DATABASE_URL) in backend/.env and retry.';
  }
  if (err.code === '3D000') {
    return `Database "${config.db.database}" does not exist. Create it and apply src/db/schema.sql.`;
  }
  if (err.code === 'ECONNREFUSED') {
    return `Cannot reach PostgreSQL at ${config.db.host}:${config.db.port}. Make sure the PostgreSQL service is running.`;
  }
  return err.message;
}
