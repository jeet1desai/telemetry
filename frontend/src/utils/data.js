// ==============================
//  Data — fetch from Backend PostgreSQL API & project circuit data
// ==============================

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

let regionDisplayNames = null;
try {
  regionDisplayNames = new Intl.DisplayNames(['en'], { type: 'region' });
} catch {
  /* noop */
}

/** Normalize string for diacritic-insensitive search and slug generation. */
export function normalize(str) {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Resolve two-letter ISO country code to readable name. */
export function countryName(cc) {
  try {
    return (regionDisplayNames && regionDisplayNames.of(cc)) || cc;
  } catch {
    return cc;
  }
}

/** Fetch JSON strictly from the backend PostgreSQL API. */
async function fetchApiJson(endpoint, options = undefined) {
  const url = `${API_BASE}${endpoint}`;
  const res = await fetch(url, options);
  if (!res.ok) {
    let message = `${url} responded ${res.status}`;
    try {
      const payload = await res.json();
      if (payload && (payload.details || payload.error)) {
        message = payload.details || payload.error;
      }
    } catch {
      /* ignore non-JSON error body */
    }
    throw new Error(message);
  }
  return res.json();
}

/** Compute [[minLng, minLat], [maxLng, maxLat]] bounding box from GeoJSON geometry. */
function computeBBox(geometry) {
  const bbox = [Infinity, Infinity, -Infinity, -Infinity];
  const walk = (coords) => {
    if (typeof coords[0] === 'number') {
      if (coords[0] < bbox[0]) bbox[0] = coords[0];
      if (coords[1] < bbox[1]) bbox[1] = coords[1];
      if (coords[0] > bbox[2]) bbox[2] = coords[0];
      if (coords[1] > bbox[3]) bbox[3] = coords[1];
    } else {
      coords.forEach(walk);
    }
  };
  if (geometry && geometry.coordinates) walk(geometry.coordinates);
  return Number.isFinite(bbox[0])
    ? [
        [bbox[0], bbox[1]],
        [bbox[2], bbox[3]],
      ]
    : null;
}

/**
 * Project GeoJSON LineString/MultiLineString into a normalized SVG path string
 * preserving geographic aspect ratio using cos(midLat).
 */
export function geometryToSvgPath(geometry, width = 120, height = 80, pad = 8) {
  if (!geometry || !geometry.coordinates) return '';
  const lines =
    geometry.type === 'LineString'
      ? [geometry.coordinates]
      : geometry.type === 'MultiLineString'
        ? geometry.coordinates
        : [];

  if (!lines.length) return '';

  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  for (const line of lines) {
    for (const [lon, lat] of line) {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }

  if (!Number.isFinite(minLon)) return '';

  const midLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
  const cosLat = Math.max(0.2, Math.cos(midLatRad));

  const spanX = Math.max((maxLon - minLon) * cosLat, 1e-6);
  const spanY = Math.max(maxLat - minLat, 1e-6);
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const scale = Math.min(innerW / spanX, innerH / spanY);

  const drawnW = spanX * scale;
  const drawnH = spanY * scale;
  const offsetX = pad + (innerW - drawnW) / 2;
  const offsetY = pad + (innerH - drawnH) / 2;

  return lines
    .map((line) =>
      line
        .map(([lon, lat], idx) => {
          const x = offsetX + (lon - minLon) * cosLat * scale;
          const y = offsetY + (maxLat - lat) * scale;
          return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ')
    )
    .join(' ');
}

/** Normalize API circuit records into frontend model. */
export function parseLocations(raw) {
  if (!Array.isArray(raw)) throw new Error('Circuit list is not an array');
  const circuits = [];
  for (const item of raw) {
    if (!(
      item &&
      typeof item.id === 'string' &&
      typeof item.name === 'string' &&
      typeof item.location === 'string' &&
      Number.isFinite(item.lon) &&
      Number.isFinite(item.lat)
    )) {
      console.warn('Skipping malformed circuit record', item);
      continue;
    }
    const cc = (item.cc || item.id.slice(0, 2)).toUpperCase();
    const country = item.country || countryName(cc);
    const geometry = item.geometry || null;
    circuits.push({
      id: item.id,
      name: item.name,
      location: item.location,
      cc,
      country,
      lon: item.lon,
      lat: item.lat,
      slug:
        item.slug ||
        normalize(item.location)
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, ''),
      stats: item.stats || null,
      bbox: item.bbox || (geometry ? computeBBox(geometry) : null),
      geometry,
      svgPath: geometry ? geometryToSvgPath(geometry) : '',
      search: normalize(`${item.location} ${item.name} ${country} ${cc}`),
    });
  }
  return circuits;
}

/** Merge GeoJSON outlines & stats cleanly onto circuit records (immutably returning new array). */
export function mergeOutlines(circuits, geojson) {
  const byId = new Map();
  for (const feature of (geojson && geojson.features) || []) {
    const props = feature.properties || {};
    if (props.id) byId.set(props.id, feature);
  }

  return circuits.map((c) => {
    const feature = byId.get(c.id);
    if (!feature) return c;
    const props = feature.properties || {};
    return {
      ...c,
      bbox: computeBBox(feature.geometry),
      geometry: feature.geometry || null,
      svgPath: geometryToSvgPath(feature.geometry),
      stats: {
        length: Number.isFinite(props.length) ? props.length : null,
        firstgp: Number.isFinite(props.firstgp) ? props.firstgp : null,
        opened: Number.isFinite(props.opened) ? props.opened : null,
        altitude: Number.isFinite(props.altitude) ? props.altitude : null,
      },
    };
  });
}

/** Convert circuit array into GeoJSON Point FeatureCollection for MapLibre source. */
export function circuitsToGeoJSON(circuits) {
  return {
    type: 'FeatureCollection',
    features: circuits.map((c) => ({
      type: 'Feature',
      id: c.id,
      geometry: { type: 'Point', coordinates: [c.lon, c.lat] },
      properties: { id: c.id, location: c.location, name: c.name, cc: c.cc },
    })),
  };
}

/** Fetch all circuits from PostgreSQL via backend API. */
export async function loadLocations() {
  const rows = await fetchApiJson('/circuits');
  return parseLocations(rows);
}

/** Fetch GeoJSON track outlines from PostgreSQL via backend API. */
export async function loadOutlines() {
  return fetchApiJson('/circuits/geojson');
}

/** Fetch championship seasons list from PostgreSQL via backend API. */
export async function loadSeasons() {
  const rows = await fetchApiJson('/seasons');
  return Array.isArray(rows) ? rows : [];
}

/** Fetch season calendar & ordered circuits from PostgreSQL via backend API. */
export async function loadSeason(year) {
  const data = await fetchApiJson(`/seasons/${encodeURIComponent(year)}`);
  if (!Array.isArray(data.circuitIds)) {
    throw new Error(`Season ${year} returned no circuitIds`);
  }
  const roundById = new Map();
  for (const c of data.circuits || []) {
    if (c && c.id && Number.isFinite(c.round)) {
      roundById.set(c.id, c.round);
    }
  }
  return {
    year: data.year,
    circuitCount: data.circuitCount,
    circuitIds: data.circuitIds,
    roundById,
  };
}

/** Format lap seconds (e.g. 71.383 -> "1:11.383"). */
export function formatLapTime(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '—';
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  const remStr = rem.toFixed(3).padStart(6, '0');
  return mins > 0 ? `${mins}:${remStr}` : `${rem.toFixed(3)}s`;
}

export function formatRaceClock(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Fetch available 2023-2026 OpenF1 Race sessions for a circuit. */
export async function loadTelemetrySessions(circuitId) {
  return fetchApiJson(`/circuits/${encodeURIComponent(circuitId)}/telemetry/sessions`);
}

/** Fetch full multi-lap Race timeline (Lap 1 through Finish) from PostgreSQL/OpenF1. */
export async function loadTelemetryRace(sessionKey, circuitId) {
  const qs = new URLSearchParams();
  if (circuitId) qs.set('circuitId', circuitId);
  return fetchApiJson(
    `/telemetry/sessions/${encodeURIComponent(sessionKey)}/race?${qs.toString()}`
  );
}

/** Fetch OpenF1-aligned track curve for live SignalR 3D map projection. */
export async function loadCircuitTrackProfile(circuitIdOrSlug) {
  return fetchApiJson(`/telemetry/track-profile/${encodeURIComponent(circuitIdOrSlug)}`);
}

/** Fetch drivers & fastest laps for an OpenF1 Race session. */
export async function loadTelemetryDrivers(sessionKey) {
  return fetchApiJson(`/telemetry/sessions/${encodeURIComponent(sessionKey)}/drivers`);
}

/** Fetch compared aligned laps + speed-colored satellite track for two drivers. */
export async function loadTelemetryCompare(sessionKey, circuitId, driverA, driverB) {
  const qs = new URLSearchParams();
  if (circuitId) qs.set('circuitId', circuitId);
  if (driverA != null) qs.set('driverA', String(driverA));
  if (driverB != null) qs.set('driverB', String(driverB));
  return fetchApiJson(
    `/telemetry/sessions/${encodeURIComponent(sessionKey)}/compare?${qs.toString()}`
  );
}

/** Fetch progressive batch of ALL drivers' aligned laps for a session. */
export async function loadTelemetryGrid(sessionKey, circuitId, batch = 2) {
  const qs = new URLSearchParams();
  if (circuitId) qs.set('circuitId', circuitId);
  qs.set('batch', String(batch));
  return fetchApiJson(
    `/telemetry/sessions/${encodeURIComponent(sessionKey)}/grid?${qs.toString()}`
  );
}

function computeTrackHeadingDeg(samples, idx) {
  const n = samples?.length || 0;
  if (n < 2) return 0;
  const a = samples[idx];
  const step = Math.max(1, Math.min(8, Math.round(n * 0.015)));
  const b = samples[(idx + step) % n];
  const cosLat = Math.cos(((a.lat || 0) * Math.PI) / 180);
  const dx = (b.lon - a.lon) * cosLat;
  const dy = b.lat - a.lat;
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return 0;
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}

function lerpBearingDeg(a, b, f) {
  const delta = ((b - a + 540) % 360) - 180;
  return (a + delta * f + 360) % 360;
}

/** Linearly interpolate car position & telemetry metrics at elapsed lap time `tSec`. */
export function sampleTelemetryAtTime(driver, tSec) {
  const samples = driver && driver.samples;
  if (!samples || !samples.length) return null;
  if (tSec <= samples[0].t) return { ...samples[0], heading: computeTrackHeadingDeg(samples, 0) };
  const last = samples[samples.length - 1];
  if (tSec >= last.t) {
    return { ...last, heading: computeTrackHeadingDeg(samples, samples.length - 1) };
  }

  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= tSec) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const span = Math.max(b.t - a.t, 1e-6);
  const f = (tSec - a.t) / span;
  const hA = computeTrackHeadingDeg(samples, lo);
  const hB = computeTrackHeadingDeg(samples, hi);

  return {
    t: tSec,
    lon: a.lon + f * (b.lon - a.lon),
    lat: a.lat + f * (b.lat - a.lat),
    heading: lerpBearingDeg(hA, hB, f),
    speed: Math.round(a.speed + f * (b.speed - a.speed)),
    rpm: Math.round(a.rpm + f * (b.rpm - a.rpm)),
    throttle: Math.round(a.throttle + f * (b.throttle - a.throttle)),
    brake: Math.round(a.brake + f * (b.brake - a.brake)),
    gear: f < 0.5 ? a.gear : b.gear,
    drs: f < 0.5 ? a.drs : b.drs,
    p: a.p + f * (b.p - a.p),
  };
}

/** Linearly interpolate car telemetry & GPS coordinates at normalized track progress `p` (0..1). */
export function sampleTelemetryAtProgress(samples, progress) {
  if (!samples || !samples.length) return null;
  if (progress <= samples[0].p) {
    return { ...samples[0], heading: computeTrackHeadingDeg(samples, 0) };
  }
  const last = samples[samples.length - 1];
  if (progress >= last.p) {
    return { ...last, heading: computeTrackHeadingDeg(samples, samples.length - 1) };
  }

  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].p <= progress) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const span = Math.max(b.p - a.p, 1e-6);
  const f = (progress - a.p) / span;
  const hA = computeTrackHeadingDeg(samples, lo);
  const hB = computeTrackHeadingDeg(samples, hi);

  return {
    t: a.t + f * (b.t - a.t),
    lon: a.lon + f * (b.lon - a.lon),
    lat: a.lat + f * (b.lat - a.lat),
    heading: lerpBearingDeg(hA, hB, f),
    speed: Math.round(a.speed + f * (b.speed - a.speed)),
    rpm: Math.round(a.rpm + f * (b.rpm - a.rpm)),
    throttle: Math.round(a.throttle + f * (b.throttle - a.throttle)),
    brake: Math.round(a.brake + f * (b.brake - a.brake)),
    gear: f < 0.5 ? a.gear : b.gear,
    drs: f < 0.5 ? a.drs : b.drs,
    p: progress,
  };
}

function findStintCompound(stints, lapNum) {
  if (!stints || !stints.length) return null;
  const hit = stints.find((s) => lapNum >= s.startLap && lapNum <= s.endLap);
  return hit ? hit.compound : stints[stints.length - 1].compound;
}

/**
 * Sample a driver's real 3D position, lap number, compound & telemetry across ALL laps of a race
 * using chronological sector timings mapped onto the aligned circuit GPS curve.
 */
export function sampleRaceAtTime(
  driver,
  raceTimeSec,
  trackSamples,
  refLapDuration = 95,
  totalLaps = 60
) {
  const laps = driver && driver.raceLaps;
  const ref = driver && driver.samples && driver.samples.length ? driver.samples : trackSamples;
  if (!laps || !laps.length || !ref || !ref.length) return null;

  if (raceTimeSec <= laps[0].t0) {
    const s0 = ref[0];
    return {
      ...s0,
      speed: 0,
      gear: 1,
      throttle: 0,
      brake: 100,
      drs: 0,
      p: 0,
      lapNumber: 1,
      lapDuration: laps[0].dt,
      totalProgress: 0,
      compound: findStintCompound(driver.stints, 1),
      inPit: false,
      finished: false,
      retired: false,
    };
  }

  const lastLap = laps[laps.length - 1];
  const lastEnd = lastLap.t0 + lastLap.dt;
  if (raceTimeSec >= lastEnd) {
    const sEnd = ref[ref.length - 1];
    const completedRace = lastLap.l >= Math.max(1, totalLaps - 2);
    return {
      ...sEnd,
      speed: 0,
      gear: 0,
      throttle: 0,
      brake: 0,
      drs: 0,
      p: 1,
      lapNumber: lastLap.l,
      lapDuration: lastLap.dt,
      totalProgress: lastLap.l + (completedRace ? 1 / (1 + lastEnd / 100000) : 0),
      compound: findStintCompound(driver.stints, lastLap.l),
      inPit: false,
      finished: completedRace,
      retired: !completedRace,
    };
  }

  let lo = 0;
  let hi = laps.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (laps[mid].t0 <= raceTimeSec) lo = mid;
    else hi = mid;
  }
  const lap = laps[lo];
  const nextLap = laps[lo + 1] || null;
  const lapEnd = lap.t0 + lap.dt;
  if (nextLap && raceTimeSec > lapEnd && nextLap.t0 - lapEnd > 4) {
    const ptPit = sampleTelemetryAtProgress(ref, 0.01);
    return {
      ...ptPit,
      t: raceTimeSec,
      speed: 0,
      gear: 1,
      throttle: 0,
      brake: 100,
      drs: 0,
      lapNumber: lap.l,
      lapDuration: lap.dt,
      totalProgress: lap.l - 0.02,
      compound: findStintCompound(driver.stints, lap.l),
      inPit: true,
      pitBlend: 1,
      finished: false,
      retired: false,
    };
  }
  const elapsed = Math.max(0, Math.min(lap.dt, raceTimeSec - lap.t0));

  const s1 = lap.s1 || lap.dt * 0.33;
  const s2 = lap.s2 || lap.dt * 0.34;
  const s3 = lap.s3 || Math.max(1, lap.dt - s1 - s2);
  const sumS = Math.max(s1 + s2 + s3, 0.1);
  const e1 = (s1 / sumS) * lap.dt;
  const e2 = ((s1 + s2) / sumS) * lap.dt;

  let p;
  if (elapsed <= e1) {
    p = (elapsed / Math.max(e1, 0.01)) * 0.3333;
  } else if (elapsed <= e2) {
    p = 0.3333 + ((elapsed - e1) / Math.max(e2 - e1, 0.01)) * 0.3333;
  } else {
    p = 0.6666 + ((elapsed - e2) / Math.max(lap.dt - e2, 0.01)) * 0.3334;
  }
  p = Math.max(0, Math.min(1, p));

  const pt = sampleTelemetryAtProgress(ref, p);
  const speedRatio = Math.max(0.45, Math.min(1.12, refLapDuration / Math.max(lap.dt, 1)));

  const pitBlend = lap.pit ? (p <= 0.12 ? 1 : p < 0.18 ? 1 - (p - 0.12) / 0.06 : 0) : 0;

  return {
    ...pt,
    t: raceTimeSec,
    speed: Math.round((pt?.speed || 0) * speedRatio),
    lapNumber: lap.l,
    lapDuration: lap.dt,
    totalProgress: lap.l - 1 + p,
    compound: findStintCompound(driver.stints, lap.l),
    inPit: Boolean(lap.pit && p < 0.16),
    pitBlend,
    finished: false,
    retired: false,
  };
}

