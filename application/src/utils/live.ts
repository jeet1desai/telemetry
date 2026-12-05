// ==============================
//  Live SignalR Core Delta Merger & Leaderboard Builders
// ==============================
import type {
  Circuit,
  LiveCell,
  LiveDriverRow,
  LiveRaceControlItem,
  LiveRadioItem,
} from '../types/apex';
import { getF1LiveStaticUrl } from './config';
import { normalizeText } from './geometry';

const isObj = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

const isIndexed = (o: Record<string, unknown>) => {
  const keys = Object.keys(o);
  return keys.length > 0 && keys.every((k) => /^\d+$/.test(k));
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mergeDelta(target: any, delta: any): any {
  if (Array.isArray(target) && isObj(delta) && isIndexed(delta)) {
    const out = target.slice();
    for (const k of Object.keys(delta)) {
      out[Number(k)] = mergeDelta(out[Number(k)], delta[k]);
    }
    return out;
  }
  if (isObj(delta)) {
    const base = isObj(target) ? target : {};
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const out: Record<string, any> = { ...base };
    for (const k of Object.keys(delta)) {
      out[k] = mergeDelta(base[k], delta[k]);
    }
    return out;
  }
  return delta;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function asList<T = any>(v: unknown): T[] {
  if (Array.isArray(v)) return v as T[];
  if (isObj(v)) {
    return Object.keys(v)
      .filter((k) => /^\d+$/.test(k))
      .sort((a, b) => Number(a) - Number(b))
      .map((k) => v[k] as T);
  }
  return [];
}

const TEAM_NAME_ALIASES: Array<[string, string]> = [
  ['red bull', 'red_bull'],
  ['racing bulls', 'racing_bulls'],
  ['alphatauri', 'racing_bulls'],
  ['ferrari', 'ferrari'],
  ['mercedes', 'mercedes'],
  ['mclaren', 'mclaren'],
  ['aston martin', 'aston_martin'],
  ['alpine', 'alpine'],
  ['williams', 'williams'],
  ['haas', 'haas'],
  ['audi', 'audi'],
  ['cadillac', 'cadillac'],
  ['sauber', 'kick_sauber'],
];

export function teamNameToConstructorId(teamName: string): string {
  const n = String(teamName || '').toLowerCase();
  if (!n) return '';
  for (const [needle, cid] of TEAM_NAME_ALIASES) {
    if (n.includes(needle)) return cid;
  }
  return n.replace(/[^a-z0-9]+/g, '_');
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function makeCell(c: any): LiveCell | undefined {
  return c && c.Value
    ? { v: String(c.Value), overall: Boolean(c.OverallFastest), pb: Boolean(c.PersonalFastest) }
    : undefined;
}

export function segmentTone(status: number): 'purple' | 'green' | 'yellow' | 'pit' | 'idle' {
  const code = Number(status) || 0;
  if (code === 2051 || code === 2050) return 'purple';
  if (code === 2049) return 'green';
  if (code === 2048) return 'yellow';
  if (code === 2064) return 'pit';
  return 'idle';
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function buildLiveRows(state: any): LiveDriverRow[] {
  const drivers = state?.DriverList ?? {};
  const lines = state?.TimingData?.Lines ?? {};
  const stats = state?.TimingStats?.Lines ?? {};
  const app = state?.TimingAppData?.Lines ?? {};
  const sessionPart = Number(state?.TimingData?.SessionPart) || 0;

  const rows: LiveDriverRow[] = Object.keys(lines).map((num) => {
    const d = drivers[num] ?? {};
    const l = lines[num] ?? {};
    const st = stats[num] ?? {};

    const stintsRaw = asList(app[num]?.Stints).filter((x) => x && x.Compound);
    const stints = stintsRaw.map((s) => ({
      compound: String(s.Compound),
      laps: Number(s.TotalLaps ?? 0),
      isNew: String(s.New) === 'true',
    }));
    const currentStint = stints[stints.length - 1] || null;

    const partStats = sessionPart > 0 ? asList(l.Stats)[sessionPart - 1] : null;
    const ko = Boolean(l.KnockedOut);
    const retired = Boolean(l.Retired);
    const stopped = Boolean(l.Stopped);
    const inPit = Boolean(l.InPit);
    const pitOut = Boolean(l.PitOut);

    const gap = ko ? '' : String(partStats?.TimeDiffToFastest || l.GapToLeader || '');
    const interval = ko
      ? ''
      : String(partStats?.TimeDifftoPositionAhead || l.IntervalToPositionAhead?.Value || '');

    const rawColor = d.TeamColour ? String(d.TeamColour).replace(/^#/, '') : '';
    const pbPos = st.PersonalBestLapTime?.Position;
    const bestRaw = l.BestLapTime?.Value || st.PersonalBestLapTime?.Value || '';
    const showBest = bestRaw && !(ko && sessionPart > 1);
    const bestCell: LiveCell | undefined = showBest
      ? { v: String(bestRaw), overall: pbPos === 1, pb: pbPos > 1 }
      : undefined;

    const rawSectors = asList(l.Sectors);
    const sectors = [0, 1, 2].map((i) => {
      const s = rawSectors[i];
      if (!s) return { cell: undefined, segments: [] };
      return {
        cell: makeCell(s),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        segments: asList(s.Segments).map((seg: any) => Number(seg?.Status) || 0),
      };
    });

    const bestSectorsRaw = asList(st.BestSectors);
    const bestSectors = [0, 1, 2].map((i) => {
      const bs = bestSectorsRaw[i];
      return bs?.Value
        ? { v: String(bs.Value), overall: bs.Position === 1, pb: bs.Position > 1 }
        : undefined;
    });

    const qualiSplits = [0, 1, 2].map((i) => {
      const item = asList(l.BestLapTimes)[i];
      return item?.Value ? String(item.Value) : null;
    });

    const fallbackLast = d.FullName ? String(d.FullName).trim().split(/\s+/).slice(-1)[0] : '';
    const lastName = String(d.LastName || fallbackLast || d.Tla || num).trim();
    const teamName = String(d.TeamName || '');

    return {
      num,
      tla: String(d.Tla ?? num),
      lastName,
      name: String(d.BroadcastName ?? d.FullName ?? `Car ${num}`),
      teamName,
      constructorId: teamNameToConstructorId(teamName),
      color: rawColor ? `#${rawColor}` : '#8b93a7',
      pos: Number(l.Position) || Number(l.Line) || 99,
      gap,
      interval,
      last: makeCell(l.LastLapTime),
      best: bestCell,
      bestEver: bestRaw ? String(bestRaw) : undefined,
      sectors,
      bestSectors,
      speeds: {
        i1: makeCell(l.Speeds?.I1) || makeCell(st.BestSpeeds?.I1),
        i2: makeCell(l.Speeds?.I2) || makeCell(st.BestSpeeds?.I2),
        fl: makeCell(l.Speeds?.FL) || makeCell(st.BestSpeeds?.FL),
        st: makeCell(l.Speeds?.ST) || makeCell(st.BestSpeeds?.ST),
      },
      qualiSplits,
      compound: currentStint?.compound,
      stintLaps: currentStint?.laps ?? 0,
      pitStops: Number(l.NumberOfPitStops ?? Math.max(0, stints.length - 1)),
      stints,
      inPit,
      pitOut,
      ko,
      retired,
      stopped,
      laps: Number(l.NumberOfLaps ?? 0),
    };
  });

  return rows.sort((a, b) => a.pos - b.pos);
}

const LIVE_CIRCUIT_ALIASES: Record<string, string> = {
  lusail: 'qa-2004',
  losail: 'qa-2004',
  'yas marina': 'ae-2009',
  yas: 'ae-2009',
  vegas: 'us-2023',
  sakhir: 'bh-2002',
  catalunya: 'es-1991',
  barcelona: 'es-1991',
  madring: 'es-2026',
  spielberg: 'at-1969',
  silverstone: 'gb-1948',
  'monte carlo': 'mc-1929',
  monza: 'it-1922',
  imola: 'it-1953',
  interlagos: 'br-1940',
  spa: 'be-1925',
  suzuka: 'jp-1962',
  shanghai: 'cn-2004',
  melbourne: 'au-1953',
  miami: 'us-2022',
  austin: 'us-2012',
  jeddah: 'sa-2021',
  baku: 'az-2016',
  zandvoort: 'nl-1948',
  hungaroring: 'hu-1986',
  singapore: 'sg-2008',
  montreal: 'ca-1978',
  'mexico city': 'mx-1962',
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function isLiveSessionEnded(state: any): boolean {
  const sessState = state?.SessionStatus?.Status || state?.SessionInfo?.SessionStatus || '';
  return (
    sessState === 'Ends' ||
    sessState === 'Finalised' ||
    state?.SessionStatus?.Started === 'Finished'
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function isLivePracticeSession(state: any): boolean {
  const type = String(state?.SessionInfo?.Type || '').toLowerCase();
  const name = String(state?.SessionInfo?.Name || '').toLowerCase();
  return type.includes('practice') || /\bpractice\b|\bfp[123]\b/.test(name);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function isLiveSessionActive(state: any): boolean {
  if (!state || isLiveSessionEnded(state)) return false;
  const lines = state?.TimingData?.Lines;
  return Boolean(lines && Object.keys(lines).length > 0);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function matchLiveCircuit(sessionInfo: any, circuits: Circuit[] = []): Circuit | null {
  if (!sessionInfo || !circuits.length) return null;
  const byId = new Map(circuits.map((c) => [c.id, c]));
  const hints = [
    sessionInfo.Meeting?.Circuit?.ShortName,
    sessionInfo.Meeting?.Location,
    sessionInfo.Meeting?.Name,
    sessionInfo.Meeting?.Country?.Name,
  ]
    .map((x) => normalizeText(String(x || '')).replace(/[^a-z0-9]+/g, ' ').trim())
    .filter(Boolean);

  for (const h of hints) {
    for (const [alias, cid] of Object.entries(LIVE_CIRCUIT_ALIASES)) {
      if (h.includes(alias) && byId.has(cid)) return byId.get(cid) || null;
    }
  }
  for (const h of hints) {
    const hit = circuits.find((c) => {
      const loc = normalizeText(c.location);
      const name = normalizeText(c.name);
      const country = normalizeText(c.country);
      return (loc && (h.includes(loc) || loc.includes(h))) || name.includes(h) || country === h;
    });
    if (hit) return hit;
  }
  return null;
}

export function parseLapTimeSeconds(str: string | null | undefined): number | null {
  if (!str) return null;
  const clean = String(str).trim();
  const m = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(clean);
  if (!m) return null;
  const min = m[1] ? Number(m[1]) : 0;
  const sec = Number(m[2]);
  const total = min * 60 + sec;
  return Number.isFinite(total) && total > 20 ? total : null;
}

export function parseGapSeconds(gapStr: string | null | undefined): number | null {
  if (!gapStr) return null;
  const clean = String(gapStr).trim();
  if (!clean || /lap|l\b/i.test(clean)) return null;
  const m = /^[+]?(\d+(?:\.\d+)?)$/.exec(clean);
  if (!m) return null;
  const v = Number(m[1]);
  return Number.isFinite(v) ? v : null;
}

const RC_FLAG_COLORS: Array<[string, string]> = [
  ['RED', '#ff4d4f'],
  ['DOUBLE YELLOW', '#facc15'],
  ['YELLOW', '#facc15'],
  ['SAFETY CAR', '#ff9f1a'],
  ['VSC', '#ff9f1a'],
  ['GREEN', '#00ffa3'],
  ['CLEAR', '#00ffa3'],
  ['BLUE', '#38bdf8'],
  ['CHEQUERED', '#e2e8f0'],
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function raceControlTone(msg: any): string {
  const haystack = `${msg?.Flag || ''} ${msg?.Category || ''} ${msg?.Message || ''}`.toUpperCase();
  for (const [key, color] of RC_FLAG_COLORS) {
    if (haystack.includes(key)) return color;
  }
  return '#f59e0b';
}

function parseUtcMs(utc: string): number {
  if (!utc) return 0;
  const iso = /[zZ]|[+-]\d{2}:?\d{2}$/.test(utc) ? utc : `${utc}Z`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function buildLiveRaceControlList(state: any): LiveRaceControlItem[] {
  const list = asList(state?.RaceControlMessages?.Messages);
  return list
    .filter((m) => m && m.Message)
    .map((m, idx) => ({
      id: `${m.Utc || idx}-${idx}`,
      utc: m.Utc || '',
      timeMs: parseUtcMs(m.Utc || ''),
      lap: m.Lap ?? null,
      category: m.Category || 'Notice',
      flag: m.Flag || '',
      num: m.RacingNumber ? String(m.RacingNumber) : '',
      message: String(m.Message).trim(),
      color: raceControlTone(m),
    }));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function buildLiveTeamRadioList(state: any, rows: LiveDriverRow[] = []): LiveRadioItem[] {
  const rawPath = String(state?.SessionInfo?.Path || '').replace(/^\/+|\/+$/g, '');
  const staticRoot = getF1LiveStaticUrl();
  const baseUrl = staticRoot && rawPath ? `${staticRoot}/${rawPath}/` : '';
  const rowByNum = new Map(rows.map((r) => [String(r.num), r]));
  const drivers = state?.DriverList ?? {};
  const list = asList(state?.TeamRadio?.Captures);

  return list
    .filter((c) => c && c.Path)
    .map((c, idx) => {
      const num = String(c.RacingNumber || '');
      const row = rowByNum.get(num);
      const d = drivers[num] || {};
      const teamName = row?.teamName || d.TeamName || '';
      const tla = row?.tla || d.Tla || num;
      const lastName =
        row?.lastName || d.LastName || (d.FullName ? d.FullName.split(/\s+/).slice(-1)[0] : tla);
      const rawColor = d.TeamColour ? String(d.TeamColour).replace(/^#/, '') : '';
      const color = row?.color || (rawColor ? `#${rawColor}` : '#8b93a7');
      const constructorId = row?.constructorId || teamNameToConstructorId(teamName);
      const relPath = String(c.Path).replace(/^\/+/, '');
      return {
        id: `${c.Utc || idx}-${num}-${idx}`,
        utc: c.Utc || '',
        timeMs: parseUtcMs(c.Utc || ''),
        num,
        tla,
        lastName: String(lastName || num).toUpperCase(),
        teamName,
        constructorId,
        color,
        audioUrl: baseUrl ? `${baseUrl}${relPath}` : '',
      };
    });
}
