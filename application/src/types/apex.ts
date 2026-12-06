// ==============================
//  Shared Apex F1 Domain Types
// ==============================

export type GeoJsonGeometry =
  | {
      type: 'LineString';
      coordinates: number[][];
    }
  | {
      type: 'MultiLineString';
      coordinates: number[][][];
    };

export interface CircuitStats {
  length: number | null;
  altitude: number | null;
  opened: number | null;
  firstgp: number | null;
}

export interface Circuit {
  id: string;
  slug: string;
  location: string;
  name: string;
  cc: string;
  country: string;
  lon: number;
  lat: number;
  bbox: [[number, number], [number, number]] | null;
  stats: CircuitStats | null;
  geometry: GeoJsonGeometry | null;
  seasons?: Array<{ year: number; round: number | null }>;
  search: string;
}

export interface SeasonSummary {
  year: number;
  circuitCount: number;
}

export interface SeasonDetail {
  year: number;
  circuitCount: number;
  circuitIds: string[];
  roundById: Record<string, number>;
}

export interface TelemetrySession {
  sessionKey: number;
  sessionName: string;
  sessionType: string;
  year: number;
  dateStart: string;
  circuitShortName?: string;
  countryName?: string;
}

export interface TelemetrySample {
  t: number;
  lon: number;
  lat: number;
  speed: number;
  rpm: number;
  throttle: number;
  brake: number;
  gear: number;
  drs: number;
  p: number;
  heading?: number;
  lapNumber?: number;
  lapDuration?: number;
  totalProgress?: number;
  compound?: string | null;
  inPit?: boolean;
  pitBlend?: number;
  finished?: boolean;
  retired?: boolean;
}

export interface RaceLap {
  l: number;
  t0: number;
  dt: number;
  s1?: number;
  s2?: number;
  s3?: number;
  pit?: boolean;
}

export interface DriverStint {
  startLap: number;
  endLap: number;
  compound: string;
}

export interface TelemetryDriver {
  driverNumber: number;
  acronym: string;
  fullName?: string;
  teamName?: string;
  teamColor?: string;
  lapDuration: number;
  samples: TelemetrySample[];
  raceLaps?: RaceLap[];
  stints?: DriverStint[];
  bestLapDuration?: number;
  finished?: boolean;
}

export interface TelemetryRaceData {
  mode?: 'race' | 'lap';
  sessionKey: number;
  circuitId: string;
  drivers: TelemetryDriver[];
  totalDrivers?: number;
  totalLaps?: number;
  trackSamples?: TelemetrySample[] | null;
  refLapDuration?: number;
  maxDuration: number;
  complete?: boolean;
  warning?: string | null;
  speedTrack?: {
    type: string;
    features: Array<{
      geometry?: { coordinates: number[][] };
      properties?: { speed?: number };
    }>;
  } | null;
  safetyCarWindows?: Array<{ start: number; end: number }>;
}

export interface WeekendSession {
  name: string;
  iso: string;
}

export interface ScheduleRace {
  round: number;
  raceName: string;
  date: string;
  time?: string;
  done: boolean;
  sessions: WeekendSession[];
  circuit: {
    id?: string;
    slug?: string;
    name?: string;
    location?: string;
    cc?: string;
    length?: number | null;
    altitude?: number | null;
    geometry?: GeoJsonGeometry | null;
  } | null;
  jolpicaCircuit?: {
    circuitName?: string;
    Location?: { locality?: string; country?: string };
  } | null;
}

export interface DashboardOverview {
  season: number | string;
  totalRounds: number;
  completedRounds: number;
  telemetryTracksCount: number;
  cachedTelemetryCount: number;
  driverStandings: StandingItem[];
  constructorStandings?: StandingItem[];
  latestRace?: {
    season: number | string;
    round: number | string;
    raceName: string;
    date: string;
    circuit: {
      id?: string;
      slug?: string;
      name?: string;
      location?: string;
      cc?: string;
      length?: number | null;
      altitude?: number | null;
      geometry?: GeoJsonGeometry | null;
    } | null;
    podium?: RaceResultItem[];
  } | null;
  next: {
    race: ScheduleRace;
    session: WeekendSession;
  } | null;
}

export interface StandingItem {
  position: number;
  points: number;
  wins: number;
  gapToLeader: number;
  leaderPct: number;
  teamColor: string;
  driver?: {
    driverId: string;
    code?: string;
    givenName: string;
    familyName: string;
  };
  constructor?: {
    constructorId: string;
    name: string;
  };
}