/** Interpolate elapsed time when `driver` passed track progress fraction `p` (0..1). */
export function timeAtProgress(driver, progress) {
  const samples = driver && driver.samples;
  if (!samples || !samples.length) return 0;
  if (progress <= samples[0].p) return samples[0].t;
  const last = samples[samples.length - 1];
  if (progress >= last.p) return last.t;

  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].p <= progress) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const span = Math.max(b.p - a.p, 1e-6);
  const f = (progress - a.p) / span;
  return a.t + f * (b.t - a.t);
}

/** Paddock Dashboard REST API helpers (PostgreSQL + Jolpica + RSS News). */
export async function loadDashboardOverview() {
  return fetchApiJson('/dashboard/overview');
}

export async function loadDashboardSchedule(season = 'current') {
  return fetchApiJson(`/dashboard/schedules?season=${encodeURIComponent(season)}`);
}

export async function loadDashboardStandings(type = 'drivers', season = 'current') {
  return fetchApiJson(
    `/dashboard/standings/${encodeURIComponent(type)}?season=${encodeURIComponent(season)}`
  );
}

export async function loadDashboardRaceDetail(round = 'last', season = 'current') {
  return fetchApiJson(
    `/dashboard/races/${encodeURIComponent(round)}?season=${encodeURIComponent(season)}`
  );
}

