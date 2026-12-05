// ==============================
//  LiveScreen — Full-Screen Horizontal Live Map + SignalR Timing Tower
// ==============================
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import * as ScreenOrientation from 'expo-screen-orientation';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConstructorMark } from '../components/CountryFlag';
import { GlassCard, PillButton, StatusState } from '../components/Primitives';
import { RenderedCar, TrackMapCanvas } from '../components/TrackMapCanvas';
import { useCircuits } from '../context/CircuitsContext';
import { useConfig } from '../context/ConfigContext';
import { useLiveTiming } from '../hooks/useLiveTiming';
import { COLORS, COMPOUNDS, RADIUS, SPACING } from '../theme/tokens';
import type { LiveCell, LiveDriverRow, TelemetrySample } from '../types/apex';
import { api } from '../utils/api';
import {
  buildLiveRaceControlList,
  buildLiveRows,
  buildLiveTeamRadioList,
  isLivePracticeSession,
  isLiveSessionActive,
  isLiveSessionEnded,
  matchLiveCircuit,
  parseGapSeconds,
  parseLapTimeSeconds,
  segmentTone,
} from '../utils/live';
import { sampleTelemetryAtProgress } from '../utils/telemetry';

const TRACK_FLAGS: Record<string, { label: string; color: string }> = {
  '1': { label: 'Green Flag', color: '#00ffa3' },
  '2': { label: 'Yellow Flag', color: '#f2c94c' },
  '4': { label: 'Safety Car', color: '#ff9f1a' },
  '5': { label: 'Red Flag', color: '#ff4d4f' },
  '6': { label: 'VSC', color: '#ff9f1a' },
  '7': { label: 'VSC Ending', color: '#ff9f1a' },
};

const WIND_COMPASS = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
];

function windCardinal(deg: unknown): string {
  const n = Number(deg);
  if (!Number.isFinite(n)) return '';
  return WIND_COMPASS[Math.round((((n % 360) + 360) % 360) / 22.5) % 16];
}

function CellValue({ cell, dim = false }: { cell?: LiveCell; dim?: boolean }) {
  if (!cell) return <Text style={styles.cellDim}>–</Text>;
  const color = cell.overall ? COLORS.purple : cell.pb ? COLORS.green : dim ? COLORS.text2 : COLORS.text;
  return (
    <Text style={[styles.cellText, { color }]} numberOfLines={1}>
      {cell.v}
    </Text>
  );
}

const SEG_COLORS = {
  purple: COLORS.purple,
  green: COLORS.green,
  yellow: COLORS.amber,
  pit: COLORS.blue,
  idle: 'rgba(255,255,255,0.14)',
};

const wrap01 = (v: number) => ((v % 1) + 1) % 1;

function shortestArcDelta(from: number, to: number): number {
  let d = to - from;
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return d;
}

function extractSegmentProgress(row: LiveDriverRow) {
  const sectors = row.sectors || [];
  let totalSegs = 0;
  let lastGlobal = -1;
  let activeSecIdx = -1;
  let activeSegIdx = -1;
  let activeSecLen = 1;

  for (let sIdx = 0; sIdx < sectors.length; sIdx += 1) {
    const segs = sectors[sIdx]?.segments || [];
    const len = segs.length || 0;
    let lastInThisSec = -1;
    for (let i = 0; i < len; i += 1) {
      const code = Number(segs[i]) || 0;
      if (code > 0 && code !== 2064) lastInThisSec = i;
    }
    if (lastInThisSec >= 0) {
      activeSecIdx = sIdx;
      activeSegIdx = lastInThisSec;
      activeSecLen = Math.max(1, len);
      lastGlobal = totalSegs + lastInThisSec;
      if (lastInThisSec < len - 1) {
        for (let rem = sIdx; rem < sectors.length; rem += 1) {
          totalSegs += (sectors[rem]?.segments || []).length;
        }
        break;
      }
    }
    totalSegs += len;
  }

  const total = totalSegs || 26;
  const allActive =
    activeSecIdx === Math.max(0, sectors.length - 1) && activeSegIdx === activeSecLen - 1;

  let segStart = 0;
  let segEnd = 0.04;
  let frac: number | null = null;
  if (activeSecIdx >= 0) {
    const secCount = Math.max(1, sectors.length || 3);
    const secBase = activeSecIdx / secCount;
    const secSpan = 1 / secCount;
    segStart = secBase + (activeSegIdx / activeSecLen) * secSpan;
    segEnd = secBase + (Math.min(activeSecLen, activeSegIdx + 0.96) / activeSecLen) * secSpan;
    frac = secBase + ((activeSegIdx + 0.35) / activeSecLen) * secSpan;
  }

  return {
    total,
    lastActive: lastGlobal,
    allActive,
    segStart,
    segEnd,
    frac,
  };
}

interface LiveCarSim {
  renderP: number;
  targetP: number;
  lastSeg: number;
  wasInPit: boolean;
  segWindow: ReturnType<typeof extractSegmentProgress>;
}

