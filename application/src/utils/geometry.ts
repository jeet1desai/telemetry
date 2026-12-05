// ==============================
//  GeoJSON Circuit Projection Helpers for React Native SVG
// ==============================
import type { GeoJsonGeometry } from '../types/apex';

export interface SvgProjector {
  width: number;
  height: number;
  pad: number;
  project: (lon: number, lat: number) => { x: number; y: number };
  paths: string[];
  startPoint: { x: number; y: number; angleDeg: number } | null;
}

export function normalizeText(str: string): string {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function computeBBox(
  geometry: GeoJsonGeometry | null | undefined
): [[number, number], [number, number]] | null {
  if (!geometry || !geometry.coordinates) return null;
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;

  const lines =
    geometry.type === 'LineString'
      ? [geometry.coordinates]
      : geometry.type === 'MultiLineString'
        ? geometry.coordinates
        : [];

  for (const line of lines) {
    for (const pt of line) {
      const lon = pt[0];
      const lat = pt[1];
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }

  return Number.isFinite(minLon)
    ? [
        [minLon, minLat],
        [maxLon, maxLat],
      ]
    : null;
}

export function createTrackProjector(
  geometry: GeoJsonGeometry | null | undefined,
  width = 360,
  height = 240,
  pad = 22,
  extraCoords?: Array<[number, number]>
): SvgProjector | null {
  const lines =
    geometry?.type === 'LineString'
      ? [geometry.coordinates]
      : geometry?.type === 'MultiLineString'
        ? geometry.coordinates
        : [];

  if (!lines.length && (!extraCoords || !extraCoords.length)) return null;

  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  for (const line of lines) {
    for (const [lon, lat] of line) {
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }
  if (extraCoords) {
    for (const [lon, lat] of extraCoords) {
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }

  if (!Number.isFinite(minLon)) return null;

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

  const project = (lon: number, lat: number) => ({
    x: offsetX + (lon - minLon) * cosLat * scale,
    y: offsetY + (maxLat - lat) * scale,
  });

  const paths = lines.map((line) =>
    line
      .map(([lon, lat], idx) => {
        const p = project(lon, lat);
        return `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      })
      .join(' ')
  );

  let startPoint: { x: number; y: number; angleDeg: number } | null = null;
  const primary = lines[0];
  if (primary && primary.length >= 2) {
    const p0 = project(primary[0][0], primary[0][1]);
    const p1 = project(primary[Math.min(2, primary.length - 1)][0], primary[Math.min(2, primary.length - 1)][1]);
    const angleDeg = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI;
    startPoint = { x: p0.x, y: p0.y, angleDeg };
  }

  return { width, height, pad, project, paths, startPoint };
}

export function geometryToSvgPath(
  geometry: GeoJsonGeometry | null | undefined,
  width = 120,
  height = 80,
  pad = 8
): string {
  const proj = createTrackProjector(geometry, width, height, pad);
  return proj ? proj.paths.join(' ') : '';
}