export async function loadDashboardSeasonMatrix(season = 'current') {
  return fetchApiJson(`/dashboard/gp-results?season=${encodeURIComponent(season)}`);
}

export async function loadDashboardTelemetryHub() {
  return fetchApiJson('/dashboard/telemetry');
}

export async function loadDashboardNews({
  source = '',
  category = '',
  q = '',
  page = 1,
  limit = 24,
} = {}) {
  const qs = new URLSearchParams();
  if (source) qs.set('source', source);
  if (category) qs.set('category', category);
  if (q && q.trim()) qs.set('q', q.trim());
  if (page > 1) qs.set('page', String(page));
  if (limit) qs.set('limit', String(limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return fetchApiJson(`/news${suffix}`);
}

export async function loadDashboardArticle(slugOrId) {
  return fetchApiJson(`/news/${encodeURIComponent(slugOrId)}`);
}

export async function loadFiaDocuments({
  season = '',
  event = '',
  category = '',
  q = '',
  limit = 500,
} = {}) {
  const qs = new URLSearchParams();
  if (season) qs.set('season', String(season));
  if (event) qs.set('event', event);
  if (category) qs.set('category', category);
  if (q && q.trim()) qs.set('q', q.trim());
  if (limit) qs.set('limit', String(limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return fetchApiJson(`/fia-docs${suffix}`);
}

export async function loadTechnicalUpdates({ season = 2026, category = '' } = {}) {
  const qs = new URLSearchParams();
  if (season) qs.set('season', String(season));
  if (category) qs.set('category', category);
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return fetchApiJson(`/technical-updates${suffix}`);
}

export async function syncAllDatabaseData() {
  return fetchApiJson('/sync', { method: 'POST' });
}

export function timeAgo(dateInput) {
  if (!dateInput) return '';
  const ts = new Date(dateInput).getTime();
  if (!Number.isFinite(ts)) return '';
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(ts).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatLocalSession(iso, withDate = true) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const time = d.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
  if (!withDate) return time;
  const date = d.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return `${date} · ${time}`;
}