export function LiveScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const isFocused = useIsFocused();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const navigation = useNavigation<any>();
  const { serverOrigin } = useConfig();
  const { circuits, bySlug } = useCircuits();
  const { state, conn, feedStatus, reconnect } = useLiveTiming();

  const [tab, setTab] = useState<'lap' | 'sector' | 'tire' | 'quali' | 'control'>('lap');
  const [reconnecting, setReconnecting] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [towerCollapsed, setTowerCollapsed] = useState(false);
  const [followCam, setFollowCam] = useState(false);
  const [focusedNum, setFocusedNum] = useState<string | null>(null);
  const [trackSamples, setTrackSamples] = useState<TelemetrySample[] | null>(null);
  const [tick, setTick] = useState(0);

  const rows = useMemo(() => buildLiveRows(state), [state]);
  const info = state?.SessionInfo;
  const liveCircuit = useMemo(() => matchLiveCircuit(info, circuits), [info, circuits]);
  const activeCircuit = useMemo(
    () =>
      liveCircuit ||
      bySlug.get('silverstone') ||
      bySlug.get('monza') ||
      circuits[0] ||
      null,
    [liveCircuit, bySlug, circuits]
  );

  const lap = state?.LapCount;
  const clock = state?.ExtrapolatedClock;
  const track = TRACK_FLAGS[String(state?.TrackStatus?.Status)] || null;
  const w = state?.WeatherData;
  const isEnded = isLiveSessionEnded(state);
  const isPracticeSession = isLivePracticeSession(state);
  const isLiveActive = isLiveSessionActive(state) && !isPracticeSession;
  const sessState = state?.SessionStatus?.Status || info?.SessionStatus || '';
  const sessionLabelLower = String(info?.Type || info?.Name || '').toLowerCase();
  const isTimedSession =
    sessionLabelLower.includes('practice') ||
    sessionLabelLower.includes('qualifying') ||
    sessionLabelLower.includes('shootout');
  const hasCarsMoving =
    !isEnded &&
    (sessState === 'Started' ||
      sessState === 'Resumed' ||
      rows.some((r) => r.laps > 0 || Boolean(r.best?.v) || Boolean(r.last?.v)));

  const estLapSec = useMemo(() => {
    const candidates: number[] = [];
    for (const r of rows) {
      const b = parseLapTimeSeconds(r.best?.v);
      const l = parseLapTimeSeconds(r.last?.v);
      if (b) candidates.push(b);
      else if (l) candidates.push(l);
    }
    if (candidates.length) {
      candidates.sort((a, b) => a - b);
      return Math.max(45, Math.min(160, candidates[Math.floor(candidates.length / 2)] * 1.03));
    }
    return 90;
  }, [rows]);

  const liveSimRef = useRef<{
    cars: Map<string, LiveCarSim>;
    rows: LiveDriverRow[];
    estLapSec: number;
    hasCarsMoving: boolean;
    isTimedSession: boolean;
    isEnded: boolean;
  }>({
    cars: new Map(),
    rows: [],
    estLapSec: 90,
    hasCarsMoving: false,
    isTimedSession: false,
    isEnded: false,
  });
  liveSimRef.current.rows = rows;
  liveSimRef.current.estLapSec = estLapSec;
  liveSimRef.current.hasCarsMoving = hasCarsMoving;
  liveSimRef.current.isTimedSession = isTimedSession;
  liveSimRef.current.isEnded = isEnded;

  // Update per-car segment anchors only when that car's own telemetry segment or pit state changes
  useEffect(() => {
    if (!rows.length || isEnded) return;
    const cars = liveSimRef.current.cars;
    const leader = rows[0];
    const leaderSec = leader ? extractSegmentProgress(leader) : null;
    let leaderP = (leader && cars.get(leader.num)?.targetP) ?? 0.02;

    if (
      !isTimedSession &&
      leader &&
      hasCarsMoving &&
      leaderSec &&
      !leader.inPit &&
      !leader.retired &&
      !leader.stopped
    ) {
      let lc = cars.get(leader.num);
      if (!lc) {
        const initP = leaderSec.frac ?? 0.02;
        lc = {
          renderP: initP,
          targetP: initP,
          lastSeg: leaderSec.lastActive,
          wasInPit: false,
          segWindow: leaderSec,
        };
        cars.set(leader.num, lc);
      } else {
        lc.segWindow = leaderSec;
        if (leaderSec.lastActive !== lc.lastSeg && leaderSec.lastActive >= 0) {
          lc.lastSeg = leaderSec.lastActive;
          const segEntry = (leaderSec.lastActive + 0.2) / leaderSec.total;
          if (Math.abs(shortestArcDelta(lc.targetP, segEntry)) > 0.07) {
            lc.targetP = segEntry;
          }
        }
      }
      leaderP = lc.targetP;
    }

    rows.forEach((r, idx) => {
      const c = cars.get(r.num);
      const seg = extractSegmentProgress(r);
      if (!c) {
        let initP: number;
        if (!hasCarsMoving) {
          initP = wrap01(0.996 - idx * 0.0034);
        } else if (r.inPit) {
          initP = 0.992;
        } else if (isTimedSession) {
          initP = seg.frac ?? (r.pitOut ? 0.02 : 0.992);
        } else {
          const gapSec = parseGapSeconds(r.gap);
          initP =
            gapSec != null
              ? wrap01(leaderP - gapSec / estLapSec)
              : seg.frac ?? wrap01(leaderP - idx * 0.032);
        }
        cars.set(r.num, {
          renderP: initP,
          targetP: initP,
          lastSeg: seg.lastActive,
          wasInPit: Boolean(r.inPit),
          segWindow: seg,
        });
        return;
      }

      c.segWindow = seg;
      if (!hasCarsMoving) {
        c.targetP = wrap01(0.996 - idx * 0.0034);
        c.wasInPit = Boolean(r.inPit);
        return;
      }
      if (r.retired || r.stopped) {
        c.targetP = c.renderP;
        return;
      }
      if (r.inPit) {
        c.targetP = 0.992;
        c.wasInPit = true;
        c.lastSeg = -1;
        return;
      }
      if (c.wasInPit) {
        c.wasInPit = false;
        c.lastSeg = seg.lastActive;
        c.targetP = seg.frac ?? 0.015;
        return;
      }

      if (isTimedSession) {
        if (seg.lastActive >= 0 && seg.lastActive !== c.lastSeg) {
          c.lastSeg = seg.lastActive;
          const dAheadOfTarget = shortestArcDelta(c.targetP, seg.segStart);
          if (dAheadOfTarget > 0.015 && dAheadOfTarget < 0.35) {
            c.targetP = wrap01(c.targetP + dAheadOfTarget * 0.65);
          } else if (Math.abs(dAheadOfTarget) >= 0.35 && seg.frac != null) {
            c.targetP = seg.frac;
          }
        }
      } else {
        let targetP: number;
        if (idx === 0) {
          targetP = leaderP;
        } else {
          const gapSec = parseGapSeconds(r.gap);
          if (gapSec != null) {
            targetP = wrap01(leaderP - gapSec / estLapSec);
            if (seg.lastActive >= 0 && !seg.allActive && seg.frac != null) {
              if (Math.abs(shortestArcDelta(targetP, seg.frac)) > 0.14) targetP = seg.frac;
            }
          } else if (seg.frac != null && !seg.allActive) {
            targetP = wrap01(seg.frac - idx * 0.004);
          } else {
            targetP = wrap01(leaderP - idx * 0.032);
          }
        }
        const delta = shortestArcDelta(c.targetP, targetP);
        if (delta > 0.02 || Math.abs(delta) > 0.25) {
          c.targetP = wrap01(c.targetP + delta * 0.5);
        }
      }
    });
  }, [rows, hasCarsMoving, isEnded, estLapSec, isTimedSession]);

  const raceControl = useMemo(
    () => buildLiveRaceControlList(state).slice().reverse().slice(0, 30),
    [state]
  );
  const radioList = useMemo(
    () => buildLiveTeamRadioList(state, rows).slice().reverse().slice(0, 20),
    [state, rows]
  );

  // Fetch aligned track profile curve whenever active circuit changes
  useEffect(() => {
    if (!activeCircuit) return undefined;
    let cancelled = false;
    api
      .loadCircuitTrackProfile(serverOrigin, activeCircuit.id)
      .then((res) => {
        if (!cancelled && res.trackSamples?.length) {
          setTrackSamples(res.trackSamples);
        }
      })
      .catch(() => {
        if (!cancelled) setTrackSamples(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeCircuit, serverOrigin]);

  // Smooth ~30fps live dead-reckoning animation tick
  useEffect(() => {
    if (!rows.length || isEnded) return undefined;
    let lastTs = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(0.15, (now - lastTs) / 1000);
      lastTs = now;
      const sim = liveSimRef.current;
      for (const r of sim.rows) {
        if (r.retired || r.stopped) continue;
        const car = sim.cars.get(r.num);
        if (!car) continue;
        const onTrack =
          sim.hasCarsMoving && !r.inPit && (!sim.isTimedSession || car.lastSeg >= 0 || r.pitOut);
        if (onTrack) {
          let speedScale = 1;
          const sw = car.segWindow;
          if (sw && sw.lastActive >= 0 && !sw.allActive) {
            const ahead = shortestArcDelta(sw.segEnd, car.targetP);
            const behind = shortestArcDelta(car.targetP, sw.segStart);
            if (ahead > 0 && ahead < 0.35) {
              const fade = Math.min(1, ahead / 0.04);
              speedScale = Math.max(0.06, 1 - fade * 0.94);
            } else if (behind > 0.01 && behind < 0.25) {
              speedScale = Math.min(1.85, 1 + behind * 12);
            }
          }
          car.targetP = wrap01(car.targetP + (dt / sim.estLapSec) * speedScale);
        }
        const arc = shortestArcDelta(car.renderP, car.targetP);
        if (onTrack && arc <= 0 && arc > -0.3) {
          car.renderP = wrap01(car.renderP + (dt / sim.estLapSec) * 0.12);
        } else {
          car.renderP = wrap01(car.renderP + arc * Math.min(1, dt * (sim.hasCarsMoving ? 3.8 : 8)));
        }
      }
      setTick((t) => (t + 1) % 100000);
    }, 33);
    return () => clearInterval(id);
  }, [rows.length, isEnded]);

  // Default focused driver to P1
  useEffect(() => {
    if (rows.length && (!focusedNum || !rows.some((r) => r.num === focusedNum))) {
      setFocusedNum(rows[0].num);
    }
  }, [rows, focusedNum]);

  const closeFullscreen = () => {
    setFullscreen(false);
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
  };

  // Close fullscreen if user navigates away from the Live tab
  useEffect(() => {
    if (!isFocused && fullscreen) {
      closeFullscreen();
    }
  }, [isFocused, fullscreen]);

  // Lock screen orientation to horizontal LANDSCAPE while Full-Screen Live is active,
  // and explicitly restore PORTRAIT_UP when exiting back to vertical
  useEffect(() => {
    if (fullscreen) {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
    } else {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    }
    return () => {
      if (fullscreen) {
        ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
      }
    };
  }, [fullscreen]);

  const liveCars = useMemo<RenderedCar[]>(() => {
    if (!rows.length || !trackSamples?.length || isEnded) return [];
    void tick;
    const cars = liveSimRef.current.cars;
    return rows
      .filter((r) => !r.retired && !r.stopped)
      .map((r) => {
        const sim = cars.get(r.num);
        const p = sim ? sim.renderP : 0.992;
        const sample = sampleTelemetryAtProgress(trackSamples, p) || trackSamples[0];
        return {
          driverNumber: r.num,
          acronym: r.tla,
          color: r.color,
          sample,
          rank: r.pos,
          inPit: r.inPit,
          retired: r.retired || r.ko,
        };
      });
  }, [rows, trackSamples, isEnded, tick]);

  const focusedRow: LiveDriverRow | null = useMemo(
    () => rows.find((r) => r.num === focusedNum) || rows[0] || null,
    [rows, focusedNum]
  );

  const handleReconnect = async () => {
    setReconnecting(true);
    try {
      await reconnect();
    } catch {
      /* ignore */
    } finally {
      setTimeout(() => setReconnecting(false), 1200);
    }
  };

  const renderTowerRows = (compact = false) =>
    rows.length === 0 ? (
      <StatusState
        emptyText="No active F1 live session streaming right now. Switch circuit or inspect historical replays in Explore."
      />
    ) : (
      <GlassCard style={[styles.tableCard, compact && styles.tableCardCompact]}>
        {rows.map((r) => {
          const comp = r.compound ? COMPOUNDS[r.compound] : null;
          const isFocused = r.num === focusedRow?.num;
          const statusText = r.ko
            ? 'KO'
            : r.retired
              ? 'OUT'
              : r.stopped
                ? 'STOP'
                : r.inPit
                  ? 'PIT'
                  : r.pitOut
                    ? 'OUT PIT'
                    : null;

          return (
            <Pressable
              key={r.num}
              onPress={() => setFocusedNum(r.num)}
              style={[
                styles.row,
                compact && styles.rowCompact,
                isFocused && styles.rowFocused,
                (r.ko || r.retired) && { opacity: 0.48 },
              ]}
            >
              <Text style={[styles.posNum, compact && { width: 18, fontSize: 11 }]}>{r.pos}</Text>
              <View style={[styles.teamStripe, { backgroundColor: r.color }]} />

              <View style={styles.driverCol}>
                <View style={styles.tlaRow}>
                  <Text style={[styles.driverTla, compact && { fontSize: 12 }]}>{r.tla}</Text>
                  {statusText && <Text style={styles.statusTag}>{statusText}</Text>}
                </View>
                {!compact && (
                  <Text style={styles.teamSub} numberOfLines={1}>
                    {r.teamName}
                  </Text>
                )}
              </View>

              {compact ? (
                <View style={styles.compactRight}>
                  {comp && (
                    <View style={[styles.tyreMini, { borderColor: comp.color }]}>
                      <Text style={[styles.tyreMiniText, { color: comp.color }]}>{comp.code}</Text>
                    </View>
                  )}
                  <Text style={styles.compactGap} numberOfLines={1}>
                    {r.interval || r.gap || r.last?.v || 'LEAD'}
                  </Text>
                </View>
              ) : (
                <>
                  {tab === 'lap' && (
                    <View style={styles.metricsRight}>
                      <View style={styles.metricCol}>
                        <Text style={styles.metricTiny}>{r.interval || r.gap || 'LEADER'}</Text>
                        <CellValue cell={r.last} />
                      </View>
                      <View style={styles.metricCol}>
                        <Text style={styles.metricTiny}>BEST</Text>
                        <CellValue cell={r.best} dim />
                      </View>
                    </View>
                  )}

                  {tab === 'sector' && (
                    <View style={styles.sectorsCol}>
                      {r.sectors.map((sec, sIdx) => (
                        <View key={sIdx} style={styles.secBox}>
                          <View style={styles.segRow}>
                            {(sec.segments.length ? sec.segments.slice(0, 6) : [0, 0, 0, 0]).map(
                              (code, i) => (
                                <View
                                  key={i}
                                  style={[
                                    styles.segBar,
                                    { backgroundColor: SEG_COLORS[segmentTone(code)] },
                                  ]}
                                />
                              )
                            )}
                          </View>
                          <CellValue cell={sec.cell} dim />
                        </View>
                      ))}
                    </View>
                  )}

                  {tab === 'tire' && (
                    <View style={styles.tireRight}>
                      {comp ? (
                        <View style={[styles.tyreBadge, { borderColor: comp.color }]}>
                          <Text style={[styles.tyreText, { color: comp.color }]}>{comp.code}</Text>
                        </View>
                      ) : (
                        <Text style={styles.cellDim}>–</Text>
                      )}
                      <View style={styles.metricCol}>
                        <Text style={styles.cellText}>{r.stintLaps} L</Text>
                        <Text style={styles.metricTiny}>{r.pitStops} stops</Text>
                      </View>
                    </View>
                  )}

                  {tab === 'quali' && (
                    <View style={styles.qualiCols}>
                      {r.qualiSplits.map((qVal, qi) => (
                        <Text key={qi} style={styles.qualiVal}>
                          {qVal || '–'}
                        </Text>
                      ))}
                    </View>
                  )}
                </>
              )}
            </Pressable>
          );
        })}
      </GlassCard>
    );

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {/* Top Broadcast Header */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <View style={styles.statusRow}>
            <View
              style={[
                styles.connDot,
                {
                  backgroundColor:
                    conn === 'open' ? COLORS.green : conn === 'connecting' ? COLORS.amber : COLORS.red,
                },
              ]}
            />
            <Text style={styles.eyebrow}>
              LIVE TIMING · {conn.toUpperCase()} · {feedStatus.toUpperCase()}
            </Text>
          </View>
          <Text style={styles.title} numberOfLines={1}>
            {info?.Meeting?.Name || activeCircuit?.location || 'F1 Live Timing Tower'}
          </Text>
          {info?.Name && (
            <Text style={styles.subTitle}>
              {info.Name}
              {lap?.CurrentLap ? ` · Lap ${lap.CurrentLap}/${lap.TotalLaps || '?'}` : ''}
              {clock?.Remaining ? ` · ${clock.Remaining}` : ''}
            </Text>
          )}
        </View>

        <View style={styles.headActions}>
          <Pressable onPress={handleReconnect} disabled={reconnecting} style={styles.iconBtn}>
            <Ionicons
              name="refresh"
              size={16}
              color={reconnecting ? COLORS.text4 : COLORS.accent}
            />
          </Pressable>
          {!isPracticeSession && (
            <Pressable onPress={() => setFullscreen(true)} style={styles.mapBtn}>
              <Ionicons name="expand-outline" size={14} color={COLORS.onAccent} />
              <Text style={styles.mapBtnText}>Full Screen</Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* Flag & Weather Telemetry Bar */}
      {(track || w) && (
        <View style={styles.telemetryBar}>
          {track && (
            <View style={[styles.flagPill, { borderColor: track.color }]}>
              <View style={[styles.flagDot, { backgroundColor: track.color }]} />
              <Text style={[styles.flagText, { color: track.color }]}>
                {isEnded ? 'Session Ended' : track.label}
              </Text>
            </View>
          )}
          {w && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.weatherRow}
            >
              <Text style={styles.weatherItem}>Track {w.TrackTemp ?? '—'}°C</Text>
              <Text style={styles.weatherItem}>Air {w.AirTemp ?? '—'}°C</Text>
              <Text style={styles.weatherItem}>Hum {w.Humidity ?? '—'}%</Text>
              <Text style={styles.weatherItem}>
                Wind {w.WindSpeed ?? '—'} m/s {windCardinal(w.WindDirection)}
              </Text>
            </ScrollView>
          )}
        </View>
      )}

      {/* Mode Tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabBar}
        contentContainerStyle={styles.tabContent}
      >
        <PillButton label="Lap" active={tab === 'lap'} onPress={() => setTab('lap')} />
        <PillButton label="Sectors" active={tab === 'sector'} onPress={() => setTab('sector')} />
        <PillButton label="Tires" active={tab === 'tire'} onPress={() => setTab('tire')} />
        <PillButton label="Quali" active={tab === 'quali'} onPress={() => setTab('quali')} />
        <PillButton
          label={`Control (${raceControl.length})`}
          active={tab === 'control'}
          onPress={() => setTab('control')}
        />
      </ScrollView>

      {/* Responsive Split: Side-by-Side Horizontal when Landscape (Quali/Race), Timing Tower in Practice */}
      {isLandscape && !isPracticeSession ? (
        <View style={styles.landscapeSplit}>
          <ScrollView style={styles.landscapeLeft} contentContainerStyle={{ padding: 10, gap: 8 }}>
            {tab === 'control' ? (
              <>
                {raceControl.map((m) => (
                  <GlassCard key={m.id} style={[styles.rcCard, { borderLeftColor: m.color }]}>
                    <Text style={[styles.rcFlag, { color: m.color }]}>{m.flag || m.category}</Text>
                    <Text style={styles.rcMsg}>{m.message}</Text>
                  </GlassCard>
                ))}
              </>
            ) : (
              renderTowerRows(true)
            )}
          </ScrollView>

          <View style={styles.landscapeRight}>
            <TrackMapCanvas
              circuit={activeCircuit}
              cars={liveCars}
              focusedDriverNumber={focusedRow?.num}
              onSelectDriver={(num) => setFocusedNum(String(num))}
              followCam={followCam}
              flexFill
              liveMode
              topRightExtra={
                <Pressable onPress={() => setFullscreen(true)} style={styles.fsCircleBtn}>
                  <Ionicons name="expand-outline" size={15} color={COLORS.onAccent} />
                </Pressable>
              }
            />
          </View>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          {/* Live Track Map Hero with Horizontal Fullscreen Launcher (Qualifying & Race only) */}
          {!isPracticeSession && (
            <TrackMapCanvas
              circuit={activeCircuit}
              cars={liveCars}
              focusedDriverNumber={focusedRow?.num}
              onSelectDriver={(num) => setFocusedNum(String(num))}
              followCam={followCam}
              height={220}
              liveMode
              topRightExtra={
                <Pressable onPress={() => setFullscreen(true)} style={styles.fsCircleBtn}>
                  <Ionicons name="expand-outline" size={15} color={COLORS.onAccent} />
                </Pressable>
              }
            />
          )}

          {tab === 'control' ? (
            <>
              <Text style={styles.sectionTitle}>RACE CONTROL MESSAGES</Text>
              {raceControl.length === 0 ? (
                <StatusState emptyText="No race control messages recorded in current state." />
              ) : (
                raceControl.map((m) => (
                  <GlassCard key={m.id} style={[styles.rcCard, { borderLeftColor: m.color }]}>
                    <View style={styles.rcHead}>
                      <Text style={[styles.rcFlag, { color: m.color }]}>{m.flag || m.category}</Text>
                      {m.lap ? <Text style={styles.rcLap}>LAP {m.lap}</Text> : null}
                    </View>
                    <Text style={styles.rcMsg}>{m.message}</Text>
                  </GlassCard>
                ))
              )}

              <Text style={[styles.sectionTitle, { marginTop: 10 }]}>
                TEAM RADIO ({radioList.length})
              </Text>
              {radioList.length === 0 ? (
                <StatusState emptyText="No team radio captures available." />
              ) : (
                radioList.map((r) => (
                  <GlassCard key={r.id} style={styles.radioRow}>
                    <ConstructorMark
                      constructorId={r.constructorId}
                      constructorName={r.teamName}
                      teamColor={r.color}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.radioDriver}>
                        {r.tla} · {r.lastName}
                      </Text>
                      <Text style={styles.radioTime}>{r.utc}</Text>
                    </View>
                    {r.audioUrl ? (
                      <Pressable
                        onPress={() => void Linking.openURL(r.audioUrl)}
                        style={styles.playRadioBtn}
                      >
                        <Ionicons name="volume-high" size={16} color={COLORS.onAccent} />
                        <Text style={styles.playRadioText}>Listen</Text>
                      </Pressable>
                    ) : null}
                  </GlassCard>
                ))
              )}
            </>
          ) : (
            renderTowerRows(false)
          )}
        </ScrollView>
      )}

      {/* True Full-Screen Horizontal Broadcast Modal (Landscape + Map + Horizontal Strip) */}
      <Modal
        visible={fullscreen}
        animationType="fade"
        supportedOrientations={['landscape', 'landscape-left', 'landscape-right', 'portrait']}
        onRequestClose={closeFullscreen}
      >
        <View
          style={[
            styles.fsRoot,
            {
              paddingLeft: Math.max(insets.left, 8),
              paddingRight: Math.max(insets.right, 8),
              paddingBottom: Math.max(insets.bottom, 6),
              paddingTop: Math.max(insets.top, 6),
            },
          ]}
        >
          {/* Left Compact Collapsible Broadcast Tower */}
          {!towerCollapsed && (
            <View style={styles.fsSidebar}>
              <View style={styles.fsSidebarHead}>
                <View style={styles.fsLivePill}>
                  <View
                    style={[
                      styles.connDot,
                      { backgroundColor: isLiveActive ? COLORS.red : COLORS.green },
                    ]}
                  />
                  <Text style={styles.fsLiveText}>
                    {isLiveActive ? 'LIVE' : 'STANDBY'}
                    {lap?.CurrentLap ? ` · L${lap.CurrentLap}` : ''}
                  </Text>
                </View>
                <Pressable onPress={() => setTowerCollapsed(true)} style={styles.fsCollapseBtn}>
                  <Ionicons name="chevron-back" size={16} color={COLORS.textSoft} />
                </Pressable>
              </View>

              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 2 }}>
                {rows.length === 0 ? (
                  <Text style={styles.fsEmptyText}>
                    Waiting for session timing stream…
                  </Text>
                ) : (
                  rows.map((r) => {
                    const active = r.num === focusedRow?.num;
                    const comp = r.compound ? COMPOUNDS[r.compound] : null;
                    return (
                      <Pressable
                        key={r.num}
                        onPress={() => setFocusedNum(r.num)}
                        style={[styles.fsRow, active && styles.fsRowActive]}
                      >
                        <Text style={styles.fsPos}>{r.pos}</Text>
                        <View style={[styles.fsStripe, { backgroundColor: r.color }]} />
                        <Text style={styles.fsTla}>{r.tla}</Text>
                        {comp && (
                          <Text style={[styles.fsTyre, { color: comp.color }]}>{comp.code}</Text>
                        )}
                        <Text style={styles.fsGap} numberOfLines={1}>
                          {r.inPit
                            ? 'PIT'
                            : r.retired
                              ? 'OUT'
                              : r.interval || r.gap || r.last?.v || 'LEAD'}
                        </Text>
                      </Pressable>
                    );
                  })
                )}
              </ScrollView>
            </View>
          )}

          {/* Main Full-Screen Map & Horizontal Floating Telemetry Bars */}
          <View style={styles.fsMapStage}>
            <TrackMapCanvas
              circuit={activeCircuit}
              cars={liveCars}
              focusedDriverNumber={focusedRow?.num}
              onSelectDriver={(num) => setFocusedNum(String(num))}
              followCam={followCam}
              flexFill
              liveMode
              topRightExtra={
                <View style={styles.fsTopControls}>
                  {towerCollapsed && (
                    <Pressable
                      onPress={() => setTowerCollapsed(false)}
                      style={styles.fsPillBtn}
                    >
                      <Ionicons name="list" size={14} color={COLORS.text} />
                      <Text style={styles.fsPillText}>Tower</Text>
                    </Pressable>
                  )}
                  <Pressable
                    onPress={() => setFollowCam((f) => !f)}
                    style={[styles.fsPillBtn, followCam && styles.fsPillBtnActive]}
                  >
                    <Ionicons
                      name="locate-outline"
                      size={14}
                      color={followCam ? COLORS.onAccent : COLORS.text}
                    />
                    <Text style={[styles.fsPillText, followCam && { color: COLORS.onAccent }]}>
                      Follow
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      closeFullscreen();
                      navigation.navigate('ExploreTab', { slug: activeCircuit?.slug });
                    }}
                    style={styles.fsPillBtn}
                  >
                    <Text style={styles.fsPillText}>Replays</Text>
                  </Pressable>
                  <Pressable onPress={closeFullscreen} style={styles.fsExitBtn}>
                    <Ionicons name="contract-outline" size={16} color={COLORS.onAccent} />
                    <Text style={styles.fsExitText}>Exit</Text>
                  </Pressable>
                </View>
              }
            />

            {/* Floating Bottom Horizontal Telemetry HUD Bar */}
            <View style={styles.fsBottomBar}>
              {track && (
                <View style={[styles.flagPill, { borderColor: track.color }]}>
                  <View style={[styles.flagDot, { backgroundColor: track.color }]} />
                  <Text style={[styles.flagText, { color: track.color }]}>{track.label}</Text>
                </View>
              )}

              {focusedRow ? (
                <View style={styles.fsDriverHud}>
                  <View style={[styles.fsStripe, { backgroundColor: focusedRow.color, height: 18 }]} />
                  <Text style={styles.fsHudTla}>
                    P{focusedRow.pos} {focusedRow.tla}
                  </Text>
                  <Text style={styles.fsHudStat}>
                    {focusedRow.speeds?.st?.v || focusedRow.speeds?.fl?.v || '—'} km/h
                  </Text>
                  <Text style={styles.fsHudTime}>
                    LAST {focusedRow.last?.v || '—'} · BEST {focusedRow.best?.v || '—'}
                  </Text>
                  <View style={styles.fsMiniSecs}>
                    {focusedRow.sectors.map((sec, sIdx) => (
                      <View key={sIdx} style={styles.segRow}>
                        {(sec.segments.length ? sec.segments.slice(0, 4) : [0, 0, 0]).map(
                          (code, i) => (
                            <View
                              key={i}
                              style={[
                                styles.segBar,
                                { backgroundColor: SEG_COLORS[segmentTone(code)] },
                              ]}
                            />
                          )
                        )}
                      </View>
                    ))}
                  </View>
                </View>
              ) : (
                <Text style={styles.fsMeetingLabel} numberOfLines={1}>
                  {info?.Meeting?.Name || activeCircuit?.location || 'Apex F1 Live'} ·{' '}
                  {activeCircuit?.name || ''}
                </Text>
              )}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  connDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  eyebrow: {
    color: COLORS.text3,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  title: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: '800',
    marginTop: 1,
  },
  subTitle: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: '700',
  },
  headActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.fill,
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.accent,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  mapBtnText: {
    color: COLORS.onAccent,
    fontSize: 12,
    fontWeight: '800',
  },
  fsCircleBtn: {
    width: 30,
    height: 30,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  telemetryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
    backgroundColor: COLORS.panelSolid,
  },
  flagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  flagDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  flagText: {
    fontSize: 11,
    fontWeight: '800',
  },
  weatherRow: {
    gap: 12,
    alignItems: 'center',
  },
  weatherItem: {
    color: COLORS.text2,
    fontSize: 11,
    fontWeight: '600',
  },
  tabBar: {
    maxHeight: 46,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  tabContent: {
    paddingHorizontal: SPACING.md,
    gap: 6,
    alignItems: 'center',
  },
  body: {
    padding: SPACING.md,
    gap: SPACING.sm,
    paddingBottom: 28,
  },
  landscapeSplit: {
    flex: 1,
    flexDirection: 'row',
  },
  landscapeLeft: {
    width: 260,
    borderRightWidth: 1,
    borderRightColor: COLORS.line,
  },
  landscapeRight: {
    flex: 1,
  },
  tableCard: {
    padding: 0,
    overflow: 'hidden',
  },
  tableCardCompact: {
    borderRadius: RADIUS.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
    gap: 8,
  },
  rowCompact: {
    paddingHorizontal: 8,
    paddingVertical: 7,
    gap: 6,
  },
  rowFocused: {
    backgroundColor: COLORS.accentSoft,
  },
  posNum: {
    width: 22,
    color: COLORS.text2,
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  teamStripe: {
    width: 3,
    height: 24,
    borderRadius: 2,
  },
  driverCol: {
    flex: 1,
  },
  tlaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  driverTla: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '800',
  },
  statusTag: {
    color: COLORS.amber,
    fontSize: 9,
    fontWeight: '800',
    backgroundColor: COLORS.amberSoft,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
  },
  teamSub: {
    color: COLORS.text3,
    fontSize: 10,
  },
  compactRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tyreMini: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tyreMiniText: {
    fontSize: 8,
    fontWeight: '900',
  },
  compactGap: {
    color: COLORS.textSoft,
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    minWidth: 46,
    textAlign: 'right',
  },
  metricsRight: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  metricCol: {
    alignItems: 'flex-end',
    minWidth: 58,
  },
  metricTiny: {
    color: COLORS.text4,
    fontSize: 9,
    fontWeight: '700',
  },
  cellText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  cellDim: {
    color: COLORS.text4,
    fontSize: 12,
  },
  sectorsCol: {
    flexDirection: 'row',
    gap: 6,
  },
  secBox: {
    alignItems: 'center',
    minWidth: 46,
    gap: 3,
  },
  segRow: {
    flexDirection: 'row',
    gap: 2,
  },
  segBar: {
    width: 5,
    height: 4,
    borderRadius: 1,
  },
  tireRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  tyreBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tyreText: {
    fontSize: 11,
    fontWeight: '900',
  },
  qualiCols: {
    flexDirection: 'row',
    gap: 8,
  },
  qualiVal: {
    color: COLORS.textSoft,
    fontSize: 10,
    fontVariant: ['tabular-nums'],
  },
  sectionTitle: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  rcCard: {
    borderLeftWidth: 3,
    gap: 4,
  },
  rcHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  rcFlag: {
    fontSize: 11,
    fontWeight: '800',
  },
  rcLap: {
    color: COLORS.text3,
    fontSize: 10,
    fontWeight: '700',
  },
  rcMsg: {
    color: COLORS.text,
    fontSize: 12,
    lineHeight: 17,
  },
  radioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  radioDriver: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '800',
  },
  radioTime: {
    color: COLORS.text3,
    fontSize: 11,
  },
  playRadioBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.accent,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  playRadioText: {
    color: COLORS.onAccent,
    fontSize: 11,
    fontWeight: '800',
  },
  // Full-Screen Horizontal Live Broadcast Modal
  fsRoot: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#06090e',
  },
  fsSidebar: {
    width: 218,
    backgroundColor: 'rgba(11, 14, 19, 0.96)',
    borderRightWidth: 1,
    borderRightColor: COLORS.lineStrong,
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 6,
  },
  fsSidebarHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  fsLivePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fsLiveText: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: '800',
  },
  fsCollapseBtn: {
    padding: 4,
    backgroundColor: COLORS.fill,
    borderRadius: 6,
  },
  fsEmptyText: {
    color: COLORS.text3,
    fontSize: 11,
    paddingVertical: 14,
    textAlign: 'center',
  },
  fsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 6,
    paddingVertical: 5,
    borderRadius: 6,
  },
  fsRowActive: {
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentLine,
  },
  fsPos: {
    width: 16,
    color: COLORS.text3,
    fontSize: 10,
    fontWeight: '800',
  },
  fsStripe: {
    width: 3,
    height: 14,
    borderRadius: 2,
  },
  fsTla: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: '900',
    width: 34,
  },
  fsTyre: {
    fontSize: 10,
    fontWeight: '900',
    width: 14,
  },
  fsGap: {
    flex: 1,
    color: COLORS.text2,
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  fsMapStage: {
    flex: 1,
    position: 'relative',
  },
  fsTopControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fsPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(11, 14, 19, 0.9)',
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  fsPillBtnActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  fsPillText: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: '700',
  },
  fsExitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.accent,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  fsExitText: {
    color: COLORS.onAccent,
    fontSize: 11,
    fontWeight: '800',
  },
  fsBottomBar: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 8,
    backgroundColor: 'rgba(11, 14, 19, 0.9)',
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  fsDriverHud: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  fsHudTla: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '900',
  },
  fsHudStat: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '800',
  },
  fsHudTime: {
    color: COLORS.text2,
    fontSize: 11,
    fontWeight: '700',
  },
  fsMiniSecs: {
    flexDirection: 'row',
    gap: 6,
    marginLeft: 'auto',
  },
  fsMeetingLabel: {
    flex: 1,
    color: COLORS.text2,
    fontSize: 12,
    fontWeight: '700',
  },
});