export interface RaceResultItem {
  position: string | number;
  grid: string | number;
  gridDelta?: number | null;
  laps: string | number;
  points: string | number;
  timeText: string;
  teamColor: string;
  driver: { driverId: string; givenName: string; familyName: string; code?: string };
  constructor?: { constructorId: string; name: string };
  fastestLap?: { rank?: string; Time?: { time?: string } };
}

export interface QualifyingResultItem {
  position: string | number;
  teamColor: string;
  driver: { driverId: string; givenName: string; familyName: string };
  constructor?: { constructorId: string; name: string };
  q1?: string;
  q2?: string;
  q3?: string;
}

export interface RaceDetail {
  season: number | string;
  round: number | string;
  raceName: string;
  date: string;
  time?: string;
  circuit?: {
    id?: string;
    slug?: string;
    name?: string;
    geometry?: GeoJsonGeometry | null;
  } | null;
  jolpicaCircuit?: {
    circuitName?: string;
    Location?: { locality?: string; country?: string };
  } | null;
  results: RaceResultItem[];
  qualifying: QualifyingResultItem[];
}

export interface MatrixDriverEntry {
  givenName?: string;
  familyName: string;
  constructorId: string;
  constructorName: string;
  teamColor: string;
}

export interface SeasonMatrixRow {
  round: number;
  raceName: string;
  countryCode?: string;
  countryName?: string;
  circuitName?: string;
  date?: string;
  hasSprint?: boolean;
  sprintPole?: MatrixDriverEntry | null;
  sprintWinner?: MatrixDriverEntry | null;
  polePosition?: MatrixDriverEntry | null;
  p1?: MatrixDriverEntry | null;
  p2?: MatrixDriverEntry | null;
  p3?: MatrixDriverEntry | null;
}

export interface TechnicalUpdateItem {
  id?: string | number;
  number: string | number;
  component: string;
  category: string;
  reason?: string;
  differences?: string;
  description?: string;
}

export interface TechnicalUpdatesMatrix {
  season: number;
  seasons: number[];
  categories: Array<{ category: string; count: number }>;
  rounds: Array<{ round: number; raceName: string; done?: boolean; docId?: string | number }>;
  teams: Array<{
    teamId: string;
    teamName: string;
    teamColor: string;
    totalUpdates: number;
    rounds: Record<string, TechnicalUpdateItem[]>;
  }>;
}

export interface NewsArticle {
  id: string | number;
  slug: string;
  title: string;
  summary?: string;
  paragraphs?: string[];
  imageUrl?: string | null;
  sourceName?: string;
  sourceSlug?: string;
  category?: string;
  publishedAt?: string;
  url?: string;
}

export interface FiaDocument {
  id: string | number;
  title: string;
  docNumber?: string | number | null;
  category: string;
  season: number;
  event: string;
  publishedAt?: string;
  url?: string;
  cached?: boolean;
}

export interface LiveCell {
  v: string;
  overall: boolean;
  pb: boolean;
}

export interface LiveDriverRow {
  num: string;
  tla: string;
  lastName: string;
  name: string;
  teamName: string;
  constructorId: string;
  color: string;
  pos: number;
  gap: string;
  interval: string;
  last?: LiveCell;
  best?: LiveCell;
  bestEver?: string;
  sectors: Array<{ cell?: LiveCell; segments: number[] }>;
  bestSectors: Array<LiveCell | undefined>;
  speeds: {
    i1?: LiveCell;
    i2?: LiveCell;
    fl?: LiveCell;
    st?: LiveCell;
  };
  qualiSplits: Array<string | null>;
  compound?: string;
  stintLaps: number;
  pitStops: number;
  stints: Array<{ compound: string; laps: number; isNew: boolean }>;
  inPit: boolean;
  pitOut: boolean;
  ko: boolean;
  retired: boolean;
  stopped: boolean;
  laps: number;
}

export interface LiveRaceControlItem {
  id: string;
  utc: string;
  timeMs: number;
  lap: number | null;
  category: string;
  flag: string;
  num: string;
  message: string;
  color: string;
}

export interface LiveRadioItem {
  id: string;
  utc: string;
  timeMs: number;
  num: string;
  tla: string;
  lastName: string;
  teamName: string;
  constructorId: string;
  color: string;
  audioUrl: string;
}
