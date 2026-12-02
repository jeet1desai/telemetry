// ==============================
//  Paddock Service — Jolpica-F1 Sync, PostgreSQL Cache & Circuit Linking
// ==============================
import { pool } from '../db/pool.js';
import { getNewsArticles } from './news.js';
import { isCircuitTelemetrySupported } from './openf1.js';
import { logWarn } from '../utils/logger.js';

const JOLPICA_BASE = (process.env.JOLPICA_BASE_URL || 'https://api.jolpi.ca/ergast/f1').replace(
  /\/$/,
  ''
);

const TEAM_COLORS = {
  mercedes: '#27F4D2',
  ferrari: '#E8002D',
  mclaren: '#FF8000',
  red_bull: '#3671C6',
  aston_martin: '#229971',
  alpine: '#0093CC',
  williams: '#64C4FF',
  rb: '#6692FF',
  racing_bulls: '#6692FF',
  alphatauri: '#5E8FAA',
  haas: '#B6BABD',
  sauber: '#52E252',
  kick_sauber: '#52E252',
  alfa: '#C92D4B',
  audi: '#F50537',
  cadillac: '#9AA0A6',
  renault: '#FFF500',
};

const COUNTRY_NAME_TO_CC = {
  Australia: 'AU',
  China: 'CN',
  Japan: 'JP',
  Bahrain: 'BH',
  'Saudi Arabia': 'SA',
  USA: 'US',
  'United States': 'US',
  Italy: 'IT',
  Monaco: 'MC',
  Spain: 'ES',
  Canada: 'CA',
  Austria: 'AT',
  UK: 'GB',
  'United Kingdom': 'GB',
  Belgium: 'BE',
  Hungary: 'HU',
  Netherlands: 'NL',
  Azerbaijan: 'AZ',
  Singapore: 'SG',
  Mexico: 'MX',
  Brazil: 'BR',
  Qatar: 'QA',
  UAE: 'AE',
  'United Arab Emirates': 'AE',
  Malaysia: 'MY',
  France: 'FR',
  Portugal: 'PT',
  Germany: 'DE',
  Turkey: 'TR',
  Russia: 'RU',
};

// Map Jolpica circuitId values -> PostgreSQL circuits.id
const JOLPICA_TO_CIRCUIT_ID = {
  albert_park: 'au-1953',
  adelaide: 'au-1985',
  shanghai: 'cn-2004',
  suzuka: 'jp-1962',
  fuji: 'jp-1966',
  miami: 'us-2022',
  villeneuve: 'ca-1978',
  monaco: 'mc-1929',
  catalunya: 'es-1991',
  madring: 'es-2026',
  valencia: 'es-2008',
  jerez: 'es-1985',
  red_bull_ring: 'at-1969',
  silverstone: 'gb-1948',
  brands_hatch: 'gb-1950',
  donington: 'gb-1931',
  spa: 'be-1925',
  zolder: 'be-1963',
  hungaroring: 'hu-1986',
  zandvoort: 'nl-1948',
  monza: 'it-1922',
  imola: 'it-1953',
  mugello: 'it-1914',
  baku: 'az-2016',
  sepang: 'my-1999',
  bahrain: 'bh-2002',
  jeddah: 'sa-2021',
  marina_bay: 'sg-2008',
  americas: 'us-2012',
  rodriguez: 'mx-1962',
  interlagos: 'br-1940',
  jacarepagua: 'br-1977',
  vegas: 'us-2023',
  las_vegas: 'us-1981',
  losail: 'qa-2004',
  yas_marina: 'ae-2009',
  ricard: 'fr-1969',
  magny_cours: 'fr-1960',
  portimao: 'pt-2008',
  estoril: 'pt-1972',
  istanbul: 'tr-2005',
  sochi: 'ru-2014',
  yeongam: 'kr-2010',
  buddh: 'in-2011',
  hockenheimring: 'de-1932',
  nurburgring: 'de-1927',
  indianapolis: 'us-1909',
  kyalami: 'za-1961',
  galvez: 'ar-1952',
};

