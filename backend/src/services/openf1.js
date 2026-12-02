// ==============================
//  OpenF1 Service — Session/Lap Fetching, PostgreSQL Caching & 2D Geo Alignment
// ==============================
import { pool } from '../db/pool.js';
import { logWarn } from '../utils/logger.js';

const OPENF1_BASE = 'https://api.openf1.org/v1';

// Maps PostgreSQL circuit IDs to OpenF1 circuit_short_name aliases
const CIRCUIT_OPENF1_NAMES = {
  'us-2012': ['Austin'],
  'az-2016': ['Baku'],
  'es-1991': ['Catalunya'],
  'hu-1986': ['Hungaroring'],
  'it-1953': ['Imola'],
  'br-1940': ['Interlagos'],
  'sa-2021': ['Jeddah'],
  'us-2023': ['Las Vegas'],
  'qa-2004': ['Lusail'],
  'es-2026': ['Madring'],
  'au-1953': ['Melbourne'],
  'mx-1962': ['Mexico City'],
  'us-2022': ['Miami'],
  'mc-1929': ['Monte Carlo'],
  'ca-1978': ['Montreal'],
  'it-1922': ['Monza'],
  'bh-2002': ['Sakhir'],
  'cn-2004': ['Shanghai'],
  'gb-1948': ['Silverstone'],
  'sg-2008': ['Singapore'],
  'be-1925': ['Spa-Francorchamps'],
  'at-1969': ['Spielberg'],
  'jp-1962': ['Suzuka'],
  'ae-2009': ['Yas Marina Circuit'],
  'nl-1948': ['Zandvoort'],
};

const OPENF1_YEARS = [2026, 2025, 2024, 2023];
const ALLOWED_SESSION_NAMES = new Set(['Race']);
const inflightRequests = new Map();
const inflightSessionSyncs = new Map();
const inflightLapFetches = new Map();
const inflightRaceTimelines = new Map();
const backgroundWarmups = new Map();

export function isCircuitTelemetrySupported(circuitId) {
  return Boolean(circuitId && CIRCUIT_OPENF1_NAMES[circuitId]?.length);
}

