// ==============================
//  Cron Secret Authorization Middleware
// ==============================
import crypto from 'node:crypto';
import { config } from '../config/env.js';

function safeBearerMatch(authHeader, secret) {
  if (typeof authHeader !== 'string') return false;
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function requireCronSecret(req, res, next) {
  const secret = config.cronSecret;
  if (config.isProd && !secret) {
    return res.status(503).json({ error: 'CRON_SECRET is not configured' });
  }
  if (secret && !safeBearerMatch(req.headers.authorization, secret)) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  return next();
}
