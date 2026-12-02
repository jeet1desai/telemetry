// ==============================
//  OpenF1 Telemetry & Lap Comparison REST Routes
// ==============================
import { Router } from 'express';
import { pool } from '../db/pool.js';
import {
  buildSpeedTrackGeoJSON,
  getAlignedDriverLap,
  getCircuitTelemetrySessions,
  getCircuitTrackProfile,
  getRaceFullTimeline,
  getSessionDriversAndBestLaps,
  getSessionDriversSummary,
  getSessionGridBatch,
  warmSessionTelemetry,
} from '../services/openf1.js';

const router = Router();

async function findCircuit(idOrSlug) {
  const key = String(idOrSlug || '')
    .trim()
    .toLowerCase();
  if (!key) return null;
  const { rows } = await pool.query(
    `SELECT id, slug, location, name, country_code, country_name, lon, lat, bbox, geometry
     FROM circuits
     WHERE LOWER(id) = $1 OR LOWER(slug) = $1
     LIMIT 1`,
    [key]
  );
  return rows[0] || null;
}

async function resolveSessionCircuit(sessionKey, circuitIdQuery) {
  let circuitId = circuitIdQuery ? String(circuitIdQuery).trim() : null;
  if (!circuitId) {
    const sRes = await pool.query(
      'SELECT circuit_id FROM telemetry_sessions WHERE session_key = $1',
      [sessionKey]
    );
    circuitId = sRes.rows[0]?.circuit_id || null;
  }
  return circuitId ? findCircuit(circuitId) : null;
}

// Available OpenF1 2023-2026 sessions for a circuit
router.get('/circuits/:idOrSlug/telemetry/sessions', async (req, res, next) => {
  try {
    const circuit = await findCircuit(req.params.idOrSlug);
    if (!circuit) {
      return res.status(404).json({ error: 'Circuit not found' });
    }
    const refresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const data = await getCircuitTelemetrySessions(circuit.id, { refresh });
    res.json({
      circuitId: circuit.id,
      supported: data.supported,
      sessions: data.sessions,
      source: data.source,
      warning: data.warning || null,
    });
  } catch (err) {
    next(err);
  }
});

// Fastest valid lap per driver for a session
router.get('/telemetry/sessions/:sessionKey/drivers', async (req, res, next) => {
  try {
    const sessionKey = Number(req.params.sessionKey);
    if (!Number.isInteger(sessionKey) || sessionKey <= 0) {
      return res.status(400).json({ error: 'Invalid sessionKey' });
    }
    const { drivers, warning, source } = await getSessionDriversSummary(sessionKey);
    res.json({ sessionKey, drivers, source, warning: warning || null });
  } catch (err) {
    next(err);
  }
});

// Compare two drivers' aligned satellite laps + car telemetry
router.get('/telemetry/sessions/:sessionKey/compare', async (req, res, next) => {
  try {
    const sessionKey = Number(req.params.sessionKey);
    if (!Number.isInteger(sessionKey) || sessionKey <= 0) {
      return res.status(400).json({ error: 'Invalid sessionKey' });
    }

    const circuit = await resolveSessionCircuit(sessionKey, req.query.circuitId);
    if (!circuit) {
      return res.status(404).json({ error: 'Circuit for telemetry session not found' });
    }

    const drivers = await getSessionDriversAndBestLaps(sessionKey);
    if (!drivers.length) {
      return res.status(404).json({ error: 'No timed laps found for this session' });
    }

    const reqA = Number(req.query.driverA);
    const reqB = Number(req.query.driverB);
    const driverA = drivers.find((d) => d.driverNumber === reqA) || drivers[0];
    const driverB =
      (Number.isInteger(reqB) ? drivers.find((d) => d.driverNumber === reqB) : null) ||
      drivers.find((d) => d.driverNumber !== driverA.driverNumber) ||
      null;

    // Fetch sequentially to stay gentle with OpenF1 rate limits on first uncached fetch
    const lapA = await getAlignedDriverLap(circuit, sessionKey, driverA);
    const lapB = driverB ? await getAlignedDriverLap(circuit, sessionKey, driverB) : null;

    // Quietly persist remaining session drivers in PostgreSQL so future visitors hit DB only
    void warmSessionTelemetry(circuit, sessionKey);

    const maxDuration = Math.max(lapA.lapDuration, lapB ? lapB.lapDuration : 0);
    const speedTrack = buildSpeedTrackGeoJSON(lapA.samples);

    res.json({
      sessionKey,
      circuitId: circuit.id,
      source: lapA.fromCache && (!lapB || lapB.fromCache) ? 'database' : 'openf1',
      maxDuration: Number(maxDuration.toFixed(3)),
      speedTrack,
      driverA: lapA,
      driverB: lapB,
    });
  } catch (err) {
    next(err);
  }
});

// Progressive batch endpoint returning ALL drivers' aligned laps for a session
router.get('/telemetry/sessions/:sessionKey/grid', async (req, res, next) => {
  try {
    const sessionKey = Number(req.params.sessionKey);
    if (!Number.isInteger(sessionKey) || sessionKey <= 0) {
      return res.status(400).json({ error: 'Invalid sessionKey' });
    }

    const circuit = await resolveSessionCircuit(sessionKey, req.query.circuitId);
    if (!circuit) {
      return res.status(404).json({ error: 'Circuit for telemetry session not found' });
    }

    const batchSize = Math.max(1, Math.min(Number(req.query.batch) || 2, 6));
    const payload = await getSessionGridBatch(circuit, sessionKey, batchSize);
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

// Full multi-lap Race timeline (Lap 1 through Checkered Flag, PostgreSQL persisted)
router.get('/telemetry/sessions/:sessionKey/race', async (req, res, next) => {
  try {
    const sessionKey = Number(req.params.sessionKey);
    if (!Number.isInteger(sessionKey) || sessionKey <= 0) {
      return res.status(400).json({ error: 'Invalid sessionKey' });
    }

    const circuit = await resolveSessionCircuit(sessionKey, req.query.circuitId);
    if (!circuit) {
      return res.status(404).json({ error: 'Circuit for telemetry session not found' });
    }

    const payload = await getRaceFullTimeline(circuit, sessionKey);
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

// Warm and persist all drivers of a session into PostgreSQL ahead of time
router.post('/telemetry/sessions/:sessionKey/warm', async (req, res, next) => {
  try {
    const sessionKey = Number(req.params.sessionKey);
    if (!Number.isInteger(sessionKey) || sessionKey <= 0) {
      return res.status(400).json({ error: 'Invalid sessionKey' });
    }

    const circuit = await resolveSessionCircuit(sessionKey, req.query.circuitId);
    if (!circuit) {
      return res.status(404).json({ error: 'Circuit for telemetry session not found' });
    }

    const result = await warmSessionTelemetry(circuit, sessionKey);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Aligned satellite track reference curve (p in [0..1], lat/lon/speed/gear) for live timing map
router.get('/telemetry/track-profile/:idOrSlug', async (req, res, next) => {
  try {
    const circuit = await findCircuit(req.params.idOrSlug);
    if (!circuit) {
      return res.status(404).json({ error: 'Circuit not found' });
    }
    res.json(await getCircuitTrackProfile(circuit));
  } catch (err) {
    next(err);
  }
});

export default router;