export function teamColor(constructorId) {
  return (constructorId && TEAM_COLORS[constructorId]) || '#8A92A5';
}

export async function ensurePaddockSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS paddock_cache (
      cache_key  TEXT PRIMARY KEY,
      payload    JSONB NOT NULL,
      fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS news_sources (
      id       SERIAL PRIMARY KEY,
      slug     TEXT NOT NULL UNIQUE,
      name     TEXT NOT NULL,
      feed_url TEXT NOT NULL UNIQUE,
      enabled  BOOLEAN NOT NULL DEFAULT TRUE
    );
    CREATE TABLE IF NOT EXISTS news_articles (
      id           BIGSERIAL PRIMARY KEY,
      source_id    INT REFERENCES news_sources(id) ON DELETE CASCADE,
      slug         TEXT,
      category     VARCHAR(64) DEFAULT 'Analysis',
      title        TEXT NOT NULL,
      url          TEXT NOT NULL UNIQUE,
      summary      TEXT,
      content      TEXT,
      read_minutes INT DEFAULT 1,
      image_url    TEXT,
      published_at TIMESTAMPTZ NOT NULL,
      fetched_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE news_articles ADD COLUMN IF NOT EXISTS slug TEXT;
    ALTER TABLE news_articles ADD COLUMN IF NOT EXISTS category VARCHAR(64) DEFAULT 'Analysis';
    ALTER TABLE news_articles ADD COLUMN IF NOT EXISTS content TEXT;
    ALTER TABLE news_articles ADD COLUMN IF NOT EXISTS read_minutes INT DEFAULT 1;
    CREATE INDEX IF NOT EXISTS idx_news_published
      ON news_articles (published_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_news_slug
      ON news_articles (slug);
    CREATE TABLE IF NOT EXISTS fia_documents (
      id           BIGSERIAL PRIMARY KEY,
      season       INT NOT NULL,
      event        TEXT NOT NULL,
      doc_number   INT,
      category     TEXT NOT NULL DEFAULT 'Notices/Procedures',
      title        TEXT NOT NULL,
      url          TEXT NOT NULL UNIQUE,
      published_at TIMESTAMPTZ,
      fetched_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE fia_documents ADD COLUMN IF NOT EXISTS doc_number INT;
    ALTER TABLE fia_documents ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'Notices/Procedures';
    CREATE INDEX IF NOT EXISTS idx_fia_docs_season_event
      ON fia_documents (season DESC, event, published_at DESC, doc_number DESC);
    CREATE TABLE IF NOT EXISTS session_recordings (
      id         BIGSERIAL PRIMARY KEY,
      season     INT NOT NULL,
      round      INT NOT NULL,
      session    TEXT NOT NULL,
      started_at TIMESTAMPTZ NOT NULL,
      ended_at   TIMESTAMPTZ,
      blob_key   TEXT NOT NULL,
      UNIQUE (season, round, session)
    );
  `);
}

function normalizeSeason(season = 'current') {
  const s = String(season || 'current')
    .trim()
    .toLowerCase();
  if (s === 'current' || /^\d{4}$/.test(s)) return s;
  return 'current';
}

/** Delete active-season cached entries in paddock_cache so post-race sync writes fresh data. */
export async function invalidatePaddockSeasonCache(season = new Date().getFullYear()) {
  const s = String(season || 'current').trim();
  await pool.query(
    `DELETE FROM paddock_cache
     WHERE (
       cache_key LIKE 'schedule:%'
       OR cache_key LIKE 'standings:%'
       OR cache_key LIKE 'race:%'
       OR cache_key LIKE 'qualifying:%'
       OR cache_key LIKE 'gp-results:matrix:%'
     )
     AND (
       cache_key LIKE '%:current%'
       OR cache_key LIKE '%:' || $1
       OR cache_key LIKE '%:' || $1 || ':%'
     )`,
    [s]
  );
}

const inflightJolpica = new Map();

async function fetchJolpicaJson(endpoint) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    let res;
    try {
      res = await fetch(`${JOLPICA_BASE}${endpoint}`, {
        headers: { 'User-Agent': 'Apex/1.0' },
        signal: AbortSignal.timeout(12000),
      });
    } catch (err) {
      logWarn('paddock', `Jolpica fetch error (${endpoint}, attempt ${attempt + 1}/4)`, err);
      if (attempt < 3) {
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
        continue;
      }
      throw err;
    }
    if (res.status === 429 && attempt < 3) {
      const retryAfterSec = Number(res.headers.get('retry-after'));
      const waitMs =
        Number.isFinite(retryAfterSec) && retryAfterSec > 0
          ? Math.min(retryAfterSec * 1000, 4000)
          : 1200 * (attempt + 1);
      logWarn('paddock', `Jolpica HTTP 429 on ${endpoint}, retrying in ${waitMs}ms`);
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }
    if (!res.ok) {
      throw new Error(`Jolpica ${endpoint} responded ${res.status}`);
    }
    return res.json();
  }
  throw new Error(`Jolpica ${endpoint} rate limited (429)`);
}

async function fetchJolpicaCached(cacheKey, endpoint, ttlSeconds, extractFn) {
  const cached = await pool.query(
    'SELECT payload, fetched_at FROM paddock_cache WHERE cache_key = $1',
    [cacheKey]
  );
  const row = cached.rows[0];
  if (row && Date.now() - new Date(row.fetched_at).getTime() < ttlSeconds * 1000) {
    return row.payload;
  }

  if (inflightJolpica.has(cacheKey)) {
    return inflightJolpica.get(cacheKey);
  }

  const job = (async () => {
    try {
      const json = await fetchJolpicaJson(endpoint);
      const extracted = extractFn(json.MRData);
      await pool.query(
        `INSERT INTO paddock_cache (cache_key, payload, fetched_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (cache_key) DO UPDATE SET
           payload = EXCLUDED.payload,
           fetched_at = NOW()`,
        [cacheKey, JSON.stringify(extracted)]
      );
      return extracted;
    } catch (err) {
      if (row) {
        return row.payload;
      }
      throw err;
    } finally {
      inflightJolpica.delete(cacheKey);
    }
  })();

  inflightJolpica.set(cacheKey, job);
  return job;
}

async function fetchJolpicaPaginatedRaces(endpointBase, listKey) {
  const byRound = new Map();
  let offset = 0;
  const limit = 100;
  for (let page = 0; page < 8; page += 1) {
    const sep = endpointBase.includes('?') ? '&' : '?';
    const json = await fetchJolpicaJson(`${endpointBase}${sep}limit=${limit}&offset=${offset}`);
    const mr = json?.MRData;
    const races = mr?.RaceTable?.Races || [];
    for (const r of races) {
      const key = String(r.round);
      const items = r[listKey] || [];
      if (byRound.has(key)) {
        byRound.get(key)[listKey].push(...items);
      } else {
        byRound.set(key, { ...r, [listKey]: [...items] });
      }
    }
    const total = Number(mr?.total || 0);
    offset += limit;
    if (!races.length || offset >= total) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  return [...byRound.values()];
}

async function loadCircuitLookupMap() {
  const { rows } = await pool.query(
    `SELECT id, slug, location, name, country_code AS cc, country_name AS country,
            length_m AS length, altitude_m AS altitude, geometry
     FROM circuits`
  );
  const byId = new Map();
  for (const r of rows) {
    byId.set(r.id, {
      ...r,
      telemetrySupported: isCircuitTelemetrySupported(r.id),
    });
  }
  return byId;
}

function toIso(date, time) {
  if (!date) return null;
  return time ? `${date}T${time}` : `${date}T00:00:00Z`;
}

export function buildWeekendSessions(race) {
  const list = [];
  const add = (name, slot) => {
    if (slot && slot.date) {
      list.push({ name, iso: toIso(slot.date, slot.time) });
    }
  };
  add('Practice 1', race.FirstPractice);
  add('Practice 2', race.SecondPractice);
  add('Practice 3', race.ThirdPractice);
  add('Sprint Qualifying', race.SprintQualifying || race.SprintShootout);
  add('Sprint', race.Sprint);
  add('Qualifying', race.Qualifying);
  add('Race', { date: race.date, time: race.time });
  return list.sort((a, b) => a.iso.localeCompare(b.iso));
}

function attachCircuit(race, byId) {
  const jId = race?.Circuit?.circuitId;
  const dbId = jId ? JOLPICA_TO_CIRCUIT_ID[jId] : null;
  const match = dbId ? byId.get(dbId) || null : null;
  return match;
}

export async function getPaddockSchedule(season = 'current') {
  const s = normalizeSeason(season);
  const ttl = s === 'current' ? 1800 : 86400;
  const [rawRaces, byId] = await Promise.all([
    fetchJolpicaCached(
      `schedule:${s}`,
      `/${s}.json?limit=100`,
      ttl,
      (mr) => mr?.RaceTable?.Races || []
    ),
    loadCircuitLookupMap(),
  ]);

  const now = Date.now();
  const races = rawRaces.map((r) => {
    const sessions = buildWeekendSessions(r);
    const raceIso = sessions.length ? sessions[sessions.length - 1].iso : toIso(r.date, r.time);
    const done = raceIso ? new Date(raceIso).getTime() < now : false;
    return {
      season: r.season,
      round: Number(r.round),
      raceName: r.raceName,
      date: r.date,
      time: r.time || null,
      raceIso,
      done,
      jolpicaCircuit: r.Circuit,
      circuit: attachCircuit(r, byId),
      sessions,
    };
  });

  let next = null;
  for (const race of races) {
    const nextSess = race.sessions.find((sess) => new Date(sess.iso).getTime() > now);
    if (nextSess) {
      next = { race, session: nextSess };
      break;
    }
  }

  return {
    season: races[0]?.season || (s === 'current' ? String(new Date().getFullYear()) : s),
    races,
    next,
  };
}

export async function getPaddockStandings(type, season = 'current') {
  const kind = String(type || '').toLowerCase();
  const s = normalizeSeason(season);
  const ttl = s === 'current' ? 300 : 86400;

  if (kind === 'drivers') {
    const list = await fetchJolpicaCached(
      `standings:drivers:${s}`,
      `/${s}/driverstandings.json?limit=100`,
      ttl,
      (mr) => mr?.StandingsTable?.StandingsLists?.[0]?.DriverStandings || []
    );
    const leaderPts = Number(list[0]?.points || 1) || 1;
    return {
      type: 'drivers',
      season: s,
      items: list.map((d) => {
        const constructor = d.Constructors?.[0] || null;
        const pts = Number(d.points || 0);
        return {
          position: Number(d.position),
          points: pts,
          wins: Number(d.wins || 0),
          gapToLeader: Number((leaderPts - pts).toFixed(1)),
          leaderPct: Number(((pts / leaderPts) * 100).toFixed(1)),
          driver: d.Driver,
          constructor,
          teamColor: teamColor(constructor?.constructorId),
        };
      }),
    };
  }

  if (kind === 'constructors') {
    const list = await fetchJolpicaCached(
      `standings:constructors:${s}`,
      `/${s}/constructorstandings.json?limit=100`,
      ttl,
      (mr) => mr?.StandingsTable?.StandingsLists?.[0]?.ConstructorStandings || []
    );
    const leaderPts = Number(list[0]?.points || 1) || 1;
    return {
      type: 'constructors',
      season: s,
      items: list.map((c) => {
        const pts = Number(c.points || 0);
        return {
          position: Number(c.position),
          points: pts,
          wins: Number(c.wins || 0),
          gapToLeader: Number((leaderPts - pts).toFixed(1)),
          leaderPct: Number(((pts / leaderPts) * 100).toFixed(1)),
          constructor: c.Constructor,
          teamColor: teamColor(c.Constructor?.constructorId),
        };
      }),
    };
  }

  const err = new Error('type must be drivers or constructors');
  err.statusCode = 400;
  throw err;
}

export async function getPaddockRaceDetail(round = 'last', season = 'current') {
  const s = normalizeSeason(season);
  const rParam = String(round || 'last')
    .trim()
    .toLowerCase();
  const safeRound = rParam === 'last' || /^\d+$/.test(rParam) ? rParam : 'last';
  const ttl = s === 'current' ? 300 : 86400;

  const [raceRes, qualiRes, byId] = await Promise.all([
    fetchJolpicaCached(
      `race:results:${s}:${safeRound}`,
      `/${s}/${safeRound}/results.json?limit=100`,
      ttl,
      (mr) => mr?.RaceTable?.Races?.[0] || null
    ),
    fetchJolpicaCached(
      `race:qualifying:${s}:${safeRound}`,
      `/${s}/${safeRound}/qualifying.json?limit=100`,
      ttl,
      (mr) => mr?.RaceTable?.Races?.[0] || null
    ).catch(() => null),
    loadCircuitLookupMap(),
  ]);

  if (!raceRes) {
    return null;
  }

  const results = (raceRes.Results || []).map((row) => {
    const pos = Number(row.position);
    const grid = Number(row.grid);
    const delta = Number.isFinite(pos) && Number.isFinite(grid) && grid > 0 ? grid - pos : null;
    return {
      position: pos,
      number: row.number,
      points: Number(row.points || 0),
      grid,
      gridDelta: delta,
      laps: Number(row.laps || 0),
      status: row.status,
      timeText: row.Time?.time || row.status,
      fastestLap: row.FastestLap || null,
      driver: row.Driver,
      constructor: row.Constructor,
      teamColor: teamColor(row.Constructor?.constructorId),
    };
  });

  const qualifying = (qualiRes?.QualifyingResults || []).map((q) => ({
    position: Number(q.position),
    number: q.number,
    q1: q.Q1 || null,
    q2: q.Q2 || null,
    q3: q.Q3 || null,
    driver: q.Driver,
    constructor: q.Constructor,
    teamColor: teamColor(q.Constructor?.constructorId),
  }));

  return {
    season: raceRes.season,
    round: Number(raceRes.round),
    raceName: raceRes.raceName,
    date: raceRes.date,
    time: raceRes.time || null,
    jolpicaCircuit: raceRes.Circuit,
    circuit: attachCircuit(raceRes, byId),
    results,
    qualifying,
  };
}

function compactDriverCell(entry) {
  if (!entry?.Driver) return null;
  const constructor = entry.Constructor || null;
  const cid = constructor?.constructorId || '';
  return {
    code: entry.Driver.code || null,
    givenName: entry.Driver.givenName || '',
    familyName: entry.Driver.familyName || '',
    driverId: entry.Driver.driverId || '',
    constructorId: cid,
    constructorName: constructor?.name || '',
    teamColor: teamColor(cid),
  };
}

function resolveCountryCode(race) {
  if (race.circuit?.cc) return String(race.circuit.cc).toUpperCase();
  const country = race.jolpicaCircuit?.Location?.country || '';
  return COUNTRY_NAME_TO_CC[country] || null;
}

export async function getPaddockSeasonMatrix(season = 'current') {
  const s = normalizeSeason(season);
  const cacheKey = `gp-results:matrix:${s}`;
  const ttlSeconds = s === 'current' ? 300 : 86400 * 7;

  const cached = await pool.query(
    'SELECT payload, fetched_at FROM paddock_cache WHERE cache_key = $1',
    [cacheKey]
  );
  const row = cached.rows[0];
  if (row && Date.now() - new Date(row.fetched_at).getTime() < ttlSeconds * 1000) {
    return row.payload;
  }

  if (inflightJolpica.has(cacheKey)) {
    return inflightJolpica.get(cacheKey);
  }

  const job = (async () => {
    try {
      const sched = await getPaddockSchedule(s);
      const yr = sched.season || (s === 'current' ? String(new Date().getFullYear()) : s);
      const pause = () => new Promise((r) => setTimeout(r, 180));

      const p1Races = await fetchJolpicaPaginatedRaces(`/${yr}/results/1.json`, 'Results').catch(
        () => []
      );
      await pause();
      const p2Races = await fetchJolpicaPaginatedRaces(`/${yr}/results/2.json`, 'Results').catch(
        () => []
      );
      await pause();
      const p3Races = await fetchJolpicaPaginatedRaces(`/${yr}/results/3.json`, 'Results').catch(
        () => []
      );
      await pause();
      const poleRaces = await fetchJolpicaPaginatedRaces(
        `/${yr}/qualifying/1.json`,
        'QualifyingResults'
      ).catch(() => []);

      const hasSprintSeason = sched.races.some((r) => r.sessions?.some((x) => x.name === 'Sprint'));
      let sprintRaces = [];
      if (hasSprintSeason) {
        await pause();
        sprintRaces = await fetchJolpicaPaginatedRaces(`/${yr}/sprint.json`, 'SprintResults').catch(
          () => []
        );
      }

      const toRoundMap = (list, picker) => {
        const m = new Map();
        for (const r of list) {
          const picked = picker(r);
          if (picked) m.set(Number(r.round), compactDriverCell(picked));
        }
        return m;
      };

      const mapP1 = toRoundMap(p1Races, (r) =>
        (r.Results || []).find((x) => Number(x.position) === 1)
      );
      const mapP2 = toRoundMap(p2Races, (r) =>
        (r.Results || []).find((x) => Number(x.position) === 2)
      );
      const mapP3 = toRoundMap(p3Races, (r) =>
        (r.Results || []).find((x) => Number(x.position) === 3)
      );
      // Jolpica /qualifying/1.json includes Q1 fastest drivers; filter strictly on qualifying position === 1
      const mapPole = toRoundMap(poleRaces, (r) =>
        (r.QualifyingResults || []).find((x) => Number(x.position) === 1)
      );
      const mapSprintPole = toRoundMap(sprintRaces, (r) =>
        (r.SprintResults || []).find((x) => Number(x.grid) === 1)
      );
      const mapSprintWin = toRoundMap(sprintRaces, (r) =>
        (r.SprintResults || []).find((x) => Number(x.position) === 1)
      );

      const winnerSet = new Set();
      let poleToWinCount = 0;
      let finishedCount = 0;

      const rows = sched.races.map((r) => {
        const p1 = mapP1.get(r.round) || null;
        const p2 = mapP2.get(r.round) || null;
        const p3 = mapP3.get(r.round) || null;
        const polePosition = mapPole.get(r.round) || null;
        const hasSprint = Boolean(r.sessions?.some((x) => x.name === 'Sprint'));
        const sprintPole = hasSprint ? mapSprintPole.get(r.round) || null : null;
        const sprintWinner = hasSprint ? mapSprintWin.get(r.round) || null : null;

        if (p1) {
          finishedCount += 1;
          if (p1.driverId) winnerSet.add(p1.driverId);
          if (polePosition && polePosition.driverId === p1.driverId) {
            poleToWinCount += 1;
          }
        }

        return {
          round: r.round,
          raceName: r.raceName,
          date: r.date,
          done: Boolean(p1 || r.done),
          hasSprint,
          countryCode: resolveCountryCode(r),
          countryName: r.circuit?.country || r.jolpicaCircuit?.Location?.country || '',
          circuitSlug: r.circuit?.slug || null,
          circuitName: r.circuit?.name || r.jolpicaCircuit?.circuitName || '',
          sprintPole,
          sprintWinner,
          polePosition,
          p1,
          p2,
          p3,
        };
      });

      const payload = {
        season: yr,
        requestedSeason: s,
        rows,
        summary: {
          totalRounds: rows.length,
          completedRounds: finishedCount,
          sprintRounds: rows.filter((r) => r.hasSprint).length,
          distinctWinners: winnerSet.size,
          poleToWinPct: finishedCount ? Math.round((poleToWinCount / finishedCount) * 100) : 0,
        },
      };

      await pool.query(
        `INSERT INTO paddock_cache (cache_key, payload, fetched_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (cache_key) DO UPDATE SET
           payload = EXCLUDED.payload,
           fetched_at = NOW()`,
        [cacheKey, JSON.stringify(payload)]
      );

      return payload;
    } catch (err) {
      if (row) return row.payload;
      throw err;
    } finally {
      inflightJolpica.delete(cacheKey);
    }
  })();

  inflightJolpica.set(cacheKey, job);
  return job;
}

export async function getTelemetryHubSummary() {
  const [circuitsRes, sessionsRes, lapsRes] = await Promise.all([
    pool.query(
      `SELECT id, slug, location, name, country_code AS cc, country_name AS country,
              length_m AS length, altitude_m AS altitude, first_gp_year AS firstgp, geometry
       FROM circuits
       ORDER BY location ASC`
    ),
    pool.query(
      `SELECT ts.circuit_id AS "circuitId",
              COUNT(*)::int AS "sessionCount",
              MAX(ts.year)::int AS "latestYear",
              (SELECT session_key FROM telemetry_sessions x
               WHERE x.circuit_id = ts.circuit_id
                 AND x.session_name = 'Race'
                 AND (
                   EXISTS (SELECT 1 FROM telemetry_race_timelines rt WHERE rt.session_key = x.session_key)
                   OR EXISTS (SELECT 1 FROM telemetry_session_summaries s WHERE s.session_key = x.session_key)
                 )
               ORDER BY x.year DESC, x.date_start DESC LIMIT 1) AS "readySessionKey"
       FROM telemetry_sessions ts
       WHERE ts.session_name = 'Race'
       GROUP BY ts.circuit_id`
    ),
    pool.query(
      `SELECT ts.circuit_id AS "circuitId",
              COUNT(*) FILTER (WHERE jsonb_array_length(tl.samples) >= 2)::int AS "cachedLaps"
       FROM telemetry_laps tl
       INNER JOIN telemetry_sessions ts ON ts.session_key = tl.session_key
       WHERE ts.session_name = 'Race'
       GROUP BY ts.circuit_id`
    ),
  ]);

  const sessMap = new Map(sessionsRes.rows.map((r) => [r.circuitId, r]));
  const lapsMap = new Map(lapsRes.rows.map((r) => [r.circuitId, r.cachedLaps]));

  const tracks = [];
  for (const c of circuitsRes.rows) {
    if (!isCircuitTelemetrySupported(c.id)) continue;
    const s = sessMap.get(c.id);
    tracks.push({
      ...c,
      sessionCount: s?.sessionCount || 0,
      latestYear: s?.latestYear || null,
      readySessionKey: s?.readySessionKey || null,
      cachedLaps: lapsMap.get(c.id) || 0,
    });
  }

  return { tracks };
}

export async function getDashboardOverview() {
  const [scheduleRes, driversRes, constructorsRes, latestRace, newsRes, telemetryHub] =
    await Promise.all([
      getPaddockSchedule('current').catch(() => null),
      getPaddockStandings('drivers', 'current').catch(() => null),
      getPaddockStandings('constructors', 'current').catch(() => null),
      getPaddockRaceDetail('last', 'current').catch(() => null),
      getNewsArticles({ limit: 6 }).catch(() => ({ articles: [] })),
      getTelemetryHubSummary().catch(() => ({ tracks: [] })),
    ]);

  const sortedTelemetry = [
    ...telemetryHub.tracks.filter((t) => t.cachedLaps > 0),
    ...telemetryHub.tracks.filter((t) => t.cachedLaps === 0),
  ];

  return {
    season: scheduleRes?.season || String(new Date().getFullYear()),
    next: scheduleRes?.next || null,
    totalRounds: scheduleRes?.races?.length || 0,
    completedRounds: scheduleRes?.races?.filter((r) => r.done).length || 0,
    driverStandings: (driversRes?.items || []).slice(0, 6),
    constructorStandings: (constructorsRes?.items || []).slice(0, 6),
    latestRace: latestRace
      ? {
          season: latestRace.season,
          round: latestRace.round,
          raceName: latestRace.raceName,
          date: latestRace.date,
          circuit: latestRace.circuit,
          podium: latestRace.results.slice(0, 3),
        }
      : null,
    news: newsRes?.articles || [],
    telemetryTracksCount: telemetryHub.tracks.length,
    cachedTelemetryCount: telemetryHub.tracks.filter((t) => t.cachedLaps > 0).length,
    featuredTelemetry: sortedTelemetry.slice(0, 4),
  };
}
