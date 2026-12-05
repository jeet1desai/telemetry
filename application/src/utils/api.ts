// ==============================
//  Apex REST API Client (Typed Wrapper for Backend PostgreSQL + Live APIs)
// ==============================
import type {
  Circuit,
  DashboardOverview,
  FiaDocument,
  GeoJsonGeometry,
  NewsArticle,
  RaceDetail,
  ScheduleRace,
  SeasonDetail,
  SeasonMatrixRow,
  SeasonSummary,
  StandingItem,
  TechnicalUpdatesMatrix,
  TelemetryRaceData,
  TelemetrySample,
  TelemetrySession,
} from '../types/apex';
import { getApiBaseUrl } from './config';
import { computeBBox, normalizeText } from './geometry';

export interface OutlinesGeoJson {
  type: string;
  features: Array<{
    properties?: {
      id?: string;
      Location?: string;
      Name?: string;
      opened?: number;
      firstgp?: number;
      length?: number;
      altitude?: number;
    };
    geometry?: GeoJsonGeometry;
  }>;
}

async function fetchJson<T>(serverOrigin: string, endpoint: string, init?: RequestInit): Promise<T> {
  const url = `${getApiBaseUrl(serverOrigin)}${endpoint}`;
  const res = await fetch(url, init);
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.details || body?.error) message = body.details || body.error;
    } catch {
      /* ignore non-JSON body */
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function parseLocations(raw: any[]): Circuit[] {
  if (!Array.isArray(raw)) throw new Error('Circuit list is not an array');
  const out: Circuit[] = [];
  for (const item of raw) {
    if (
      !item ||
      typeof item.id !== 'string' ||
      typeof item.name !== 'string' ||
      typeof item.location !== 'string' ||
      !Number.isFinite(item.lon) ||
      !Number.isFinite(item.lat)
    ) {
      continue;
    }
    const cc = String(item.cc || item.id.slice(0, 2)).toUpperCase();
    const country = String(item.country || cc);
    const geometry: GeoJsonGeometry | null = item.geometry || null;
    out.push({
      id: item.id,
      slug:
        item.slug ||
        normalizeText(item.location)
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, ''),
      name: item.name,
      location: item.location,
      cc,
      country,
      lon: item.lon,
      lat: item.lat,
      bbox: item.bbox || (geometry ? computeBBox(geometry) : null),
      stats: item.stats || null,
      geometry,
      search: normalizeText(`${item.location} ${item.name} ${country} ${cc}`),
    });
  }
  return out;
}

export function mergeOutlines(circuits: Circuit[], geojson: OutlinesGeoJson): Circuit[] {
  const byId = new Map<string, OutlinesGeoJson['features'][number]>();
  for (const feature of geojson?.features || []) {
    if (feature.properties?.id) byId.set(feature.properties.id, feature);
  }
  return circuits.map((c) => {
    const f = byId.get(c.id);
    if (!f) return c;
    const props = f.properties || {};
    const geom = f.geometry || null;
    return {
      ...c,
      bbox: geom ? computeBBox(geom) : c.bbox,
      geometry: geom,
      stats: {
        length: Number.isFinite(props.length) ? props.length! : c.stats?.length ?? null,
        firstgp: Number.isFinite(props.firstgp) ? props.firstgp! : c.stats?.firstgp ?? null,
        opened: Number.isFinite(props.opened) ? props.opened! : c.stats?.opened ?? null,
        altitude: Number.isFinite(props.altitude) ? props.altitude! : c.stats?.altitude ?? null,
      },
    };
  });
}

