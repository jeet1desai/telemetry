// ==============================
//  Live Timing Client Delta Merge, SignalR Core Leaderboard Builder & Control API
// ==============================

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isIndexed = (o) => {
  const keys = Object.keys(o);
  return keys.length > 0 && keys.every((k) => /^\d+$/.test(k));
};

/** Deep-merge partial SignalR delta updates (arrays may arrive as index-keyed objects). */
export function mergeDelta(target, delta) {
  if (Array.isArray(target) && isObj(delta) && isIndexed(delta)) {
    const out = target.slice();
    for (const k of Object.keys(delta)) {
      out[Number(k)] = mergeDelta(out[Number(k)], delta[k]);
    }
    return out;
  }
  if (isObj(delta)) {
    const base = isObj(target) ? target : {};
    const out = { ...base };
    for (const k of Object.keys(delta)) {
      out[k] = mergeDelta(base[k], delta[k]);
    }
    return out;
  }
  return delta;
}

/** Normalize either array or index-keyed object ({ "0": ... }) into an array. */
export function asList(v) {
  if (Array.isArray(v)) return v;
  if (isObj(v)) {
    return Object.keys(v)
      .filter((k) => /^\d+$/.test(k))
      .sort((a, b) => Number(a) - Number(b))
      .map((k) => v[k]);
  }
  return [];
}

