// ==============================
//  Telemetry Math, Interpolation & Formatting Helpers
// ==============================
import type { DriverStint, TelemetryDriver, TelemetrySample } from '../types/apex';

export function formatLapTime(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) return '—';
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  const remStr = rem.toFixed(3).padStart(6, '0');
  return mins > 0 ? `${mins}:${remStr}` : `${rem.toFixed(3)}s`;
}

export function formatRaceClock(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function timeAgo(dateInput: string | number | Date | null | undefined): string {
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

export function formatLocalSession(iso: string | null | undefined, withDate = true): string {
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

function computeTrackHeadingDeg(samples: TelemetrySample[], idx: number): number {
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

function lerpBearingDeg(a: number, b: number, f: number): number {
  const delta = ((b - a + 540) % 360) - 180;
  return (a + delta * f + 360) % 360;
}

export function sampleTelemetryAtTime(
  driver: TelemetryDriver | null | undefined,
  tSec: number
): TelemetrySample | null {
  const samples = driver?.samples;
  if (!samples || !samples.length) return null;
  if (tSec <= samples[0].t) {
    return { ...samples[0], heading: computeTrackHeadingDeg(samples, 0) };
  }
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

export function sampleTelemetryAtProgress(
  samples: TelemetrySample[] | null | undefined,
  progress: number
): TelemetrySample | null {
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

function findStintCompound(stints: DriverStint[] | undefined, lapNum: number): string | null {
  if (!stints || !stints.length) return null;
  const hit = stints.find((s) => lapNum >= s.startLap && lapNum <= s.endLap);
  return hit ? hit.compound : stints[stints.length - 1].compound;
}

export function sampleRaceAtTime(
  driver: TelemetryDriver | null | undefined,
  raceTimeSec: number,
  trackSamples: TelemetrySample[] | null | undefined,
  refLapDuration = 95,
  totalLaps = 60
): TelemetrySample | null {
  const laps = driver?.raceLaps;
  const ref = driver?.samples?.length ? driver.samples : trackSamples;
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
      compound: findStintCompound(driver?.stints, 1),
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
      compound: findStintCompound(driver?.stints, lastLap.l),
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
    if (!ptPit) return null;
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
      compound: findStintCompound(driver?.stints, lap.l),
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

  let p: number;
  if (elapsed <= e1) {
    p = (elapsed / Math.max(e1, 0.01)) * 0.3333;
  } else if (elapsed <= e2) {
    p = 0.3333 + ((elapsed - e1) / Math.max(e2 - e1, 0.01)) * 0.3333;
  } else {
    p = 0.6666 + ((elapsed - e2) / Math.max(lap.dt - e2, 0.01)) * 0.3334;
  }
  p = Math.max(0, Math.min(1, p));

  const pt = sampleTelemetryAtProgress(ref, p);
  if (!pt) return null;
  const speedRatio = Math.max(0.45, Math.min(1.12, refLapDuration / Math.max(lap.dt, 1)));
  const pitBlend = lap.pit ? (p <= 0.12 ? 1 : p < 0.18 ? 1 - (p - 0.12) / 0.06 : 0) : 0;

  return {
    ...pt,
    t: raceTimeSec,
    speed: Math.round((pt.speed || 0) * speedRatio),
    lapNumber: lap.l,
    lapDuration: lap.dt,
    totalProgress: lap.l - 1 + p,
    compound: findStintCompound(driver?.stints, lap.l),
    inPit: Boolean(lap.pit && p < 0.16),
    pitBlend,
    finished: false,
    retired: false,
  };
}

export function timeAtProgress(driver: TelemetryDriver | null | undefined, progress: number): number {
  const samples = driver?.samples;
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