export const api = {
  ping(serverOrigin: string) {
    return fetchJson<{ status: string }>(serverOrigin, '/ping');
  },
  async loadLocations(serverOrigin: string): Promise<Circuit[]> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows = await fetchJson<any[]>(serverOrigin, '/circuits');
    return parseLocations(rows);
  },
  loadOutlines(serverOrigin: string) {
    return fetchJson<OutlinesGeoJson>(serverOrigin, '/circuits/geojson');
  },
  loadCircuitDetail(serverOrigin: string, idOrSlug: string) {
    return fetchJson<Circuit>(serverOrigin, `/circuits/${encodeURIComponent(idOrSlug)}`);
  },
  loadSeasons(serverOrigin: string) {
    return fetchJson<SeasonSummary[]>(serverOrigin, '/seasons');
  },
  async loadSeason(serverOrigin: string, year: number): Promise<SeasonDetail> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await fetchJson<any>(serverOrigin, `/seasons/${encodeURIComponent(year)}`);
    const roundById: Record<string, number> = {};
    for (const c of data.circuits || []) {
      if (c?.id && Number.isFinite(c.round)) {
        roundById[c.id] = c.round;
      }
    }
    return {
      year: data.year,
      circuitCount: data.circuitCount,
      circuitIds: data.circuitIds || [],
      roundById,
    };
  },
  loadTelemetrySessions(serverOrigin: string, circuitId: string) {
    return fetchJson<{
      circuitId: string;
      supported: boolean;
      sessions: TelemetrySession[];
      warning?: string | null;
    }>(serverOrigin, `/circuits/${encodeURIComponent(circuitId)}/telemetry/sessions`);
  },
  loadTelemetryRace(serverOrigin: string, sessionKey: number, circuitId?: string) {
    const qs = circuitId ? `?circuitId=${encodeURIComponent(circuitId)}` : '';
    return fetchJson<TelemetryRaceData>(
      serverOrigin,
      `/telemetry/sessions/${encodeURIComponent(sessionKey)}/race${qs}`
    );
  },
  loadCircuitTrackProfile(serverOrigin: string, circuitIdOrSlug: string) {
    return fetchJson<{ trackSamples?: TelemetrySample[] }>(
      serverOrigin,
      `/telemetry/track-profile/${encodeURIComponent(circuitIdOrSlug)}`
    );
  },
  loadDashboardOverview(serverOrigin: string) {
    return fetchJson<DashboardOverview>(serverOrigin, '/dashboard/overview');
  },
  loadDashboardSchedule(serverOrigin: string, season = 'current') {
    return fetchJson<{
      season: number | string;
      races: ScheduleRace[];
      next?: { race: ScheduleRace; session: { name: string; iso: string } } | null;
    }>(serverOrigin, `/dashboard/schedules?season=${encodeURIComponent(season)}`);
  },
  loadDashboardStandings(
    serverOrigin: string,
    type: 'drivers' | 'constructors' = 'drivers',
    season = 'current'
  ) {
    return fetchJson<{ type: string; season: string; items: StandingItem[] }>(
      serverOrigin,
      `/dashboard/standings/${encodeURIComponent(type)}?season=${encodeURIComponent(season)}`
    );
  },
  loadDashboardRaceDetail(serverOrigin: string, round: string | number = 'last', season = 'current') {
    return fetchJson<RaceDetail>(
      serverOrigin,
      `/dashboard/races/${encodeURIComponent(round)}?season=${encodeURIComponent(season)}`
    );
  },
  loadDashboardSeasonMatrix(serverOrigin: string, season = 'current') {
    return fetchJson<{
      season: number | string;
      requestedSeason: string;
      rows: SeasonMatrixRow[];
      summary?: Record<string, unknown>;
    }>(serverOrigin, `/dashboard/gp-results?season=${encodeURIComponent(season)}`);
  },
  loadDashboardTelemetryHub(serverOrigin: string) {
    return fetchJson<{
      tracks: Array<{
        id: string;
        slug: string;
        location: string;
        name: string;
        country: string;
        cc: string;
        cachedLaps: number;
        sessionCount: number;
        latestYear?: number;
        geometry?: GeoJsonGeometry | null;
      }>;
    }>(serverOrigin, '/dashboard/telemetry');
  },
  loadDashboardNews(
    serverOrigin: string,
    { source = '', category = '', q = '', page = 1, limit = 24 } = {}
  ) {
    const qs = new URLSearchParams();
    if (source) qs.set('source', source);
    if (category) qs.set('category', category);
    if (q.trim()) qs.set('q', q.trim());
    if (page > 1) qs.set('page', String(page));
    if (limit) qs.set('limit', String(limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchJson<{
      articles: NewsArticle[];
      sources: Array<{ slug: string; name: string; articleCount: number }>;
      categories: Array<{ category: string; count: number }>;
      totalPages?: number;
    }>(serverOrigin, `/news${suffix}`);
  },
  loadDashboardArticle(serverOrigin: string, slugOrId: string) {
    return fetchJson<NewsArticle>(serverOrigin, `/news/${encodeURIComponent(slugOrId)}`);
  },
  loadFiaDocuments(
    serverOrigin: string,
    { season = '', event = '', category = '', q = '', limit = 500 } = {}
  ) {
    const qs = new URLSearchParams();
    if (season) qs.set('season', String(season));
    if (event) qs.set('event', event);
    if (category) qs.set('category', category);
    if (q.trim()) qs.set('q', q.trim());
    if (limit) qs.set('limit', String(limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchJson<{
      docs: FiaDocument[];
      seasons: number[];
      events: Array<{ name: string; cachedCount: number }>;
      categories: Array<{ category: string; count: number }>;
      season?: number;
      event?: string;
      lastSyncedAt?: string;
    }>(serverOrigin, `/fia-docs${suffix}`);
  },
  syncFiaDocuments(serverOrigin: string, season?: number, event?: string) {
    return fetchJson<{ synced: number }>(serverOrigin, '/fia-docs/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ season, event }),
    });
  },
  loadTechnicalUpdates(serverOrigin: string, { season = 2026, category = '' } = {}) {
    const qs = new URLSearchParams();
    if (season) qs.set('season', String(season));
    if (category) qs.set('category', category);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return fetchJson<TechnicalUpdatesMatrix>(serverOrigin, `/technical-updates${suffix}`);
  },
  syncAllDatabaseData(serverOrigin: string) {
    return fetchJson<Record<string, unknown>>(serverOrigin, '/sync', { method: 'POST' });
  },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  loadLiveStatus(serverOrigin: string) {
    return fetchJson<{ status: string }>(serverOrigin, '/live/status');
  },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  loadLiveState(serverOrigin: string) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return fetchJson<{ status?: string; state?: any }>(serverOrigin, '/live/state');
  },
  reconnectLive(serverOrigin: string) {
    return fetchJson<{ status: string }>(serverOrigin, '/live/reconnect', { method: 'POST' });
  },
};