export async function ensureTelemetrySchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS telemetry_sessions (
      session_key        INTEGER PRIMARY KEY,
      circuit_id         VARCHAR(32) NOT NULL REFERENCES circuits(id) ON DELETE CASCADE,
      year               INTEGER NOT NULL,
      session_name       VARCHAR(80) NOT NULL,
      session_type       VARCHAR(40),
      circuit_short_name VARCHAR(80),
      date_start         TIMESTAMPTZ,
      date_end           TIMESTAMPTZ,
      cached_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_telemetry_sessions_circuit
      ON telemetry_sessions (circuit_id, year DESC, date_start DESC);
    CREATE TABLE IF NOT EXISTS telemetry_session_summaries (
      session_key INTEGER PRIMARY KEY,
      drivers     JSONB NOT NULL,
      cached_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS telemetry_laps (
      session_key   INTEGER NOT NULL,
      driver_number INTEGER NOT NULL,
      lap_number    INTEGER NOT NULL,
      lap_duration  DOUBLE PRECISION NOT NULL,
      sector_times  JSONB,
      samples       JSONB NOT NULL,
      cached_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (session_key, driver_number, lap_number)
    );
    CREATE TABLE IF NOT EXISTS circuit_telemetry_transforms (
      circuit_id VARCHAR(32) PRIMARY KEY REFERENCES circuits(id) ON DELETE CASCADE,
      transform  JSONB NOT NULL,
      avg_err_m  DOUBLE PRECISION,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS telemetry_race_timelines (
      session_key  INTEGER PRIMARY KEY,
      circuit_id   VARCHAR(32) NOT NULL REFERENCES circuits(id) ON DELETE CASCADE,
      total_laps   INTEGER NOT NULL,
      max_duration DOUBLE PRECISION NOT NULL,
      payload      JSONB NOT NULL,
      cached_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// Global request queue respecting OpenF1 ~3 req/s free-tier limit
let lastOpenF1CallAt = 0;
let openF1Queue = Promise.resolve();

function scheduleOpenF1Request(fn) {
  const next = openF1Queue.then(async () => {
    const elapsed = Date.now() - lastOpenF1CallAt;
    if (elapsed < 380) {
      await sleep(380 - elapsed);
    }
    lastOpenF1CallAt = Date.now();
    return fn();
  });
  openF1Queue = next.catch(() => {});
  return next;
}

export async function fetchOpenF1(pathAndQuery) {
  if (inflightRequests.has(pathAndQuery)) {
    return inflightRequests.get(pathAndQuery);
  }

  const run = (async () => {
    let attempt = 0;
    while (attempt < 5) {
      attempt += 1;
      let res;
      try {
        res = await scheduleOpenF1Request(() =>
          fetch(`${OPENF1_BASE}${pathAndQuery}`, {
            headers: { 'User-Agent': 'ApexTelemetry/1.0' },
            signal: AbortSignal.timeout(25000),
          })
        );
      } catch (err) {
        logWarn('openf1', `Request failed (${pathAndQuery}, attempt ${attempt}/5)`, err);
        if (attempt < 5) {
          await sleep(1000 * attempt);
          continue;
        }
        throw err;
      }
      if (res.status === 401 || res.status === 403) {
        const err = new Error(
          'OpenF1 free API is temporarily locked during a live F1 session. Cached laps still play; full grid resumes after the session.'
        );
        err.statusCode = res.status;
        err.liveRestricted = true;
        throw err;
      }
      if (res.status === 429 || res.status >= 500) {
        const retryMs = Math.max(Number(res.headers.get('retry-after') || 1) * 1000, 900 * attempt);
        await sleep(Math.min(retryMs, 5000));
        continue;
      }
      if (!res.ok) {
        const err = new Error(`OpenF1 ${pathAndQuery} responded ${res.status}`);
        err.statusCode = res.status;
        throw err;
      }
      return res.json();
    }
    throw new Error(`OpenF1 rate-limited on ${pathAndQuery}`);
  })();

  inflightRequests.set(pathAndQuery, run);
  try {
    return await run;
  } finally {
    inflightRequests.delete(pathAndQuery);
  }
}

async function queryCachedSessions(circuitId) {
  const { rows } = await pool.query(
    `SELECT ts.session_key AS "sessionKey", ts.circuit_id AS "circuitId", ts.year,
            ts.session_name AS "sessionName", ts.session_type AS "sessionType",
            ts.circuit_short_name AS "circuitShortName", ts.date_start AS "dateStart", ts.date_end AS "dateEnd",
            EXISTS (SELECT 1 FROM telemetry_session_summaries s WHERE s.session_key = ts.session_key) AS "cached",
            (SELECT COUNT(*)::int FROM telemetry_laps l WHERE l.session_key = ts.session_key AND jsonb_array_length(l.samples) >= 2) AS "cachedLaps",
            EXISTS (SELECT 1 FROM telemetry_race_timelines rt WHERE rt.session_key = ts.session_key) AS "raceCached"
     FROM telemetry_sessions ts
     WHERE ts.circuit_id = $1 AND ts.session_name = 'Race'
     ORDER BY ts.year DESC, ts.date_start DESC`,
    [circuitId]
  );
  return rows;
}

async function syncCircuitSessions(circuitId) {
  if (inflightSessionSyncs.has(circuitId)) {
    return inflightSessionSyncs.get(circuitId);
  }
  const names = CIRCUIT_OPENF1_NAMES[circuitId];
  const job = (async () => {
    const collected = [];
    for (const shortName of names) {
      const raw = await fetchOpenF1(
        `/sessions?circuit_short_name=${encodeURIComponent(shortName)}`
      );
      for (const s of raw) {
        if (
          OPENF1_YEARS.includes(s.year) &&
          ALLOWED_SESSION_NAMES.has(s.session_name) &&
          !(shortName === 'Kuala Lumpur' || s.circuit_short_name === 'Kuala Lumpur')
        ) {
          collected.push(s);
        }
      }
    }

    const nowMs = Date.now();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const s of collected) {
        if (!s.date_start || new Date(s.date_start).getTime() > nowMs) continue;
        await client.query(
          `
          INSERT INTO telemetry_sessions (
            session_key, circuit_id, year, session_name, session_type,
            circuit_short_name, date_start, date_end, cached_at
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
          ON CONFLICT (session_key) DO UPDATE SET
            circuit_id = EXCLUDED.circuit_id,
            year = EXCLUDED.year,
            session_name = EXCLUDED.session_name,
            session_type = EXCLUDED.session_type,
            circuit_short_name = EXCLUDED.circuit_short_name,
            date_start = EXCLUDED.date_start,
            date_end = EXCLUDED.date_end,
            cached_at = NOW()
          `,
          [
            s.session_key,
            circuitId,
            s.year,
            s.session_name,
            s.session_type || null,
            s.circuit_short_name || null,
            s.date_start || null,
            s.date_end || null,
          ]
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    return queryCachedSessions(circuitId);
  })().finally(() => {
    inflightSessionSyncs.delete(circuitId);
  });

  inflightSessionSyncs.set(circuitId, job);
  return job;
}

/** Check if a PostgreSQL circuit has OpenF1 telemetry support & load cached/live sessions. */
export async function getCircuitTelemetrySessions(circuitId, { refresh = false } = {}) {
  const names = CIRCUIT_OPENF1_NAMES[circuitId];
  if (!names || !names.length) {
    return { supported: false, sessions: [], source: 'database' };
  }

  const cached = await queryCachedSessions(circuitId);
  const latestCache = await pool.query(
    'SELECT MAX(cached_at) AS newest FROM telemetry_sessions WHERE circuit_id = $1',
    [circuitId]
  );
  const newest = latestCache.rows[0]?.newest;
  const ageMs = newest ? Date.now() - new Date(newest).getTime() : Infinity;

  // Always serve populated PostgreSQL sessions instantaneously without blocking on OpenF1;
  // quietly refresh stale (>24h) lists in the background so future GP weekends appear.
  if (!refresh && cached.length > 0) {
    if (ageMs >= 24 * 3600 * 1000) {
      void syncCircuitSessions(circuitId).catch(() => {});
    }
    return { supported: true, sessions: cached, source: 'database' };
  }

  try {
    const fresh = await syncCircuitSessions(circuitId);
    return { supported: true, sessions: fresh, source: 'openf1' };
  } catch (err) {
    if (cached.length > 0) {
      return { supported: true, sessions: cached, warning: err.message, source: 'database' };
    }
    if (err.liveRestricted) {
      return { supported: true, sessions: [], warning: err.message, source: 'openf1' };
    }
    throw err;
  }
}

function formatResultGap(rawGap, posIndex, { dnf, dns, dsq } = {}) {
  if (dsq) return 'DSQ';
  if (dns) return 'DNS';
  if (dnf) return 'DNF';
  if (posIndex === 0) return null;

  let val = rawGap;
  if (Array.isArray(val)) {
    for (let i = val.length - 1; i >= 0; i -= 1) {
      if (val[i] != null && val[i] !== '') {
        val = val[i];
        break;
      }
    }
  }
  if (val == null || val === '' || val === 0 || val === '0') return null;
  if (typeof val === 'number' && Number.isFinite(val)) {
    return `+${val.toFixed(3)}`;
  }
  const s = String(val).trim();
  const num = Number(s);
  if (Number.isFinite(num) && num > 0) return `+${num.toFixed(3)}`;
  if (/lap/i.test(s)) return s.replace(/\s*LAPS?/i, 'L').replace(/^\+?/, '+');
  return s;
}

const inflightSessionResults = new Map();

function fetchOfficialSessionResult(sessionKey) {
  if (inflightSessionResults.has(sessionKey)) return inflightSessionResults.get(sessionKey);
  const job = fetchOpenF1(`/session_result?session_key=${sessionKey}`).finally(() => {
    inflightSessionResults.delete(sessionKey);
  });
  inflightSessionResults.set(sessionKey, job);
  return job;
}

async function applyOfficialSessionOrder(sessionKey, drivers) {
  if (!Array.isArray(drivers) || !drivers.length) return drivers;
  let resultsRaw = [];
  try {
    resultsRaw = await fetchOfficialSessionResult(sessionKey);
  } catch (err) {
    logWarn('openf1', `Official session_result unavailable for ${sessionKey}, falling back`, err);
    resultsRaw = [];
  }

  if (!Array.isArray(resultsRaw) || !resultsRaw.length) {
    return drivers
      .slice()
      .sort((a, b) => a.bestLapDuration - b.bestLapDuration)
      .map((d, i, arr) => ({
        ...d,
        position: i + 1,
        gapLabel: i === 0 ? null : `+${(d.bestLapDuration - arr[0].bestLapDuration).toFixed(3)}`,
      }));
  }

  const orderedResults = resultsRaw.slice().sort((a, b) => {
    const pa = Number(a?.position);
    const pb = Number(b?.position);
    const aHas = Number.isFinite(pa) && pa > 0;
    const bHas = Number.isFinite(pb) && pb > 0;
    if (aHas && bHas) return pa - pb;
    if (aHas) return -1;
    if (bHas) return 1;
    if (Boolean(a?.dsq) !== Boolean(b?.dsq)) return a?.dsq ? 1 : -1;
    if (Boolean(a?.dns) !== Boolean(b?.dns)) return a?.dns ? 1 : -1;
    return (Number(b?.number_of_laps) || 0) - (Number(a?.number_of_laps) || 0);
  });

  const metaByDriver = new Map();
  orderedResults.forEach((r, idx) => {
    const rank =
      Number.isFinite(Number(r.position)) && Number(r.position) > 0 ? Number(r.position) : idx + 1;
    metaByDriver.set(Number(r.driver_number), {
      rank,
      lapsCompleted: r.number_of_laps != null ? Number(r.number_of_laps) : null,
      dnf: Boolean(r.dnf),
      dns: Boolean(r.dns),
      dsq: Boolean(r.dsq),
      gapLabel: formatResultGap(r.gap_to_leader, idx, r),
    });
  });

  const sorted = drivers.slice().sort((a, b) => {
    const ma = metaByDriver.get(Number(a.driverNumber));
    const mb = metaByDriver.get(Number(b.driverNumber));
    const ra = ma ? ma.rank : 900;
    const rb = mb ? mb.rank : 900;
    if (ra !== rb) return ra - rb;
    return a.bestLapDuration - b.bestLapDuration;
  });

  return sorted.map((d, i, arr) => {
    const meta = metaByDriver.get(Number(d.driverNumber));
    if (!meta) {
      return {
        ...d,
        position: i + 1,
        gapLabel: i === 0 ? null : `+${(d.bestLapDuration - arr[0].bestLapDuration).toFixed(3)}`,
      };
    }
    const fallbackGap =
      i === 0 || meta.dnf || meta.dns || meta.dsq
        ? null
        : d.bestLapDuration > 0 && arr[0]?.bestLapDuration > 0
          ? `+${Math.max(0, d.bestLapDuration - arr[0].bestLapDuration).toFixed(3)}`
          : null;
    return {
      ...d,
      position: meta.rank,
      lapsCompleted: meta.lapsCompleted ?? d.lapsCompleted ?? null,
      dnf: meta.dnf,
      dns: meta.dns,
      dsq: meta.dsq,
      gapLabel: meta.gapLabel ?? fallbackGap,
    };
  });
}

/** Load drivers + official classification + fastest valid lap per driver (PostgreSQL cached). */
export async function getSessionDriversSummary(sessionKey) {
  const cached = await pool.query(
    'SELECT drivers FROM telemetry_session_summaries WHERE session_key = $1',
    [sessionKey]
  );
  if (
    cached.rows.length &&
    Array.isArray(cached.rows[0].drivers) &&
    cached.rows[0].drivers.length
  ) {
    const cachedDrivers = cached.rows[0].drivers;
    if (cachedDrivers[0]?.position != null) {
      return { drivers: cachedDrivers, warning: null, source: 'database' };
    }
    // Upgrade legacy cached summaries lacking official session_result classification order
    const reordered = await applyOfficialSessionOrder(sessionKey, cachedDrivers);
    if (reordered.length && reordered[0]?.position != null) {
      await pool.query(
        'UPDATE telemetry_session_summaries SET drivers = $2::jsonb, cached_at = NOW() WHERE session_key = $1',
        [sessionKey, JSON.stringify(reordered)]
      );
      return { drivers: reordered, warning: null, source: 'database' };
    }
    return { drivers: cachedDrivers, warning: null, source: 'database' };
  }

  let driversRaw;
  let lapsRaw;
  try {
    // Query sequentially so a 401/429 stops before firing a second upstream call
    driversRaw = await fetchOpenF1(`/drivers?session_key=${sessionKey}`);
    lapsRaw = await fetchOpenF1(`/laps?session_key=${sessionKey}`);
  } catch (err) {
    if (
      err.liveRestricted ||
      err.statusCode === 429 ||
      (err.statusCode && err.statusCode >= 500) ||
      err.name === 'TimeoutError'
    ) {
      return { drivers: [], warning: err.message };
    }
    throw err;
  }

  const bestByDriver = new Map();
  for (const l of lapsRaw) {
    if (!l || !Number.isFinite(l.lap_duration) || !l.date_start || l.is_pit_out_lap) continue;
    const prev = bestByDriver.get(l.driver_number);
    if (!prev || l.lap_duration < prev.lap_duration) {
      bestByDriver.set(l.driver_number, l);
    }
  }

  const seenDrivers = new Map();
  for (const d of driversRaw) {
    if (!seenDrivers.has(d.driver_number)) seenDrivers.set(d.driver_number, d);
  }

  const unsorted = [];
  for (const [dnum, d] of seenDrivers.entries()) {
    const best = bestByDriver.get(dnum);
    if (!best) continue;
    const colour = d.team_colour ? `#${String(d.team_colour).replace(/^#/, '')}` : '#ccff00';
    unsorted.push({
      driverNumber: dnum,
      acronym: d.name_acronym || `#${dnum}`,
      fullName: d.full_name || d.broadcast_name || `Driver #${dnum}`,
      teamName: d.team_name || 'Formula 1',
      teamColor: colour,
      bestLapNumber: best.lap_number,
      bestLapDuration: best.lap_duration,
      bestLapStart: best.date_start,
      sectors: [
        best.duration_sector_1 ?? null,
        best.duration_sector_2 ?? null,
        best.duration_sector_3 ?? null,
      ],
      speedTrap: best.st_speed ?? null,
    });
  }

  const summary = await applyOfficialSessionOrder(sessionKey, unsorted);

  if (summary.length) {
    await pool.query(
      `
      INSERT INTO telemetry_session_summaries (session_key, drivers, cached_at)
      VALUES ($1, $2::jsonb, NOW())
      ON CONFLICT (session_key) DO UPDATE SET
        drivers = EXCLUDED.drivers,
        cached_at = NOW()
      `,
      [sessionKey, JSON.stringify(summary)]
    );
  }

  return { drivers: summary, warning: null, source: 'openf1' };
}

/** Array convenience wrapper for routes requiring session drivers list. */
export async function getSessionDriversAndBestLaps(sessionKey) {
  const { drivers, warning } = await getSessionDriversSummary(sessionKey);
  if (!drivers.length && warning) {
    const err = new Error(warning);
    err.liveRestricted = true;
    err.statusCode = 503;
    throw err;
  }
  return drivers;
}

// --- 2D GeoJSON Procrustes + Kabsch ICP Alignment Math ---

function resamplePolyline(pts, count = 200) {
  if (!pts.length || pts.length < 2) return pts;
  const dists = [0];
  for (let i = 1; i < pts.length; i += 1) {
    dists.push(dists[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const total = dists[dists.length - 1];
  if (total <= 1e-6) return pts;

  const out = [];
  let j = 0;
  for (let k = 0; k < count; k += 1) {
    const target = (k / count) * total;
    while (j < dists.length - 2 && dists[j + 1] < target) j += 1;
    const seg = Math.max(dists[j + 1] - dists[j], 1e-9);
    const t = (target - dists[j]) / seg;
    out.push([
      pts[j][0] + t * (pts[j + 1][0] - pts[j][0]),
      pts[j][1] + t * (pts[j + 1][1] - pts[j][1]),
    ]);
  }
  return out;
}

function nearestGeoPoint(px, py, geoPts) {
  let best = geoPts[0];
  let bestD2 = Infinity;
  for (let i = 0; i < geoPts.length; i += 1) {
    const dx = px - geoPts[i][0];
    const dy = py - geoPts[i][1];
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = geoPts[i];
    }
  }
  return best;
}

function fitOpenF1ToGeoJSON(locPointsXY, geometry) {
  const coords =
    geometry.type === 'LineString'
      ? geometry.coordinates
      : geometry.type === 'MultiLineString' && geometry.coordinates.length
        ? geometry.coordinates.reduce((a, b) => (b.length > a.length ? b : a), [])
        : [];

  if (coords.length < 10 || locPointsXY.length < 10) {
    throw new Error('Insufficient geometry points for telemetry alignment');
  }

  const clat = coords.reduce((s, p) => s + p[1], 0) / coords.length;
  const clon = coords.reduce((s, p) => s + p[0], 0) / coords.length;
  const coslat = Math.cos((clat * Math.PI) / 180);
  const M_PER_DEG = 111320;

  const geoRawM = coords.map((p) => [
    (p[0] - clon) * coslat * M_PER_DEG,
    (p[1] - clat) * M_PER_DEG,
  ]);
  const geoM = resamplePolyline(geoRawM, 200);
  const locM = resamplePolyline(locPointsXY, 200);

  const gx0 = geoM.reduce((s, p) => s + p[0], 0) / geoM.length;
  const gy0 = geoM.reduce((s, p) => s + p[1], 0) / geoM.length;
  const geoC = geoM.map((p) => [p[0] - gx0, p[1] - gy0]);

  const lx0 = locM.reduce((s, p) => s + p[0], 0) / locM.length;
  const ly0 = locM.reduce((s, p) => s + p[1], 0) / locM.length;
  const locC = locM.map((p) => [p[0] - lx0, p[1] - ly0]);

  const geoRms = Math.sqrt(geoC.reduce((s, p) => s + p[0] * p[0] + p[1] * p[1], 0) / geoC.length);
  const locRms = Math.sqrt(locC.reduce((s, p) => s + p[0] * p[0] + p[1] * p[1], 0) / locC.length);
  // OpenF1 coordinates are in decimeters (1 unit = 0.1 m); lock to 0.1 unless circuit scale differs
  const rawScale = geoRms / Math.max(locRms, 1e-9);
  const scale = Math.abs(rawScale - 0.1) < 0.015 ? 0.1 : rawScale;

  // Coarse search across rotation angles and mirror flip
  const sample = locC.filter((_, idx) => idx % 2 === 0);
  let best = null;
  for (const flip of [1, -1]) {
    for (let deg = 0; deg < 360; deg += 1) {
      const rad = (deg * Math.PI) / 180;
      const ca = Math.cos(rad);
      const sa = Math.sin(rad);
      let err = 0;
      for (const [lx, ly] of sample) {
        const sx = lx * scale;
        const sy = ly * flip * scale;
        const rx = sx * ca - sy * sa;
        const ry = sx * sa + sy * ca;
        const nn = nearestGeoPoint(rx, ry, geoC);
        err += Math.min(Math.hypot(rx - nn[0], ry - nn[1]), 30);
      }
      if (!best || err < best.err) {
        best = { err, deg, flip };
      }
    }
  }

  // 14 rounds of trimmed rigid 2D Kabsch ICP (no scale drift on chicane variants)
  const initRad = (best.deg * Math.PI) / 180;
  const flip = best.flip;
  let ca = Math.cos(initRad);
  let sa = Math.sin(initRad);
  let tx = 0;
  let ty = 0;

  const srcPts = locC.map(([lx, ly]) => [lx * scale, ly * flip * scale]);

  for (let iter = 0; iter < 14; iter += 1) {
    const pairs = [];
    for (const [sx, sy] of srcPts) {
      const px = ca * sx - sa * sy + tx;
      const py = sa * sx + ca * sy + ty;
      const nn = nearestGeoPoint(px, py, geoC);
      const d = Math.hypot(px - nn[0], py - nn[1]);
      if (iter < 3 || d < (iter < 7 ? 25 : 15)) {
        pairs.push([sx, sy, nn[0], nn[1]]);
      }
    }
    if (pairs.length < 20) break;

    const mx = pairs.reduce((s, p) => s + p[0], 0) / pairs.length;
    const my = pairs.reduce((s, p) => s + p[1], 0) / pairs.length;
    const nx = pairs.reduce((s, p) => s + p[2], 0) / pairs.length;
    const ny = pairs.reduce((s, p) => s + p[3], 0) / pairs.length;

    let numCos = 0;
    let numSin = 0;
    for (const [sx, sy, gx, gy] of pairs) {
      const dsx = sx - mx;
      const dsy = sy - my;
      const dgx = gx - nx;
      const dgy = gy - ny;
      numCos += dsx * dgx + dsy * dgy;
      numSin += dsx * dgy - dsy * dgx;
    }
    const norm = Math.hypot(numCos, numSin) || 1;
    ca = numCos / norm;
    sa = numSin / norm;
    tx = nx - (ca * mx - sa * my);
    ty = ny - (sa * mx + ca * my);
  }

  const A = ca * scale;
  const B = sa * scale;
  let totalErr = 0;
  for (const [lx, ly] of locC) {
    const sx = lx;
    const sy = ly * flip;
    const px = A * sx - B * sy + tx;
    const py = B * sx + A * sy + ty;
    const nn = nearestGeoPoint(px, py, geoC);
    totalErr += Math.hypot(px - nn[0], py - nn[1]);
  }
  const avgErrM = totalErr / locC.length;

  return {
    transform: { clon, clat, coslat, gx0, gy0, lx0, ly0, flip, A, B, tx, ty },
    avgErrM,
  };
}

function projectXYToLonLat(x, y, tf) {
  const sx = x - tf.lx0;
  const sy = (y - tf.ly0) * tf.flip;
  const mx = tf.A * sx - tf.B * sy + tf.tx + tf.gx0;
  const my = tf.B * sx + tf.A * sy + tf.ty + tf.gy0;
  return [
    Number((tf.clon + mx / (tf.coslat * 111320)).toFixed(6)),
    Number((tf.clat + my / 111320).toFixed(6)),
  ];
}

function haversineMeters(a, b) {
  const R = 6371000;
  const la1 = (a[1] * Math.PI) / 180;
  const lo1 = (a[0] * Math.PI) / 180;
  const la2 = (b[1] * Math.PI) / 180;
  const lo2 = (b[0] * Math.PI) / 180;
  const d =
    Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.max(0, Math.min(1, d))));
}

function interpolateSeries(targetMs, series, keys) {
  if (!series.length) return {};
  if (targetMs <= series[0].tMs) {
    const out = {};
    for (const k of keys) out[k] = series[0][k];
    return out;
  }
  const last = series[series.length - 1];
  if (targetMs >= last.tMs) {
    const out = {};
    for (const k of keys) out[k] = last[k];
    return out;
  }
  let lo = 0;
  let hi = series.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (series[mid].tMs <= targetMs) lo = mid;
    else hi = mid;
  }
  const a = series[lo];
  const b = series[hi];
  const span = Math.max(b.tMs - a.tMs, 1);
  const f = (targetMs - a.tMs) / span;
  const out = {};
  for (const k of keys) {
    if (k === 'gear' || k === 'drs') {
      out[k] = f < 0.5 ? a[k] : b[k];
    } else {
      out[k] = a[k] + f * (b[k] - a[k]);
    }
  }
  return out;
}

/** Load or fetch+align a driver's lap telemetry (cached in PostgreSQL). */
export async function getAlignedDriverLap(circuit, sessionKey, driverSummary) {
  const dnum = driverSummary.driverNumber;
  const lapNum = driverSummary.bestLapNumber;
  const inflightKey = `${sessionKey}:${dnum}:${lapNum}`;

  const cached = await pool.query(
    `SELECT lap_duration AS "lapDuration", sector_times AS "sectorTimes", samples
     FROM telemetry_laps
     WHERE session_key = $1 AND driver_number = $2 AND lap_number = $3`,
    [sessionKey, dnum, lapNum]
  );
  if (cached.rows.length) {
    return {
      ...driverSummary,
      lapDuration: cached.rows[0].lapDuration,
      sectors: cached.rows[0].sectorTimes || driverSummary.sectors,
      samples: cached.rows[0].samples,
      fromCache: true,
    };
  }

  if (inflightLapFetches.has(inflightKey)) {
    return inflightLapFetches.get(inflightKey);
  }

  const job = (async () => {
    const startMs = new Date(driverSummary.bestLapStart).getTime();
    const durSec = driverSummary.bestLapDuration;
    const endMs = startMs + (durSec + 1.5) * 1000;
    const qStart = encodeURIComponent(new Date(startMs - 500).toISOString());
    const qEnd = encodeURIComponent(new Date(endMs).toISOString());

    const [carRaw, locRaw] = await Promise.all([
      fetchOpenF1(
        `/car_data?session_key=${sessionKey}&driver_number=${dnum}&date>=${qStart}&date<=${qEnd}`
      ),
      fetchOpenF1(
        `/location?session_key=${sessionKey}&driver_number=${dnum}&date>=${qStart}&date<=${qEnd}`
      ),
    ]);

    if (!locRaw.length || !carRaw.length) {
      const err = new Error(`No telemetry samples available for ${driverSummary.acronym}`);
      err.noSamples = true;
      throw err;
    }

    // Get or compute the 2D GeoJSON transform for this circuit once
    let tfRow = await pool.query(
      'SELECT transform FROM circuit_telemetry_transforms WHERE circuit_id = $1',
      [circuit.id]
    );
    let tf = tfRow.rows[0]?.transform;
    if (!tf) {
      const lapEndMs = startMs + durSec * 1000;
      const fitLocs = locRaw.filter((p) => {
        const t = new Date(p.date).getTime();
        return t >= startMs && t <= lapEndMs;
      });
      const fitted = fitOpenF1ToGeoJSON(
        (fitLocs.length >= 20 ? fitLocs : locRaw).map((p) => [p.x, p.y]),
        circuit.geometry
      );
      tf = fitted.transform;
      await pool.query(
        `
      INSERT INTO circuit_telemetry_transforms (circuit_id, transform, avg_err_m, updated_at)
      VALUES ($1, $2::jsonb, $3, NOW())
      ON CONFLICT (circuit_id) DO UPDATE SET
        transform = EXCLUDED.transform,
        avg_err_m = EXCLUDED.avg_err_m,
        updated_at = NOW()
      `,
        [circuit.id, JSON.stringify(tf), fitted.avgErrM]
      );
    }

    const locSeries = locRaw
      .map((p) => {
        const [lon, lat] = projectXYToLonLat(p.x, p.y, tf);
        return { tMs: new Date(p.date).getTime(), lon, lat };
      })
      .sort((a, b) => a.tMs - b.tMs);

    const carSeries = carRaw
      .map((c) => ({
        tMs: new Date(c.date).getTime(),
        speed: Number(c.speed || 0),
        rpm: Number(c.rpm || 0),
        gear: Number(c.n_gear || 0),
        throttle: Number(c.throttle || 0),
        brake: Number(c.brake || 0),
        drs: Number(c.drs || 0),
      }))
      .sort((a, b) => a.tMs - b.tMs);

    // Resample onto uniform 260-step elapsed-time grid over the exact lap duration
    const STEPS = 260;
    const samples = [];
    let cumDist = 0;
    for (let i = 0; i <= STEPS; i += 1) {
      const tSec = (i / STEPS) * durSec;
      const tMs = startMs + tSec * 1000;
      const pos = interpolateSeries(tMs, locSeries, ['lon', 'lat']);
      const car = interpolateSeries(tMs, carSeries, [
        'speed',
        'rpm',
        'gear',
        'throttle',
        'brake',
        'drs',
      ]);
      if (i > 0) {
        cumDist += haversineMeters([samples[i - 1].lon, samples[i - 1].lat], [pos.lon, pos.lat]);
      }
      samples.push({
        t: Number(tSec.toFixed(3)),
        lon: Number(pos.lon.toFixed(6)),
        lat: Number(pos.lat.toFixed(6)),
        speed: Math.round(car.speed),
        rpm: Math.round(car.rpm),
        gear: Math.round(car.gear),
        throttle: Math.round(car.throttle),
        brake: Math.round(car.brake),
        drs: Math.round(car.drs),
        dist: cumDist,
      });
    }

    const totalDist = Math.max(cumDist, 1);
    for (const s of samples) {
      s.p = Number((s.dist / totalDist).toFixed(4));
      delete s.dist;
    }

    await pool.query(
      `
    INSERT INTO telemetry_laps (session_key, driver_number, lap_number, lap_duration, sector_times, samples, cached_at)
    VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, NOW())
    ON CONFLICT (session_key, driver_number, lap_number) DO UPDATE SET
      lap_duration = EXCLUDED.lap_duration,
      sector_times = EXCLUDED.sector_times,
      samples = EXCLUDED.samples,
      cached_at = NOW()
    `,
      [
        sessionKey,
        dnum,
        lapNum,
        durSec,
        JSON.stringify(driverSummary.sectors),
        JSON.stringify(samples),
      ]
    );

    return {
      ...driverSummary,
      lapDuration: durSec,
      samples,
      fromCache: false,
    };
  })().finally(() => {
    inflightLapFetches.delete(inflightKey);
  });

  inflightLapFetches.set(inflightKey, job);
  return job;
}

/** Build speed-colored GeoJSON segments from Driver A's aligned satellite path. */
export function buildSpeedTrackGeoJSON(samples) {
  const features = [];
  for (let i = 0; i < samples.length - 1; i += 1) {
    const a = samples[i];
    const b = samples[i + 1];
    features.push({
      type: 'Feature',
      properties: {
        speed: Math.round((a.speed + b.speed) / 2),
        drs: a.drs >= 10 || b.drs >= 10 ? 1 : 0,
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [a.lon, a.lat],
          [b.lon, b.lat],
        ],
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

async function readCachedLapMap(sessionKey) {
  const { rows } = await pool.query(
    `SELECT driver_number, lap_number, lap_duration, sector_times, samples
     FROM telemetry_laps
     WHERE session_key = $1`,
    [sessionKey]
  );
  const map = new Map();
  for (const r of rows) {
    map.set(`${r.driver_number}:${r.lap_number}`, r);
  }
  return map;
}

async function fetchAndPersistDriverLap(circuit, sessionKey, driverSummary) {
  try {
    const res = await getAlignedDriverLap(circuit, sessionKey, driverSummary);
    return { fetched: !res.fromCache, warning: null };
  } catch (err) {
    if (err.noSamples) {
      await pool.query(
        `
        INSERT INTO telemetry_laps (session_key, driver_number, lap_number, lap_duration, sector_times, samples, cached_at)
        VALUES ($1, $2, $3, $4, $5::jsonb, '[]'::jsonb, NOW())
        ON CONFLICT (session_key, driver_number, lap_number) DO NOTHING
        `,
        [
          sessionKey,
          driverSummary.driverNumber,
          driverSummary.bestLapNumber,
          driverSummary.bestLapDuration,
          JSON.stringify(driverSummary.sectors || []),
        ]
      );
      return { fetched: false, warning: null };
    }
    return { fetched: false, warning: err.message };
  }
}

/**
 * Persist ALL remaining drivers for a session into PostgreSQL in the background so even if
 * the first visitor leaves early, future visitors load 100% from PostgreSQL without OpenF1 calls.
 */
export function warmSessionTelemetry(circuit, sessionKey) {
  if (backgroundWarmups.has(sessionKey)) {
    return backgroundWarmups.get(sessionKey);
  }
  const job = (async () => {
    const { drivers, warning: sumWarning } = await getSessionDriversSummary(sessionKey);
    if (!drivers.length) {
      return { sessionKey, totalDrivers: 0, cachedCount: 0, complete: false, warning: sumWarning };
    }
    const cachedMap = await readCachedLapMap(sessionKey);
    const missing = drivers.filter((d) => !cachedMap.has(`${d.driverNumber}:${d.bestLapNumber}`));
    let warning = null;
    for (const d of missing) {
      const step = await fetchAndPersistDriverLap(circuit, sessionKey, d);
      if (step.warning) {
        warning = step.warning;
        break;
      }
    }
    const finalMap = await readCachedLapMap(sessionKey);
    const cachedCount = drivers.filter((d) =>
      finalMap.has(`${d.driverNumber}:${d.bestLapNumber}`)
    ).length;
    return {
      sessionKey,
      totalDrivers: drivers.length,
      cachedCount,
      complete: cachedCount >= drivers.length,
      warning,
    };
  })()
    .catch((err) => ({
      sessionKey,
      totalDrivers: 0,
      cachedCount: 0,
      complete: false,
      warning: err.message,
    }))
    .finally(() => {
      backgroundWarmups.delete(sessionKey);
    });

  backgroundWarmups.set(sessionKey, job);
  return job;
}

/**
 * Load all currently PostgreSQL-cached driver laps for a session and fetch up to
 * `batchSize` uncached drivers from OpenF1 cleanly in sequence.
 */
export async function getSessionGridBatch(circuit, sessionKey, batchSize = 2) {
  const {
    drivers,
    warning: summaryWarning,
    source: summarySource,
  } = await getSessionDriversSummary(sessionKey);
  if (!drivers.length) {
    if (summaryWarning) {
      return {
        sessionKey,
        circuitId: circuit.id,
        totalDrivers: 0,
        checkedCount: 0,
        loadedCount: 0,
        complete: true,
        source: 'openf1',
        warning: summaryWarning,
        maxDuration: 0,
        speedTrack: { type: 'FeatureCollection', features: [] },
        drivers: [],
      };
    }
    throw new Error('No timed laps found for this session');
  }

  let cachedMap = await readCachedLapMap(sessionKey);
  const missing = drivers.filter((d) => !cachedMap.has(`${d.driverNumber}:${d.bestLapNumber}`));
  const toFetch = missing.slice(0, Math.max(1, Math.min(batchSize, 6)));

  let fetchWarning = null;
  let fetchedAny = summarySource === 'openf1';
  for (const d of toFetch) {
    const step = await fetchAndPersistDriverLap(circuit, sessionKey, d);
    if (step.fetched) fetchedAny = true;
    if (step.warning) {
      fetchWarning = step.warning;
      console.warn(`Paused grid fetch at ${d.acronym} (${sessionKey}):`, step.warning);
      break;
    }
  }

  cachedMap = await readCachedLapMap(sessionKey);
  const checkedCount = drivers.filter((d) =>
    cachedMap.has(`${d.driverNumber}:${d.bestLapNumber}`)
  ).length;
  const readyDrivers = [];

  for (const d of drivers) {
    const row = cachedMap.get(`${d.driverNumber}:${d.bestLapNumber}`);
    if (row && Array.isArray(row.samples) && row.samples.length >= 2) {
      readyDrivers.push({
        ...d,
        lapDuration: row.lap_duration,
        sectors: row.sector_times || d.sectors,
        samples: row.samples,
      });
    }
  }

  // If uncached drivers still remain and OpenF1 didn't rate-limit, finish saving the rest in the background
  if (checkedCount < drivers.length && !fetchWarning) {
    void warmSessionTelemetry(circuit, sessionKey);
  }

  const maxDuration = readyDrivers.reduce((m, d) => Math.max(m, d.lapDuration), 0);
  const speedTrack = readyDrivers.length
    ? buildSpeedTrackGeoJSON(readyDrivers[0].samples)
    : { type: 'FeatureCollection', features: [] };

  return {
    sessionKey,
    circuitId: circuit.id,
    totalDrivers: drivers.length,
    checkedCount,
    loadedCount: readyDrivers.length,
    complete: checkedCount >= drivers.length || Boolean(fetchWarning),
    source: fetchedAny ? 'openf1' : 'database',
    warning: fetchWarning,
    maxDuration: Number(maxDuration.toFixed(3)),
    speedTrack,
    drivers: readyDrivers,
  };
}

/**
 * Compile and permanently persist a full multi-lap Race timeline (Lap 1 through Checkered Flag)
 * combining OpenF1 /laps + /stints with aligned 3D satellite circuit geometry into PostgreSQL.
 */
export async function getRaceFullTimeline(circuit, sessionKey) {
  const cached = await pool.query(
    `SELECT payload FROM telemetry_race_timelines WHERE session_key = $1`,
    [sessionKey]
  );
  if (cached.rows[0]?.payload) {
    const payload = cached.rows[0].payload;
    if (payload.drivers?.[0]?.position != null) {
      return { ...payload, source: 'database' };
    }
    const ordered = await applyOfficialSessionOrder(sessionKey, payload.drivers || []);
    if (ordered.length && ordered[0]?.position != null) {
      const upgraded = { ...payload, drivers: ordered };
      await pool.query(
        `UPDATE telemetry_race_timelines SET payload = $2::jsonb, cached_at = NOW() WHERE session_key = $1`,
        [sessionKey, JSON.stringify(upgraded)]
      );
      return { ...upgraded, source: 'database' };
    }
    return { ...payload, source: 'database' };
  }

  if (inflightRaceTimelines.has(sessionKey)) {
    return inflightRaceTimelines.get(sessionKey);
  }

  const job = (async () => {
    const { drivers, warning: summaryWarning } = await getSessionDriversSummary(sessionKey);
    if (!drivers.length) {
      throw new Error(summaryWarning || 'No timed laps recorded for this race session');
    }

    // Ensure at least one aligned 260-point reference lap on this circuit for exact 3D satellite geometry
    const existingLaps = await readCachedLapMap(sessionKey);
    let refLap = null;
    for (const d of drivers) {
      const row = existingLaps.get(`${d.driverNumber}:${d.bestLapNumber}`);
      if (row && Array.isArray(row.samples) && row.samples.length >= 2) {
        refLap = { ...d, lapDuration: row.lap_duration, samples: row.samples };
        break;
      }
    }
    if (!refLap) {
      for (const cand of drivers.slice(0, 4)) {
        try {
          refLap = await getAlignedDriverLap(circuit, sessionKey, cand);
          break;
        } catch {
          /* try next driver if noSamples */
        }
      }
    }
    if (!refLap || !Array.isArray(refLap.samples) || refLap.samples.length < 2) {
      throw new Error('No GPS telemetry samples available to align this race onto the 3D circuit');
    }

    // Fetch full race lap-by-lap splits and tyre stints sequentially through rate-limited queue
    const lapsRaw = await fetchOpenF1(`/laps?session_key=${sessionKey}`);
    const stintsRaw = await fetchOpenF1(`/stints?session_key=${sessionKey}`).catch(() => []);

    const lapsByDriver = new Map();
    for (const l of lapsRaw || []) {
      if (!l || !Number.isFinite(l.lap_number)) continue;
      if (!lapsByDriver.has(l.driver_number)) lapsByDriver.set(l.driver_number, []);
      lapsByDriver.get(l.driver_number).push(l);
    }
    for (const list of lapsByDriver.values()) {
      list.sort((a, b) => a.lap_number - b.lap_number);
    }

    const stintsByDriver = new Map();
    for (const st of stintsRaw || []) {
      if (!st || !st.compound) continue;
      if (!stintsByDriver.has(st.driver_number)) stintsByDriver.set(st.driver_number, []);
      stintsByDriver.get(st.driver_number).push({
        compound: st.compound,
        startLap: Number(st.lap_start) || 1,
        endLap: Number(st.lap_end) || 999,
      });
    }
    for (const list of stintsByDriver.values()) {
      list.sort((a, b) => a.startLap - b.startLap);
    }

    // Find global Race Lights Out origin timestamp (infer lap 1 start from lap 2 if OpenF1 omits lap 1 date_start)
    let originMs = Infinity;
    for (const list of lapsByDriver.values()) {
      const l0 = list[0];
      if (!l0) continue;
      let startMs = l0.date_start ? new Date(l0.date_start).getTime() : null;
      if (!startMs && list[1]?.date_start && Number.isFinite(l0.lap_duration)) {
        startMs = new Date(list[1].date_start).getTime() - l0.lap_duration * 1000;
      }
      if (Number.isFinite(startMs) && startMs < originMs) {
        originMs = startMs;
      }
    }
    if (!Number.isFinite(originMs)) {
      originMs = new Date(drivers[0].bestLapStart).getTime();
    }

    let totalLaps = 1;
    let maxDuration = refLap.lapDuration;
    const raceDrivers = [];

    for (const d of drivers) {
      const rawList = lapsByDriver.get(d.driverNumber) || [];
      const compactLaps = [];
      let prevEndSec = 0;

      for (let i = 0; i < rawList.length; i += 1) {
        const l = rawList[i];
        const s1 = Number.isFinite(l.duration_sector_1) ? l.duration_sector_1 : null;
        const s2 = Number.isFinite(l.duration_sector_2) ? l.duration_sector_2 : null;
        const s3 = Number.isFinite(l.duration_sector_3) ? l.duration_sector_3 : null;
        const dt = Number.isFinite(l.lap_duration)
          ? l.lap_duration
          : s1 != null && s2 != null && s3 != null
            ? s1 + s2 + s3
            : d.bestLapDuration;
        if (!Number.isFinite(dt) || dt <= 0) continue;

        let startMs = l.date_start ? new Date(l.date_start).getTime() : null;
        if (!startMs && i === 0 && rawList[1]?.date_start) {
          startMs = new Date(rawList[1].date_start).getTime() - dt * 1000;
        }
        const t0Raw = Number.isFinite(startMs)
          ? Math.max(0, (startMs - originMs) / 1000)
          : prevEndSec;
        const t0 = i === 0 ? Math.min(t0Raw, 12) : Math.max(prevEndSec, t0Raw);
        const endSec = t0 + dt;
        prevEndSec = endSec;

        const lapEntry = {
          l: l.lap_number,
          t0: Number(t0.toFixed(3)),
          dt: Number(dt.toFixed(3)),
          s1: s1 != null ? Number(s1.toFixed(3)) : Number((dt * 0.33).toFixed(3)),
          s2: s2 != null ? Number(s2.toFixed(3)) : Number((dt * 0.34).toFixed(3)),
          s3: s3 != null ? Number(s3.toFixed(3)) : Number((dt * 0.33).toFixed(3)),
        };
        if (l.is_pit_out_lap) lapEntry.pit = 1;
        compactLaps.push(lapEntry);
        if (l.lap_number > totalLaps) totalLaps = l.lap_number;
      }

      if (!compactLaps.length) {
        compactLaps.push({
          l: 1,
          t0: 0,
          dt: Number(d.bestLapDuration.toFixed(3)),
          s1: Number((d.bestLapDuration * 0.33).toFixed(3)),
          s2: Number((d.bestLapDuration * 0.34).toFixed(3)),
          s3: Number((d.bestLapDuration * 0.33).toFixed(3)),
        });
      }

      const lastEnd =
        compactLaps[compactLaps.length - 1].t0 + compactLaps[compactLaps.length - 1].dt;
      if (lastEnd > maxDuration) maxDuration = lastEnd;

      raceDrivers.push({
        ...d,
        lapDuration: d.bestLapDuration,
        lapsCompleted: compactLaps.length,
        totalRaceTime: Number(lastEnd.toFixed(3)),
        stints: stintsByDriver.get(d.driverNumber) || [],
        raceLaps: compactLaps,
      });
    }

    // Order starting grid / race drivers cleanly by official position, laps completed desc, then race time
    raceDrivers.sort((a, b) => {
      if (a.position != null && b.position != null && a.position !== b.position) {
        return a.position - b.position;
      }
      if (b.lapsCompleted !== a.lapsCompleted) return b.lapsCompleted - a.lapsCompleted;
      return a.totalRaceTime - b.totalRaceTime;
    });

    const payload = {
      mode: 'race',
      sessionKey,
      circuitId: circuit.id,
      totalLaps,
      maxDuration: Number(maxDuration.toFixed(3)),
      refLapDuration: Number(refLap.lapDuration.toFixed(3)),
      speedTrack: buildSpeedTrackGeoJSON(refLap.samples),
      trackSamples: refLap.samples,
      drivers: raceDrivers,
    };

    await pool.query(
      `INSERT INTO telemetry_race_timelines (session_key, circuit_id, total_laps, max_duration, payload, cached_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, NOW())
       ON CONFLICT (session_key) DO UPDATE SET
         circuit_id = EXCLUDED.circuit_id,
         total_laps = EXCLUDED.total_laps,
         max_duration = EXCLUDED.max_duration,
         payload = EXCLUDED.payload,
         cached_at = NOW()`,
      [sessionKey, circuit.id, totalLaps, payload.maxDuration, JSON.stringify(payload)]
    );

    return { ...payload, source: 'openf1' };
  })().finally(() => {
    inflightRaceTimelines.delete(sessionKey);
  });

  inflightRaceTimelines.set(sessionKey, job);
  return job;
}

function resampleCircuitGeometry(geometry, count = 220) {
  const coords = Array.isArray(geometry?.coordinates)
    ? Array.isArray(geometry.coordinates[0]?.[0])
      ? geometry.coordinates[0]
      : geometry.coordinates
    : [];
  if (coords.length < 2) return [];

  const cum = [0];
  for (let i = 1; i < coords.length; i += 1) {
    const dx = coords[i][0] - coords[i - 1][0];
    const dy = coords[i][1] - coords[i - 1][1];
    cum.push(cum[i - 1] + Math.hypot(dx, dy));
  }
  const total = cum[cum.length - 1] || 1;
  const out = [];
  for (let i = 0; i <= count; i += 1) {
    const p = i / count;
    const target = p * total;
    let lo = 0;
    let hi = cum.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= target) lo = mid;
      else hi = mid;
    }
    const segLen = Math.max(cum[hi] - cum[lo], 1e-12);
    const f = Math.max(0, Math.min(1, (target - cum[lo]) / segLen));
    const lon = coords[lo][0] + (coords[hi][0] - coords[lo][0]) * f;
    const lat = coords[lo][1] + (coords[hi][1] - coords[lo][1]) * f;
    out.push({
      p: Number(p.toFixed(4)),
      t: Number((p * 90).toFixed(2)),
      lon: Number(lon.toFixed(6)),
      lat: Number(lat.toFixed(6)),
      speed: 205,
      gear: 5,
      throttle: 75,
      brake: 0,
      drs: 0,
    });
  }
  return out;
}

/**
 * Return cached OpenF1-aligned track curve for a circuit (exact Start/Finish p=0 & corner speeds),
 * falling back cleanly to evenly resampled circuit GeoJSON if no cached lap exists yet.
 */
export async function getCircuitTrackProfile(circuit) {
  const { rows } = await pool.query(
    `SELECT tl.lap_duration AS "lapDuration", tl.samples
     FROM telemetry_laps tl
     INNER JOIN telemetry_sessions ts ON ts.session_key = tl.session_key
     WHERE ts.circuit_id = $1 AND jsonb_array_length(tl.samples) >= 40
     ORDER BY ts.year DESC, tl.lap_duration ASC
     LIMIT 1`,
    [circuit.id]
  );
  if (rows.length) {
    return {
      circuitId: circuit.id,
      source: 'database',
      lapDuration: Number(rows[0].lapDuration) || 90,
      samples: rows[0].samples,
    };
  }
  return {
    circuitId: circuit.id,
    source: 'geometry',
    lapDuration: Math.max(60, Math.min(130, Math.round((circuit.length_m || 5200) / 56))),
    samples: resampleCircuitGeometry(circuit.geometry),
  };
}
