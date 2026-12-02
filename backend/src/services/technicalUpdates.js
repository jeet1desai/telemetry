// ==============================
//  FIA Car Presentation Submissions Parser, PostgreSQL Store & Upgrades Matrix Service
// ==============================
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { pool } from '../db/pool.js';
import { syncFiaDocuments } from './fiaDocs.js';
import { getPaddockSchedule, getPaddockStandings, teamColor } from './paddock.js';
import { logWarn } from '../utils/logger.js';

const SUPPORTED_SEASONS = [2026, 2025];
const inflightSyncs = new Map();

const FIA_EVENT_ALIASES = new Map([
  ['sao paulo', ['brazilian', 'sao paulo']],
  ['barcelona catalunya', ['barcelona', 'barcelona catalunya', 'spanish']],
  ['bahrain', ['bahrain', 'bahrain in malaysia']],
  ['emilia romagna', ['emilia romagna', 'imola']],
  ['mexico city', ['mexico city', 'mexican']],
]);

export async function ensureTechnicalSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS technical_update_rounds (
      season        INT NOT NULL,
      round         INT NOT NULL,
      event_name    TEXT NOT NULL,
      doc_id        BIGINT,
      doc_number    INT,
      doc_url       TEXT,
      status        TEXT NOT NULL DEFAULT 'synced',
      updates_count INT NOT NULL DEFAULT 0,
      synced_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (season, round)
    );
    CREATE TABLE IF NOT EXISTS technical_updates (
      id          BIGSERIAL PRIMARY KEY,
      season      INT NOT NULL,
      round       INT NOT NULL,
      event_name  TEXT NOT NULL,
      team_id     TEXT NOT NULL,
      team_name   TEXT NOT NULL,
      item_number INT NOT NULL DEFAULT 1,
      component   TEXT NOT NULL,
      category    TEXT NOT NULL DEFAULT 'Other',
      reason      TEXT,
      differences TEXT,
      description TEXT,
      fetched_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (season, round, team_id, item_number)
    );
    CREATE INDEX IF NOT EXISTS idx_tech_updates_season_round
      ON technical_updates (season DESC, round ASC, team_id);
  `);
}

function normName(s = '') {
  return String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/grand prix|formula\s*1|\bf1\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function matchScheduleToFiaEvent(schedRace, fiaEvents) {
  const target = normName(schedRace.raceName);
  const country = normName(schedRace.jolpicaCircuit?.Location?.country || '');
  const locality = normName(schedRace.jolpicaCircuit?.Location?.locality || '');

  for (const ev of fiaEvents) {
    const en = normName(ev.name);
    if (en === target) return ev;
  }
  for (const [aliasKey, variants] of FIA_EVENT_ALIASES.entries()) {
    if (variants.some((v) => target.includes(v))) {
      const hit = fiaEvents.find((ev) => normName(ev.name).includes(aliasKey));
      if (hit) return hit;
    }
  }
  for (const ev of fiaEvents) {
    const en = normName(ev.name);
    if (en && (target.includes(en) || en.includes(target))) return ev;
    if (country && en.includes(country)) return ev;
    if (locality && en.includes(locality)) return ev;
  }
  return null;
}

export function normalizeTeamIdentity(raw = '') {
  const t = String(raw || '')
    .replace(/\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return null;
  if (/mclaren/i.test(t)) return { id: 'mclaren', name: 'McLaren' };
  if (/racing\s*bulls|visa\s*cash\s*app\s*rb|\brb\b/i.test(t)) {
    return { id: 'racing_bulls', name: 'Racing Bulls' };
  }
  if (/red\s*bull/i.test(t)) return { id: 'red_bull', name: 'Red Bull Racing' };
  if (/ferrari/i.test(t)) return { id: 'ferrari', name: 'Ferrari' };
  if (/audi/i.test(t)) return { id: 'audi', name: 'Audi' };
  if (/sauber|kick/i.test(t)) return { id: 'kick_sauber', name: 'Kick Sauber' };
  if (/cadillac/i.test(t)) return { id: 'cadillac', name: 'Cadillac' };
  if (/mercedes/i.test(t)) return { id: 'mercedes', name: 'Mercedes' };
  if (/alpine/i.test(t)) return { id: 'alpine', name: 'Alpine' };
  if (/aston\s*martin/i.test(t)) return { id: 'aston_martin', name: 'Aston Martin' };
  if (/haas/i.test(t)) return { id: 'haas', name: 'Haas F1 Team' };
  if (/williams/i.test(t)) return { id: 'williams', name: 'Williams' };
  return null;
}

export function classifyComponentCategory(component = '') {
  const c = String(component).toLowerCase();
  if (/front\s*wing|nose/.test(c)) return 'Front Wing';
  if (/rear\s*wing|beam\s*wing|drs/.test(c)) return 'Rear Wing';
  if (/floor|bib|edge\s*wing|venturi/.test(c)) return 'Floor';
  if (/diffuser/.test(c)) return 'Diffuser';
  if (/sidepod|engine\s*cover|coke|bodywork|halo|mirror/.test(c)) return 'Bodywork';
  if (/cool|louv|duct|brake/.test(c)) return 'Cooling & Brakes';
  if (/suspension|wishbone|fairing|corner/.test(c)) return 'Suspension';
  return 'Other';
}

function joinPdfTokens(tokens) {
  if (!tokens.length) return '';
  const sorted = [...tokens].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const t of sorted) {
    let line = lines.find((l) => Math.abs(l.y - t.y) <= 4);
    if (!line) {
      line = { y: t.y, parts: [] };
      lines.push(line);
    }
    line.parts.push(t);
  }
  lines.sort((a, b) => b.y - a.y);

  return lines
    .map((line) => {
      line.parts.sort((a, b) => a.x - b.x);
      let out = '';
      let prevEnd = null;
      for (const p of line.parts) {
        if (prevEnd !== null) {
          const gap = p.x - prevEnd;
          if (gap > 1.8 && !out.endsWith(' ') && !p.str.startsWith(' ')) {
            out += ' ';
          }
        }
        out += p.str;
        prevEnd = p.x + (p.w || p.str.length * 4.5);
      }
      return out.trim();
    })
    .join(' ')
    .replace(/\s+([,.;:)])/g, '$1')
    .replace(/(\()\s+/g, '$1')
    .replace(/\s*[-–]\s*/g, ' – ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parse an official FIA Car Presentation Submissions PDF buffer into team-grouped upgrade rows.
 */
export async function parseCarPresentationPdf(buffer) {
  const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const doc = await pdfjsLib.getDocument({ data, verbosity: 0 }).promise;
  const byTeam = new Map();
  let currentTeam = null;

  for (let p = 1; p <= doc.numPages; p += 1) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const items = tc.items
      .filter((it) => it.str && it.str.trim())
      .map((it) => ({
        x: it.transform[4],
        y: it.transform[5],
        w: it.width || 0,
        str: it.str.trim(),
      }));
    if (!items.length) continue;

    // Cover letter page ("From The FIA Formula One Media Delegate")
    if (items.some((i) => /The FIA Formula One Media Delegate/i.test(i.str))) {
      currentTeam = null;
      continue;
    }

    const bannerItem = items.find((i) => /Car Presentation/i.test(i.str) && i.y > 395);
    const headerTop = items.find((i) => /^Updated$/i.test(i.str) && i.x < 160 && i.y > 390);
    const headerBot = headerTop
      ? items
          .filter((i) => i.y <= headerTop.y && i.y >= headerTop.y - 24)
          .sort((a, b) => a.y - b.y)[0]
      : null;

    if (bannerItem) {
      const topLimit = bannerItem.y - 4;
      const botLimit = headerTop ? headerTop.y + 8 : 300;
      const teamTokens = items.filter(
        (i) => i.y < topLimit && i.y > botLimit && !/no updates?/i.test(i.str)
      );
      const team = normalizeTeamIdentity(joinPdfTokens(teamTokens));
      if (team) {
        currentTeam = team;
        if (!byTeam.has(team.id)) byTeam.set(team.id, { ...team, updates: [] });
      } else {
        currentTeam = null;
      }
      if (!headerTop) continue;
    }

    if (!currentTeam) continue;

    const ceilingY = headerBot ? headerBot.y - 4 : 525;
    const rowItems = items.filter((i) => i.y < ceilingY && i.y > 36);
    if (!rowItems.length) continue;

    const anchors = rowItems
      .filter((i) => i.x < 98 && /^\d{1,2}$/.test(i.str))
      .sort((a, b) => b.y - a.y);

    const teamRec = byTeam.get(currentTeam.id);

    if (!anchors.length) {
      if (teamRec && teamRec.updates.length) {
        const last = teamRec.updates[teamRec.updates.length - 1];
        const extraDiff = joinPdfTokens(rowItems.filter((i) => i.x >= 275 && i.x < 515));
        const extraDesc = joinPdfTokens(rowItems.filter((i) => i.x >= 515));
        if (extraDiff) last.differences = `${last.differences} ${extraDiff}`.trim();
        if (extraDesc) last.description = `${last.description} ${extraDesc}`.trim();
      }
      continue;
    }

    const firstAnchorTop = headerBot ? ceilingY : anchors[0].y + 18;
    if (!headerBot && teamRec && teamRec.updates.length) {
      const aboveFirst = rowItems.filter((i) => i.y > firstAnchorTop);
      if (aboveFirst.length) {
        const last = teamRec.updates[teamRec.updates.length - 1];
        const extraDiff = joinPdfTokens(aboveFirst.filter((i) => i.x >= 275 && i.x < 515));
        const extraDesc = joinPdfTokens(aboveFirst.filter((i) => i.x >= 515));
        if (extraDiff) last.differences = `${last.differences} ${extraDiff}`.trim();
        if (extraDesc) last.description = `${last.description} ${extraDesc}`.trim();
      }
    }

    for (let idx = 0; idx < anchors.length; idx += 1) {
      const topY =
        idx === 0
          ? headerBot
            ? ceilingY
            : firstAnchorTop
          : (anchors[idx - 1].y + anchors[idx].y) / 2;
      const botY = idx === anchors.length - 1 ? 36 : (anchors[idx].y + anchors[idx + 1].y) / 2;
      const cell = rowItems.filter((i) => i.y <= topY && i.y > botY);

      const component = joinPdfTokens(cell.filter((i) => i.x >= 96 && i.x < 178));
      const reason = joinPdfTokens(cell.filter((i) => i.x >= 178 && i.x < 275));
      const differences = joinPdfTokens(cell.filter((i) => i.x >= 275 && i.x < 515));
      const description = joinPdfTokens(cell.filter((i) => i.x >= 515));

      if (component || differences || description) {
        const compLabel = component || 'Car Update';
        teamRec.updates.push({
          number: teamRec.updates.length + 1,
          component: compLabel,
          category: classifyComponentCategory(compLabel),
          reason,
          differences,
          description,
        });
      }
    }
  }

  return [...byTeam.values()];
}

async function saveRoundTechnicalUpdates(season, round, eventName, doc, parsedTeams) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM technical_updates WHERE season = $1 AND round = $2', [
      season,
      round,
    ]);

    let total = 0;
    for (const team of parsedTeams) {
      for (const u of team.updates) {
        total += 1;
        await client.query(
          `INSERT INTO technical_updates
             (season, round, event_name, team_id, team_name, item_number, component, category, reason, differences, description, fetched_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())`,
          [
            season,
            round,
            eventName,
            team.id,
            team.name,
            u.number,
            u.component,
            u.category,
            u.reason || '',
            u.differences || '',
            u.description || '',
          ]
        );
      }
    }

    await client.query(
      `INSERT INTO technical_update_rounds (season, round, event_name, doc_id, doc_number, doc_url, status, updates_count, synced_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'synced', $7, NOW())
       ON CONFLICT (season, round) DO UPDATE SET
         event_name = EXCLUDED.event_name,
         doc_id = EXCLUDED.doc_id,
         doc_number = EXCLUDED.doc_number,
         doc_url = EXCLUDED.doc_url,
         status = 'synced',
         updates_count = EXCLUDED.updates_count,
         synced_at = NOW()`,
      [
        season,
        round,
        eventName,
        doc?.id ? Number(doc.id) : null,
        doc?.doc_number ?? null,
        doc?.url || null,
        total,
      ]
    );

    await client.query('COMMIT');
    return total;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function findPresentationDoc(season, fiaEventName) {
  const q = await pool.query(
    `SELECT id, season, event, doc_number, title, url
     FROM fia_documents
     WHERE season = $1 AND event = $2 AND title ILIKE '%Car Presentation Submissions%'
     ORDER BY doc_number DESC NULLS LAST, id DESC
     LIMIT 1`,
    [season, fiaEventName]
  );
  return q.rows[0] || null;
}

/**
 * Sync FIA Car Presentation Submissions across all events of a season into PostgreSQL.
 */
export async function syncSeasonTechnicalUpdates(season = 2026, { force = false } = {}) {
  const year = Number(season) || 2026;
  const key = `tech-sync:${year}`;
  if (inflightSyncs.has(key)) return inflightSyncs.get(key);

  const job = (async () => {
    await ensureTechnicalSchema();

    const [sched, evMeta] = await Promise.all([
      getPaddockSchedule(String(year)),
      syncFiaDocuments({ season: year }),
    ]);

    const fiaEventsRow = await pool.query(
      'SELECT payload FROM paddock_cache WHERE cache_key = $1',
      [`fia_events:${year}`]
    );
    const fiaEvents =
      fiaEventsRow.rows[0]?.payload || (evMeta.events || []).map((name) => ({ name }));

    const existingRounds = await pool.query(
      'SELECT round, doc_id, updates_count, status FROM technical_update_rounds WHERE season = $1',
      [year]
    );
    const doneRounds = new Map(existingRounds.rows.map((r) => [r.round, r]));

    const races = (sched.races || []).filter((r) => r.done || r.round <= 24);
    let syncedRounds = 0;
    let totalUpdates = 0;

    for (const race of races) {
      const doneRow = doneRounds.get(race.round);
      if (!force && doneRow?.doc_id != null) {
        totalUpdates += doneRow.updates_count || 0;
        continue;
      }

      const fiaEv = matchScheduleToFiaEvent(race, fiaEvents);
      if (!fiaEv) continue;

      let doc = await findPresentationDoc(year, fiaEv.name);
      if (!doc || force) {
        await syncFiaDocuments({ season: year, event: fiaEv.name }).catch(() => null);
        doc = await findPresentationDoc(year, fiaEv.name);
      }

      if (!doc) {
        await saveRoundTechnicalUpdates(year, race.round, race.raceName, null, []);
        continue;
      }

      try {
        const pdfRes = await fetch(doc.url, {
          headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
          signal: AbortSignal.timeout(25_000),
        });
        if (!pdfRes.ok) {
          logWarn('tech-updates', `PDF HTTP ${pdfRes.status} for R${race.round} (${doc.url})`);
          continue;
        }

        const parsedTeams = await parseCarPresentationPdf(await pdfRes.arrayBuffer());
        const cnt = await saveRoundTechnicalUpdates(
          year,
          race.round,
          race.raceName,
          doc,
          parsedTeams
        );
        syncedRounds += 1;
        totalUpdates += cnt;
      } catch (err) {
        logWarn('tech-updates', `Failed parsing R${race.round} ${race.raceName} (${doc.url})`, err);
      }
    }

    return { season: year, syncedRounds, totalUpdates };
  })().finally(() => {
    inflightSyncs.delete(key);
  });

  inflightSyncs.set(key, job);
  return job;
}

/**
 * Return the full Teams × Rounds upgrades matrix + component details from PostgreSQL.
 */
export async function getTechnicalUpdatesMatrix(season = 2026, { category = '' } = {}) {
  const year = SUPPORTED_SEASONS.includes(Number(season)) ? Number(season) : SUPPORTED_SEASONS[0];

  const [sched, standingsRes, roundsRes, updatesRes] = await Promise.all([
    getPaddockSchedule(String(year)).catch(() => ({ season: String(year), races: [] })),
    getPaddockStandings('constructors', String(year)).catch(() => ({ items: [] })),
    pool.query(
      `SELECT round, event_name AS "eventName", doc_id::text AS "docId", doc_number AS "docNumber",
              doc_url AS "docUrl", updates_count AS "updatesCount", synced_at AS "syncedAt"
       FROM technical_update_rounds
       WHERE season = $1
       ORDER BY round ASC`,
      [year]
    ),
    pool.query(
      `SELECT id::text, round, event_name AS "eventName", team_id AS "teamId", team_name AS "teamName",
              item_number AS "itemNumber", component, category, reason, differences, description
       FROM technical_updates
       WHERE season = $1
         AND ($2::text = '' OR category = $2)
       ORDER BY round ASC, team_id ASC, item_number ASC`,
      [year, category ? String(category).trim() : '']
    ),
  ]);

  const catCountsRes = await pool.query(
    `SELECT category, COUNT(*)::int AS count
     FROM technical_updates
     WHERE season = $1
     GROUP BY category
     ORDER BY count DESC`,
    [year]
  );

  // Build seed team registry from Constructor Standings so 0-update teams also appear cleanly
  const teamMap = new Map();
  for (const s of standingsRes.items || []) {
    const cid = s.constructor?.constructorId || '';
    const norm = normalizeTeamIdentity(s.constructor?.name || cid) || {
      id: cid,
      name: s.constructor?.name || cid,
    };
    if (!teamMap.has(norm.id)) {
      teamMap.set(norm.id, {
        teamId: norm.id,
        teamName: norm.name,
        teamColor: teamColor(norm.id),
        totalUpdates: 0,
        rounds: {},
      });
    }
  }

  for (const row of updatesRes.rows) {
    if (!teamMap.has(row.teamId)) {
      teamMap.set(row.teamId, {
        teamId: row.teamId,
        teamName: row.teamName,
        teamColor: teamColor(row.teamId),
        totalUpdates: 0,
        rounds: {},
      });
    }
    const t = teamMap.get(row.teamId);
    const rk = String(row.round);
    if (!t.rounds[rk]) t.rounds[rk] = [];
    t.rounds[rk].push({
      id: row.id,
      number: row.itemNumber,
      component: row.component,
      category: row.category,
      reason: row.reason,
      differences: row.differences,
      description: row.description,
    });
    t.totalUpdates += 1;
  }

  const teams = [...teamMap.values()].sort(
    (a, b) => b.totalUpdates - a.totalUpdates || a.teamName.localeCompare(b.teamName)
  );

  const syncedRoundMap = new Map(roundsRes.rows.map((r) => [r.round, r]));
  const maxRoundInDb = roundsRes.rows.reduce((m, r) => Math.max(m, r.round), 0);
  const rounds = (sched.races || []).map((r) => {
    const sr = syncedRoundMap.get(r.round);
    return {
      round: r.round,
      raceName: r.raceName,
      countryCode: r.circuit?.cc || null,
      done: Boolean(r.done || r.round <= maxRoundInDb),
      docId: sr?.docId || null,
      docNumber: sr?.docNumber || null,
      docUrl: sr?.docUrl || null,
      updatesCount: sr?.updatesCount || 0,
    };
  });

  // Auto-sync missing rounds in background if season has unsynced completed events
  const hasMissing = rounds.some((r) => r.done && !syncedRoundMap.has(r.round));
  if (hasMissing && !inflightSyncs.has(`tech-sync:${year}`)) {
    void syncSeasonTechnicalUpdates(year).catch(() => {});
  }

  return {
    season: year,
    seasons: SUPPORTED_SEASONS,
    category: category || '',
    categories: catCountsRes.rows,
    rounds,
    teams,
    totalUpdates: teams.reduce((s, t) => s + t.totalUpdates, 0),
    syncedRoundsCount: roundsRes.rows.length,
    syncing: inflightSyncs.has(`tech-sync:${year}`),
  };
}