const TEAM_NAME_ALIASES = [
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

/** Map SignalR DriverList TeamName to ConstructorMark id. */
export function teamNameToConstructorId(teamName) {
  const n = String(teamName || '').toLowerCase();
  if (!n) return '';
  for (const [needle, cid] of TEAM_NAME_ALIASES) {
    if (n.includes(needle)) return cid;
  }
  return n.replace(/[^a-z0-9]+/g, '_');
}

function makeCell(c) {
  return c && c.Value
    ? { v: String(c.Value), overall: Boolean(c.OverallFastest), pb: Boolean(c.PersonalFastest) }
    : undefined;
}

/** Map F1 SignalR mini-sector segment bitmask code to display tone. */
export function segmentTone(status) {
  const code = Number(status) || 0;
  if (code === 2051 || code === 2050) return 'purple';
  if (code === 2049) return 'green';
  if (code === 2048) return 'yellow';
  if (code === 2064) return 'pit';
  return 'idle';
}

/** Join DriverList + TimingData + TimingStats + TimingAppData into live timing rows. */
export function buildLiveRows(state) {
  const drivers = state?.DriverList ?? {};
  const lines = state?.TimingData?.Lines ?? {};
  const stats = state?.TimingStats?.Lines ?? {};
  const app = state?.TimingAppData?.Lines ?? {};
  const sessionPart = Number(state?.TimingData?.SessionPart) || 0;

  const rows = Object.keys(lines).map((num) => {
    const d = drivers[num] ?? {};
    const l = lines[num] ?? {};
    const st = stats[num] ?? {};

    const stintsRaw = asList(app[num]?.Stints).filter((x) => x && x.Compound);
    const stints = stintsRaw.map((s) => ({
      compound: s.Compound,
      laps: s.TotalLaps ?? 0,
      isNew: String(s.New) === 'true',
    }));
    const currentStint = stints[stints.length - 1] || null;

    const partStats = sessionPart > 0 ? asList(l.Stats)[sessionPart - 1] : null;
    const ko = Boolean(l.KnockedOut);
    const retired = Boolean(l.Retired);
    const stopped = Boolean(l.Stopped);
    const inPit = Boolean(l.InPit);
    const pitOut = Boolean(l.PitOut);

    const gap = ko ? '' : partStats?.TimeDiffToFastest || l.GapToLeader || '';
    const interval = ko
      ? ''
      : partStats?.TimeDifftoPositionAhead || l.IntervalToPositionAhead?.Value || '';

    const rawColor = d.TeamColour ? String(d.TeamColour).replace(/^#/, '') : '';
    const pbPos = st.PersonalBestLapTime?.Position;
    const bestRaw = l.BestLapTime?.Value || st.PersonalBestLapTime?.Value || '';
    const showBest = bestRaw && !(ko && sessionPart > 1);
    const bestCell = showBest
      ? {
          v: String(bestRaw),
          overall: pbPos === 1,
          pb: pbPos > 1,
        }
      : undefined;

    const rawSectors = asList(l.Sectors);
    const sectors = [0, 1, 2].map((i) => {
      const s = rawSectors[i];
      if (!s) return { cell: undefined, segments: [] };
      return {
        cell: makeCell(s),
        segments: asList(s.Segments).map((seg) => Number(seg?.Status) || 0),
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
    const teamName = d.TeamName || '';

    return {
      num,
      tla: d.Tla ?? num,
      lastName,
      name: d.BroadcastName ?? d.FullName ?? `Car ${num}`,
      teamName,
      constructorId: teamNameToConstructorId(teamName),
      color: rawColor ? `#${rawColor}` : '#8b93a7',
      pos: Number(l.Position) || Number(l.Line) || 99,
      gap,
      interval,
      last: makeCell(l.LastLapTime),
      best: bestCell,
      bestEver: bestRaw || undefined,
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
      pitStops: l.NumberOfPitStops ?? Math.max(0, stints.length - 1),
      stints,
      inPit,
      pitOut,
      ko,
      retired,
      stopped,
      laps: l.NumberOfLaps ?? 0,
    };
  });

  return rows.sort((a, b) => a.pos - b.pos);
}

export async function loadLiveStatus() {
  const res = await fetch(`${API_BASE}/live/status`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function loadLiveState() {
  const res = await fetch(`${API_BASE}/live/state`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function reconnectLive() {
  const res = await fetch(`${API_BASE}/live/reconnect`, { method: 'POST' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function normTxt(v) {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const LIVE_CIRCUIT_ALIASES = {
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

/** Return true when SignalR SessionStatus indicates chequered flag / ended session. */
export function isLiveSessionEnded(state) {
  const sessState = state?.SessionStatus?.Status || state?.SessionInfo?.SessionStatus || '';
  return (
    sessState === 'Ends' ||
    sessState === 'Finalised' ||
    state?.SessionStatus?.Started === 'Finished'
  );
}

/** Return true only when SignalR SessionInfo represents a Race or Sprint (not Practice or Qualifying). */
export function isLiveRaceSession(state) {
  const type = String(state?.SessionInfo?.Type || '').toLowerCase();
  const name = String(state?.SessionInfo?.Name || '').toLowerCase();
  const sessionPart = Number(state?.TimingData?.SessionPart) || 0;
  if (
    sessionPart > 0 ||
    type.includes('practice') ||
    type.includes('qualifying') ||
    /\bpractice\b|\bfp[123]\b|\bqualifying\b|\bquali\b|\bshootout\b/.test(name)
  ) {
    return false;
  }
  return type.includes('race') || /\brace\b|\bsprint\b/.test(name);
}

/** Return true only while an active live session has driver lines on track (not ended). */
export function isLiveSessionActive(state) {
  if (!state || isLiveSessionEnded(state)) return false;
  const lines = state?.TimingData?.Lines;
  return Boolean(lines && Object.keys(lines).length > 0);
}

/** Match active F1 SignalR SessionInfo metadata against loaded Apex circuits. */
export function matchLiveCircuit(sessionInfo, circuits = []) {
  if (!sessionInfo || !circuits.length) return null;
  const byId = new Map(circuits.map((c) => [c.id, c]));
  const hints = [
    sessionInfo.Meeting?.Circuit?.ShortName,
    sessionInfo.Meeting?.Location,
    sessionInfo.Meeting?.Name,
    sessionInfo.Meeting?.Country?.Name,
  ]
    .map(normTxt)
    .filter(Boolean);

  for (const h of hints) {
    for (const [alias, cid] of Object.entries(LIVE_CIRCUIT_ALIASES)) {
      if (h.includes(alias) && byId.has(cid)) return byId.get(cid);
    }
  }
  for (const h of hints) {
    const hit = circuits.find((c) => {
      const loc = normTxt(c.location);
      const name = normTxt(c.name);
      const country = normTxt(c.country);
      return (loc && (h.includes(loc) || loc.includes(h))) || name.includes(h) || country === h;
    });
    if (hit) return hit;
  }
  return null;
}

/** Parse F1 lap time string ("1:21.695" or "81.695") into seconds, or null. */
export function parseLapTimeSeconds(str) {
  if (!str) return null;
  const clean = String(str).trim();
  const m = /^(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(clean);
  if (!m) return null;
  const min = m[1] ? Number(m[1]) : 0;
  const sec = Number(m[2]);
  const total = min * 60 + sec;
  return Number.isFinite(total) && total > 20 ? total : null;
}

/** Parse F1 GapToLeader string ("+1.423", "12.5") into seconds, or null if lapped/empty. */
export function parseGapSeconds(gapStr) {
  if (!gapStr) return null;
  const clean = String(gapStr).trim();
  if (!clean || /lap|l\b/i.test(clean)) return null;
  const m = /^[+]?(\d+(?:\.\d+)?)$/.exec(clean);
  if (!m) return null;
  const v = Number(m[1]);
  return Number.isFinite(v) ? v : null;
}

const RC_FLAG_COLORS = [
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

function raceControlTone(msg) {
  const haystack = `${msg?.Flag || ''} ${msg?.Category || ''} ${msg?.Message || ''}`.toUpperCase();
  for (const [key, color] of RC_FLAG_COLORS) {
    if (haystack.includes(key)) return color;
  }
  return '#f59e0b';
}

function parseUtcMs(utc) {
  if (!utc) return 0;
  const iso = /[zZ]|[+-]\d{2}:?\d{2}$/.test(utc) ? utc : `${utc}Z`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

/** Extract normalized FIA Race Control messages ordered oldest -> newest. */
export function buildLiveRaceControlList(state) {
  const list = asList(state?.RaceControlMessages?.Messages);
  return list
    .filter((m) => m && m.Message)
    .map((m, idx) => ({
      id: `${m.Utc || idx}-${idx}`,
      utc: m.Utc || '',
      timeMs: parseUtcMs(m.Utc),
      lap: m.Lap ?? null,
      category: m.Category || 'Notice',
      flag: m.Flag || '',
      num: m.RacingNumber ? String(m.RacingNumber) : '',
      message: String(m.Message).trim(),
      color: raceControlTone(m),
    }));
}

/** Extract normalized F1 Team Radio captures with direct MP3 URLs ordered oldest -> newest. */
export function buildLiveTeamRadioList(state, rows = []) {
  const rawPath = String(state?.SessionInfo?.Path || '').replace(/^\/+|\/+$/g, '');
  const baseUrl = rawPath ? `https://livetiming.formula1.com/static/${rawPath}/` : '';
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
        timeMs: parseUtcMs(c.Utc),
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
