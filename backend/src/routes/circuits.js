// ==============================
//  Circuits & Seasons REST Routes
// ==============================
import { Router } from 'express';
import { pool } from '../db/pool.js';

const router = Router();

const SORT_COLUMNS = {
  city: 'c.location ASC',
  circuit: 'c.name ASC',
  length: 'c.length_m DESC NULLS LAST, c.location ASC',
  altitude: 'c.altitude_m DESC NULLS LAST, c.location ASC',
  firstgp: 'c.first_gp_year ASC NULLS LAST, c.location ASC',
};

function mapCircuitRow(row, includeGeometry = false) {
  const item = {
    id: row.id,
    slug: row.slug,
    location: row.location,
    name: row.name,
    cc: row.country_code,
    country: row.country_name,
    lon: row.lon,
    lat: row.lat,
    bbox: row.bbox,
    stats: {
      length: row.length_m,
      altitude: row.altitude_m,
      opened: row.opened_year,
      firstgp: row.first_gp_year,
    },
  };
  if (includeGeometry) {
    item.geometry = row.geometry;
  }
  return item;
}

// Lightweight liveness ping (does not query PostgreSQL)
router.get('/ping', (_req, res) => {
  res.json({ status: 'ok' });
});

// Health check
router.get('/health', async (_req, res, next) => {
  try {
    const result = await pool.query('SELECT COUNT(*)::int AS circuit_count FROM circuits');
    res.json({
      status: 'ok',
      db: 'connected',
      circuitCount: result.rows[0].circuit_count,
    });
  } catch (err) {
    next(err);
  }
});

// Location array compatible with f1-locations.json
router.get('/circuits/locations', async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, lon, lat, location, name
       FROM circuits
       ORDER BY location ASC`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// Full GeoJSON FeatureCollection compatible with f1-circuits.geojson
router.get('/circuits/geojson', async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, location, name, opened_year, first_gp_year, length_m, altitude_m, bbox, geometry
       FROM circuits
       ORDER BY id ASC`
    );

    let minLon = Infinity;
    let minLat = Infinity;
    let maxLon = -Infinity;
    let maxLat = -Infinity;

    const features = rows.map((row) => {
      const featureBbox = row.bbox
        ? [row.bbox[0][0], row.bbox[0][1], row.bbox[1][0], row.bbox[1][1]]
        : undefined;
      if (featureBbox) {
        if (featureBbox[0] < minLon) minLon = featureBbox[0];
        if (featureBbox[1] < minLat) minLat = featureBbox[1];
        if (featureBbox[2] > maxLon) maxLon = featureBbox[2];
        if (featureBbox[3] > maxLat) maxLat = featureBbox[3];
      }
      return {
        type: 'Feature',
        properties: {
          id: row.id,
          Location: row.location,
          Name: row.name,
          opened: row.opened_year,
          firstgp: row.first_gp_year,
          length: row.length_m,
          altitude: row.altitude_m,
        },
        bbox: featureBbox,
        geometry: row.geometry,
      };
    });

    res.json({
      type: 'FeatureCollection',
      name: 'f1-circuits',
      bbox: Number.isFinite(minLon) ? [minLon, minLat, maxLon, maxLat] : undefined,
      features,
    });
  } catch (err) {
    next(err);
  }
});

// List circuits with optional search, season filter, sort & geometry
router.get('/circuits', async (req, res, next) => {
  try {
    const { q = '', sort = 'city', season, includeGeometry } = req.query;
    const orderBy = SORT_COLUMNS[sort] || SORT_COLUMNS.city;
    const withGeom = includeGeometry === 'true' || includeGeometry === '1';

    const params = [];
    const conditions = [];
    let joinClause = '';

    if (season && season !== 'all') {
      const year = Number(season);
      if (!Number.isInteger(year)) {
        return res.status(400).json({ error: 'Invalid season parameter' });
      }
      params.push(year);
      joinClause = 'INNER JOIN championship_circuits cc ON cc.circuit_id = c.id';
      conditions.push(`cc.season_year = $${params.length}`);
    }

    const trimmedQuery = String(q).trim();
    if (trimmedQuery) {
      params.push(`%${trimmedQuery}%`);
      const idx = params.length;
      conditions.push(
        `(c.location ILIKE $${idx} OR c.name ILIKE $${idx} OR c.country_name ILIKE $${idx} OR c.country_code ILIKE $${idx})`
      );
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const geomCol = withGeom ? ', c.geometry' : '';

    const { rows } = await pool.query(
      `SELECT c.id, c.slug, c.location, c.name, c.country_code, c.country_name,
              c.lon, c.lat, c.length_m, c.altitude_m, c.opened_year, c.first_gp_year,
              c.bbox${geomCol}
       FROM circuits c
       ${joinClause}
       ${whereClause}
       ORDER BY ${orderBy}`,
      params
    );

    res.json(rows.map((r) => mapCircuitRow(r, withGeom)));
  } catch (err) {
    next(err);
  }
});

// Single circuit by ID or slug
router.get('/circuits/:idOrSlug', async (req, res, next) => {
  try {
    const key = req.params.idOrSlug.trim().toLowerCase();
    const { rows } = await pool.query(
      `SELECT id, slug, location, name, country_code, country_name,
              lon, lat, length_m, altitude_m, opened_year, first_gp_year,
              bbox, geometry
       FROM circuits
       WHERE LOWER(id) = $1 OR LOWER(slug) = $1
       LIMIT 1`,
      [key]
    );

    if (!rows.length) {
      return res.status(404).json({ error: 'Circuit not found' });
    }

    const circuit = mapCircuitRow(rows[0], true);
    const seasonsRes = await pool.query(
      `SELECT season_year AS year, round_number AS round
       FROM championship_circuits
       WHERE circuit_id = $1
       ORDER BY season_year DESC`,
      [circuit.id]
    );
    circuit.seasons = seasonsRes.rows;

    res.json(circuit);
  } catch (err) {
    next(err);
  }
});

// List available championship seasons
router.get('/seasons', async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT year, circuit_count AS "circuitCount"
       FROM championship_seasons
       ORDER BY year DESC`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// Circuits for a specific championship season
router.get('/seasons/:year', async (req, res, next) => {
  try {
    const year = Number(req.params.year);
    if (!Number.isInteger(year)) {
      return res.status(400).json({ error: 'Invalid season year' });
    }

    const seasonRes = await pool.query(
      'SELECT year, circuit_count FROM championship_seasons WHERE year = $1',
      [year]
    );
    if (!seasonRes.rowCount) {
      return res.status(404).json({ error: `Season ${year} not found` });
    }

    const { rows } = await pool.query(
      `SELECT cc.round_number AS round, c.id, c.slug, c.location, c.name,
              c.country_code, c.country_name, c.lon, c.lat, c.length_m,
              c.altitude_m, c.opened_year, c.first_gp_year, c.bbox
       FROM championship_circuits cc
       INNER JOIN circuits c ON c.id = cc.circuit_id
       WHERE cc.season_year = $1
       ORDER BY cc.round_number ASC`,
      [year]
    );

    res.json({
      year,
      circuitCount: seasonRes.rows[0].circuit_count,
      circuitIds: rows.map((r) => r.id),
      circuits: rows.map((r) => ({
        round: r.round,
        ...mapCircuitRow(r, false),
      })),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
