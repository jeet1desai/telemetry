// ==============================
//  Unified Post-Race Database & Cache Sync Service
// ==============================
import { logError, logInfo, logWarn } from '../utils/logger.js';
import { syncFiaDocuments } from './fiaDocs.js';
import { ingestNews } from './news.js';
import {
  getCircuitTelemetrySessions,
  getSessionDriversSummary,
  isCircuitTelemetrySupported,
} from './openf1.js';
import {
  getDashboardOverview,
  getPaddockSeasonMatrix,
  invalidatePaddockSeasonCache,
} from './paddock.js';
import { syncSeasonTechnicalUpdates } from './technicalUpdates.js';

let inflightSync = null;

async function syncTelemetryForCircuit(circuitId, activeSeason) {
  if (!circuitId || !isCircuitTelemetrySupported(circuitId)) {
    return { ok: true, circuitId: circuitId || null, sessions: 0, warmed: false };
  }

  const sessData = await getCircuitTelemetrySessions(circuitId, { refresh: true });
  const sessions = sessData?.sessions || [];
  let warmedSessionKey = null;

  const latestCompleted = sessions.find(
    (s) =>
      Number(s.year) >= Number(activeSeason) &&
      (s.sessionName === 'Race' || s.sessionName === 'Qualifying') &&
      !s.cached
  );

  if (latestCompleted) {
    try {
      const sum = await getSessionDriversSummary(latestCompleted.sessionKey);
      if (sum?.drivers?.length) warmedSessionKey = latestCompleted.sessionKey;
    } catch (err) {
      logWarn('sync', `OpenF1 driver warm deferred (${latestCompleted.sessionKey})`, err);
    }
  }

  return {
    ok: !sessData?.warning,
    circuitId,
    sessions: sessions.length,
    warmedSessionKey,
    warning: sessData?.warning || null,
  };
}

/**
 * Invalidate stale active-season caches and sync all PostgreSQL tables after a race finishes.
 * Concurrent triggers coalesce onto the same in-flight run.
 */
export async function syncAllPostRaceData() {
  if (inflightSync) return inflightSync;

  inflightSync = (async () => {
    const startedAt = Date.now();
    const curYear = new Date().getFullYear();
    const steps = {};

    try {
      await invalidatePaddockSeasonCache(curYear);
    } catch (err) {
      logWarn('sync', 'Cache invalidation warning', err);
    }

    let overview = null;
    try {
      overview = await getDashboardOverview();
      steps.paddock = {
        ok: true,
        season: overview?.season || String(curYear),
        completedRounds: overview?.completedRounds ?? 0,
        totalRounds: overview?.totalRounds ?? 0,
        latestRound: overview?.latestRace?.round ?? null,
        latestRaceName: overview?.latestRace?.raceName ?? null,
        leader: overview?.driverStandings?.[0]?.driver?.code ?? null,
      };
    } catch (err) {
      logError('sync', 'Failed refreshing paddock overview / standings', err);
      steps.paddock = { ok: false, error: err.message };
    }

    const activeSeason = Number(overview?.season) || curYear;

    try {
      await new Promise((r) => setTimeout(r, 200));
      const gpMatrix = await getPaddockSeasonMatrix('current');
      steps.gpResults = {
        ok: true,
        season: gpMatrix?.season || String(activeSeason),
        completedRounds: gpMatrix?.summary?.completedRounds ?? 0,
        totalRounds: gpMatrix?.summary?.totalRounds ?? 0,
      };
    } catch (err) {
      logWarn('sync', 'GP Results matrix refresh failed', err);
      steps.gpResults = { ok: false, error: err.message };
    }

    const targetCircuitId =
      overview?.latestRace?.circuit?.id || overview?.next?.race?.circuit?.id || null;

    const [fiaRes, newsRes, upgRes, telRes] = await Promise.allSettled([
      syncFiaDocuments(),
      ingestNews(),
      syncSeasonTechnicalUpdates(activeSeason, { force: false }),
      syncTelemetryForCircuit(targetCircuitId, activeSeason),
    ]);

    if (fiaRes.status === 'fulfilled') {
      steps.fiaDocs = {
        ok: true,
        season: fiaRes.value.season,
        event: fiaRes.value.event,
        fetched: fiaRes.value.fetched,
        inserted: fiaRes.value.inserted,
      };
    } else {
      logWarn('sync', 'FIA Docs sync failed', fiaRes.reason);
      steps.fiaDocs = { ok: false, error: fiaRes.reason?.message || 'FIA Docs sync failed' };
    }

    if (newsRes.status === 'fulfilled') {
      const reports = newsRes.value || [];
      const inserted = reports.reduce((acc, r) => acc + (r.inserted || 0), 0);
      const fetched = reports.reduce((acc, r) => acc + (r.fetched || 0), 0);
      steps.news = { ok: true, fetched, inserted, sources: reports.length };
    } else {
      logWarn('sync', 'News ingest failed', newsRes.reason);
      steps.news = { ok: false, error: newsRes.reason?.message || 'News sync failed' };
    }

    if (upgRes.status === 'fulfilled') {
      steps.upgrades = {
        ok: true,
        season: upgRes.value.season,
        syncedRounds: upgRes.value.syncedRounds,
        totalUpdates: upgRes.value.totalUpdates,
      };
    } else {
      logWarn('sync', 'Technical updates sync failed', upgRes.reason);
      steps.upgrades = {
        ok: false,
        error: upgRes.reason?.message || 'Technical updates sync failed',
      };
    }

    if (telRes.status === 'fulfilled') {
      steps.telemetry = telRes.value;
    } else {
      logWarn('sync', 'Telemetry sync failed', telRes.reason);
      steps.telemetry = {
        ok: false,
        circuitId: targetCircuitId,
        error: telRes.reason?.message || 'Telemetry sync failed',
      };
    }

    const durationMs = Date.now() - startedAt;
    const summary = {
      ok: Object.values(steps).some((s) => s.ok),
      syncedAt: new Date().toISOString(),
      durationMs,
      steps,
    };

    logInfo(
      'sync',
      `Post-race sync completed in ${durationMs}ms (R${steps.paddock?.latestRound || '?'}, FIA +${steps.fiaDocs?.inserted || 0}, News +${steps.news?.inserted || 0})`
    );
    return summary;
  })().finally(() => {
    inflightSync = null;
  });

  return inflightSync;
}
