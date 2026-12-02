// ==============================
//  Environment Configuration
// ==============================
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function parseBoolean(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  return fallback;
}

function parsePositiveInt(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

function isLocalHostname(hostname) {
  return ['localhost', '127.0.0.1', '::1', 'postgres', 'db'].includes(
    String(hostname || '').toLowerCase()
  );
}

function parseDatabaseUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('Invalid DATABASE_URL format');
  }
  return {
    host: url.hostname || 'localhost',
    port: Number(url.port || 5432),
    user: decodeURIComponent(url.username || 'postgres'),
    password: decodeURIComponent(url.password || ''),
    database: url.pathname.replace(/^\//, '') || 'f1_circuits',
    sslMode: url.searchParams.get('sslmode')?.toLowerCase() || null,
  };
}

function resolveDbSsl(host, urlSslMode, isProd) {
  const rejectUnauthorized = parseBoolean(process.env.PGSSL_REJECT_UNAUTHORIZED, false);
  const pgSsl = process.env.PGSSL?.trim().toLowerCase();

  if (pgSsl) {
    if (['0', 'false', 'disable', 'off', 'no'].includes(pgSsl)) return false;
    if (['verify-ca', 'verify-full'].includes(pgSsl)) return { rejectUnauthorized: true };
    return { rejectUnauthorized };
  }

  if (urlSslMode) {
    if (urlSslMode === 'disable') return false;
    if (['verify-ca', 'verify-full'].includes(urlSslMode)) return { rejectUnauthorized: true };
    return { rejectUnauthorized };
  }

  if (isProd && !isLocalHostname(host)) {
    return { rejectUnauthorized };
  }

  return false;
}

function parseCorsOrigin(rawOrigin) {
  const value = (rawOrigin || 'http://localhost:3000').trim();
  if (value === '*') return '*';
  const origins = value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return origins.length ? origins : ['http://localhost:3000'];
}

function parseTrustProxy(rawTrustProxy, isProd) {
  if (rawTrustProxy === undefined || rawTrustProxy === null || rawTrustProxy === '') {
    return isProd ? 1 : false;
  }
  const normalized = String(rawTrustProxy).trim().toLowerCase();
  if (['0', 'false', 'off', 'no'].includes(normalized)) return false;
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return 1;
  const hops = Number(normalized);
  return Number.isInteger(hops) && hops >= 0 ? hops : rawTrustProxy;
}

const nodeEnv = (process.env.NODE_ENV || 'development').trim().toLowerCase();
const isProd = nodeEnv === 'production';
const pgFromUrl = process.env.DATABASE_URL ? parseDatabaseUrl(process.env.DATABASE_URL) : null;

const dbHost = pgFromUrl?.host || process.env.PGHOST || 'localhost';

export const config = {
  nodeEnv,
  isProd,
  port: parsePositiveInt(process.env.PORT, 4000),
  corsOrigin: parseCorsOrigin(process.env.CORS_ORIGIN),
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY, isProd),
  serveFrontend: parseBoolean(process.env.SERVE_FRONTEND, isProd),
  cronSecret: process.env.CRON_SECRET?.trim() || '',
  db: {
    host: dbHost,
    port: pgFromUrl?.port || parsePositiveInt(process.env.PGPORT, 5432),
    user: pgFromUrl?.user || process.env.PGUSER || 'postgres',
    password: pgFromUrl ? pgFromUrl.password : (process.env.PGPASSWORD ?? ''),
    database: pgFromUrl?.database || process.env.PGDATABASE || 'f1_circuits',
    ssl: resolveDbSsl(dbHost, pgFromUrl?.sslMode || null, isProd),
    max: parsePositiveInt(process.env.PG_POOL_MAX, isProd ? 15 : 10),
  },
};
