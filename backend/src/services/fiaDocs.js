// ==============================
//  FIA Official Decision Documents Scraper, Auto-Sync & PostgreSQL Store
// ==============================
import { pool } from '../db/pool.js';
import { logInfo, logWarn } from '../utils/logger.js';

const FIA_ORIGIN = 'https://www.fia.com';
const FIA_CHAMPIONSHIP_PATH = '/documents/championships/fia-formula-one-world-championship-14';
const DOC_PAGE_SIZE = 500;
const DEFAULT_SYNC_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes during race weekends

const inflightSyncs = new Map();

function decodeHtml(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#0?39;/gi, "'")
    .replace(/&ndash;|&mdash;|&#8211;|&#8212;/gi, '–')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function classifyFiaDoc(title = '') {
  const t = String(title).toLowerCase();
  if (/(starting grid|championship points)/.test(t)) {
    return 'Grid/Points';
  }
  if (
    /(classification|lap times|pit stop|qualifying|free practice|speed trap|sprint shootout)/.test(
      t
    )
  ) {
    return 'Session Results';
  }
  if (
    /(scrutineering|curfew|power unit|pu elements|parc ferme|parc fermé|\btyre\b|dry tyre|technical|weight|fuel|floor|gearbox)/.test(
      t
    )
  ) {
    return 'Technical/Scrutineering';
  }
  if (
    /(infringement|decision|summons|offence|penalty|reprimand|stewards|protest|hearing|disqualified)/.test(
      t
    )
  ) {
    return 'Infringements/Decisions';
  }
  return 'Notices/Procedures';
}

function parseFiaDate(dateStr, zoneStr = 'CET') {
  const m = /(\d{2})\.(\d{2})\.(\d{2})\s+(\d{2}):(\d{2})/.exec(String(dateStr || ''));
  if (!m) return null;
  const [, dd, mm, yy, hh, min] = m;
  const year = 2000 + Number(yy);
  const offset = String(zoneStr).toUpperCase().includes('CEST') ? '+02:00' : '+01:00';
  const iso = `${year}-${mm}-${dd}T${hh}:${min}:00${offset}`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

async function fetchFiaHtml(pathOrUrl) {
  const target = pathOrUrl.startsWith('http') ? pathOrUrl : `${FIA_ORIGIN}${pathOrUrl}`;
  try {
    const res = await fetch(target, {
      headers: {
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) throw new Error(`FIA page HTTP ${res.status}`);
    return res.text();
  } catch (err) {
    logWarn('fia-docs', `HTML fetch failed (${target})`, err);
    throw err;
  }
}

function parseSeasonOptions(html) {
  const seen = new Map();
  const re = new RegExp(
    `<option[^>]*value=["'](${FIA_CHAMPIONSHIP_PATH}/season/season-(\\d{4})-\\d+)["'][^>]*>([^<]+)<`,
    'gi'
  );
  for (const m of html.matchAll(re)) {
    const year = Number(m[2]);
    if (!seen.has(year)) seen.set(year, { year, path: m[1], label: String(year) });
  }
  return [...seen.values()].sort((a, b) => b.year - a.year);
}

function parseEventOptions(html) {
  const events = [];
  const seen = new Set();
  const re = new RegExp(
    `<option[^>]*value=["'](${FIA_CHAMPIONSHIP_PATH}(?:/season/[^"']+)?/event/([^"']+))["'][^>]*>([^<]+)<`,
    'gi'
  );
  for (const m of html.matchAll(re)) {
    const name = decodeHtml(m[3]);
    if (!name || name === 'Event' || seen.has(name)) continue;
    seen.add(name);
    events.push({ name, path: m[1] });
  }
  return events;
}

function parseActiveEventTitle(html) {
  const active = /<div class="event-title[^"]*active[^"]*">([^<]+)<\/div>/i.exec(html)?.[1];
  if (active) return decodeHtml(active);
  const first = /<div class="event-title[^"]*">([^<]+)<\/div>/i.exec(html)?.[1];
  return first ? decodeHtml(first) : null;
}

function parseDocRows(html, fallbackEvent) {
  const rows = [];
  const blocks = html.matchAll(/<li class="document-row\b[^>]*>([\s\S]*?)<\/li>/gi);
  for (const match of blocks) {
    const block = match[1];
    const href = /href=["']([^"']+\.pdf[^"']*)["']/i.exec(block)?.[1];
    const rawTitle = /<div class="title">([\s\S]*?)<\/div>/i.exec(block)?.[1];
    if (!href || !rawTitle) continue;

    const title = decodeHtml(rawTitle.replace(/<[^>]+>/g, ' '));
    const docMatch = /\bDoc\s+(\d+)\b/i.exec(title);
    const docNumber = docMatch ? Number(docMatch[1]) : null;
    const rawDate = /class="date-display-single">([^<]+)<\/span>\s*([A-Z]+)?/i.exec(block);
    const publishedAt = rawDate ? parseFiaDate(rawDate[1], rawDate[2] || 'CET') : null;
    const absUrl = href.startsWith('http') ? href : `${FIA_ORIGIN}${href}`;

    rows.push({
      event: fallbackEvent || 'Formula 1 Event',
      docNumber,
      category: classifyFiaDoc(title),
      title,
      url: absUrl,
      publishedAt,
    });
  }
  return rows;
}

async function upsertFiaCache(key, payload) {
  await pool.query(
    `INSERT INTO paddock_cache (cache_key, payload, fetched_at)
     VALUES ($1, $2::jsonb, NOW())
     ON CONFLICT (cache_key) DO UPDATE SET payload = EXCLUDED.payload, fetched_at = NOW()`,
    [key, JSON.stringify(payload)]
  );
}

async function readFiaCache(key) {
  const r = await pool.query('SELECT payload, fetched_at FROM paddock_cache WHERE cache_key = $1', [
    key,
  ]);
  return r.rows[0] || null;
}

async function saveParsedDocs(season, docs) {
  if (!docs.length) return 0;
  let inserted = 0;
  for (const doc of docs) {
    const r = await pool.query(
      `INSERT INTO fia_documents (season, event, doc_number, category, title, url, published_at, fetched_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (url) DO UPDATE SET
         season = EXCLUDED.season,
         event = EXCLUDED.event,
         doc_number = EXCLUDED.doc_number,
         category = EXCLUDED.category,
         title = EXCLUDED.title,
         published_at = COALESCE(EXCLUDED.published_at, fia_documents.published_at),
         fetched_at = NOW()
       RETURNING (xmax = 0) AS is_new`,
      [season, doc.event, doc.docNumber, doc.category, doc.title, doc.url, doc.publishedAt]
    );
    if (r.rows[0]?.is_new) inserted += 1;
  }
  return inserted;
}

/**
 * Fetch FIA official F1 decision documents for a season / GP event and store in PostgreSQL.
 * Deduplicated per target key so concurrent requests share one scrape.
 */
export async function syncFiaDocuments({ season = null, event = null } = {}) {
  const syncKey = `${season || 'latest'}:${event || 'active'}`;
  if (inflightSyncs.has(syncKey)) {
    return inflightSyncs.get(syncKey);
  }

  const job = (async () => {
    const rawCached = (await readFiaCache('fia_seasons'))?.payload || [];
    let seasons = rawCached.filter(
      (s) =>
        s &&
        Number.isInteger(s.year) &&
        typeof s.path === 'string' &&
        s.path.startsWith(`${FIA_CHAMPIONSHIP_PATH}/season/`)
    );

    if (!seasons.length) {
      const rootHtml = await fetchFiaHtml(FIA_CHAMPIONSHIP_PATH);
      seasons = parseSeasonOptions(rootHtml);
      if (seasons.length) await upsertFiaCache('fia_seasons', seasons);
    }

    const targetYear = Number(season) || seasons[0]?.year || new Date().getFullYear();
    const seasonObj = seasons.find((s) => s.year === targetYear);
    const basePath = seasonObj ? seasonObj.path : FIA_CHAMPIONSHIP_PATH;

    // Fetch canonical season page once to extract ONLY that season's GP event URLs & latest weekend docs
    const seasonHtml = await fetchFiaHtml(basePath);

    const events = parseEventOptions(seasonHtml);
    if (events.length) await upsertFiaCache(`fia_events:${targetYear}`, events);

    const cleanEvent = event ? String(event).trim() : '';
    let docHtml = seasonHtml;
    let targetEvent = cleanEvent || parseActiveEventTitle(seasonHtml) || events[0]?.name || null;

    if (cleanEvent) {
      const evObj = events.find((e) => e.name.toLowerCase() === cleanEvent.toLowerCase());
      const evPath = evObj ? evObj.path : `${basePath}/event/${encodeURIComponent(cleanEvent)}`;
      docHtml = await fetchFiaHtml(evPath);
      targetEvent = evObj?.name || parseActiveEventTitle(docHtml) || cleanEvent;
    }

    const parsed = parseDocRows(docHtml, targetEvent);
    const inserted = await saveParsedDocs(targetYear, parsed);

    return {
      season: targetYear,
      event: targetEvent,
      fetched: parsed.length,
      inserted,
      seasons,
      events: events.map((e) => e.name),
    };
  })().finally(() => {
    inflightSyncs.delete(syncKey);
  });

  inflightSyncs.set(syncKey, job);
  return job;
}

/** Query stored FIA documents from PostgreSQL, auto-fetching missing events on first view. */
export async function getFiaDocuments({
  season = null,
  event = null,
  category = null,
  q = null,
  page = 1,
  limit = DOC_PAGE_SIZE,
} = {}) {
  let seasonsRow = await readFiaCache('fia_seasons');
  let seasons = seasonsRow?.payload || [];
  let source = 'database';
  let warning = null;

  // Determine active/default season cleanly from DB or FIA
  if (!seasons.length) {
    try {
      const synced = await syncFiaDocuments({ season, event });
      seasons = synced.seasons;
      source = 'fia';
    } catch (err) {
      warning = err.message;
    }
  }

  const targetSeason = Number(season) || seasons[0]?.year || new Date().getFullYear();

  let eventsRow = await readFiaCache(`fia_events:${targetSeason}`);
  if (!eventsRow) {
    try {
      await syncFiaDocuments({ season: targetSeason, event });
      eventsRow = await readFiaCache(`fia_events:${targetSeason}`);
      source = 'fia';
    } catch (err) {
      warning = warning || err.message;
    }
  }

  // Pick newest stored event for this season if caller didn't explicitly pick one
  let targetEvent = event ? String(event).trim() : '';
  if (!targetEvent) {
    const latestStoredEv = await pool.query(
      `SELECT event
       FROM fia_documents
       WHERE season = $1
       GROUP BY event
       ORDER BY MAX(published_at) DESC NULLS LAST, COUNT(*) DESC
       LIMIT 1`,
      [targetSeason]
    );
    targetEvent = latestStoredEv.rows[0]?.event || '';
  }

  // Auto-fetch if DB has zero documents yet for the requested season or specific GP event
  const countCheck = await pool.query(
    `SELECT COUNT(*)::int AS cnt, MAX(fetched_at) AS newest
     FROM fia_documents
     WHERE season = $1 AND ($2::text = '' OR event = $2)`,
    [targetSeason, targetEvent]
  );

  if (countCheck.rows[0].cnt === 0) {
    try {
      const synced = await syncFiaDocuments({
        season: targetSeason,
        event: targetEvent || null,
      });
      if (!targetEvent) targetEvent = synced.event || '';
      source = 'fia';
    } catch (err) {
      warning = warning || err.message;
    }
  } else {
    // Background stale check for current season's latest event (> 10m old)
    const newest = countCheck.rows[0]?.newest;
    const isLatestSeason = !seasons[0] || targetSeason === seasons[0].year;
    if (
      isLatestSeason &&
      newest &&
      Date.now() - new Date(newest).getTime() >= DEFAULT_SYNC_INTERVAL_MS
    ) {
      void syncFiaDocuments({
        season: targetSeason,
        event: targetEvent || null,
      }).catch(() => {});
    }
  }

  const safeLimit = Math.max(1, Math.min(Number(limit) || DOC_PAGE_SIZE, 500));
  const safePage = Math.max(1, Number(page) || 1);
  const offset = (safePage - 1) * safeLimit;
  const qPattern = q && q.trim() ? `%${q.trim()}%` : null;

  const docsRes = await pool.query(
    `SELECT id::text, season, event, doc_number AS "docNumber", category, title, url,
            published_at AS "publishedAt", fetched_at AS "fetchedAt"
     FROM fia_documents
     WHERE season = $1
       AND ($2::text = '' OR event = $2)
       AND ($3::text IS NULL OR category = $3)
       AND ($4::text IS NULL OR title ILIKE $4 OR COALESCE(doc_number::text, '') ILIKE $4)
     ORDER BY published_at DESC NULLS LAST, doc_number DESC NULLS LAST, id DESC
     LIMIT $5 OFFSET $6`,
    [targetSeason, targetEvent, category || null, qPattern, safeLimit + 1, offset]
  );

  const catRes = await pool.query(
    `SELECT category, COUNT(*)::int AS count
     FROM fia_documents
     WHERE season = $1 AND ($2::text = '' OR event = $2)
     GROUP BY category
     ORDER BY count DESC`,
    [targetSeason, targetEvent]
  );

  const storedEventsRes = await pool.query(
    `SELECT event, COUNT(*)::int AS count, MAX(published_at) AS newest
     FROM fia_documents
     WHERE season = $1
     GROUP BY event
     ORDER BY MAX(published_at) DESC NULLS LAST, event ASC`,
    [targetSeason]
  );

  // Merge known FIA dropdown events with stored DB counts (keeping most recent DB events on top)
  const storedMap = new Map(storedEventsRes.rows.map((r) => [r.event, r.count]));
  const dropdownNames = (eventsRow?.payload || []).map((e) => e.name);
  const orderedEvents = [
    ...storedEventsRes.rows.map((r) => ({
      name: r.event,
      cachedCount: r.count,
    })),
    ...dropdownNames
      .filter((name) => !storedMap.has(name))
      .map((name) => ({ name, cachedCount: 0 })),
  ];

  const syncRes = await pool.query(
    'SELECT MAX(fetched_at) AS "lastSyncedAt" FROM fia_documents WHERE season = $1',
    [targetSeason]
  );

  return {
    season: targetSeason,
    event: targetEvent || orderedEvents[0]?.name || '',
    seasons: seasons.map((s) => s.year),
    events: orderedEvents,
    categories: catRes.rows,
    docs: docsRes.rows.slice(0, safeLimit),
    page: safePage,
    hasMore: docsRes.rows.length > safeLimit,
    lastSyncedAt: syncRes.rows[0]?.lastSyncedAt || null,
    source,
    warning,
  };
}

/** Stream the official FIA PDF inline (or as attachment) from stored DB record URL. */
export async function getFiaDocRecord(id) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) return null;
  const { rows } = await pool.query(
    'SELECT id::text, season, event, title, url FROM fia_documents WHERE id = $1 LIMIT 1',
    [numId]
  );
  return rows[0] || null;
}

/** Start automatic startup + periodic background sync into PostgreSQL. */
export function startFiaAutoSync() {
  const intervalMs = Math.max(
    60_000,
    Number(process.env.FIA_SYNC_INTERVAL_MS || DEFAULT_SYNC_INTERVAL_MS)
  );

  const run = async () => {
    try {
      const res = await syncFiaDocuments();
      logInfo(
        'fia-docs',
        `Synced (${res.season} ${res.event || 'Event'}): ${res.fetched} fetched, +${res.inserted} new`
      );
    } catch (err) {
      logWarn('fia-docs', 'Auto-sync notice', err);
    }
  };

  // Run immediately after startup (slight 2s yield) and repeat on interval
  const bootTimer = setTimeout(() => void run(), 1500);
  const loopTimer = setInterval(() => void run(), intervalMs);

  return () => {
    clearTimeout(bootTimer);
    clearInterval(loopTimer);
  };
}
