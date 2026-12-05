// ==============================
//  ExploreScreen — Circuit Explorer, Live Track Overlay & OpenF1 Telemetry Replay
// ==============================
import { Ionicons } from '@expo/vector-icons';
import { useRoute } from '@react-navigation/native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CountryFlag } from '../components/CountryFlag';
import { GlassCard, PillButton, StatusState } from '../components/Primitives';
import { TelemetryReplayPanel } from '../components/TelemetryReplayPanel';
import { RenderedCar, TrackMapCanvas } from '../components/TrackMapCanvas';
import { CircuitSortKey, filterCircuits, useCircuits } from '../context/CircuitsContext';
import { useConfig } from '../context/ConfigContext';
import { useLiveTiming } from '../hooks/useLiveTiming';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';
import type {
  Circuit,
  TelemetryRaceData,
  TelemetrySample,
  TelemetrySession,
} from '../types/apex';
import { api } from '../utils/api';
import {
  buildLiveRows,
  isLivePracticeSession,
  isLiveSessionActive,
  matchLiveCircuit,
  parseGapSeconds,
  parseLapTimeSeconds,
} from '../utils/live';
import {
  sampleRaceAtTime,
  sampleTelemetryAtProgress,
  sampleTelemetryAtTime,
} from '../utils/telemetry';

const FALLBACK_COLORS = [
  '#ccff00',
  '#3671C6',
  '#FF8000',
  '#E8002D',
  '#27F4D2',
  '#229971',
  '#0093CC',
  '#64C4FF',
];

const SORT_LABELS: Record<CircuitSortKey, string> = {
  city: 'City A–Z',
  circuit: 'Circuit A–Z',
  length: 'Length',
  altitude: 'Altitude',
  firstgp: 'First GP',
};

export function ExploreScreen() {
  const insets = useSafeAreaInsets();
  const { serverOrigin } = useConfig();
  const {
    circuits,
    sorted,
    seasons,
    seasonDetails,
    byId,
    bySlug,
    sort,
    setSort,
    loadingLocations,
    locationsError,
    retryAll,
    ensureSeasonLoaded,
  } = useCircuits();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const route = useRoute<any>();
  const routeSlug = route?.params?.slug as string | undefined;
  const routeSessionKey = route?.params?.sessionKey as number | undefined;
  const routeLive = Boolean(route?.params?.live);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedSeason, setSelectedSeason] = useState<'all' | number>('all');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');

  // Telemetry Replay State
  const [sessions, setSessions] = useState<TelemetrySession[]>([]);
  const [sessionsSupported, setSessionsSupported] = useState(false);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [selectedSession, setSelectedSession] = useState<TelemetrySession | null>(null);
  const [replayLoading, setReplayLoading] = useState(false);
  const [replayError, setReplayError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryRaceData | null>(null);

  const [playing, setPlaying] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(5);
  const [followCam, setFollowCam] = useState(false);
  const [focusedDriverNum, setFocusedDriverNum] = useState<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);

  // Live Timing Overlay State
  const { state: liveState } = useLiveTiming();
  const [liveOverlayActive, setLiveOverlayActive] = useState(false);
  const [liveTrackSamples, setLiveTrackSamples] = useState<TelemetrySample[] | null>(null);
  const [liveFocusNum, setLiveFocusNum] = useState<string | null>(null);

  const replayReqTokenRef = useRef(0);

  // Select default or route-linked circuit
  useEffect(() => {
    if (!circuits.length) return;
    if (routeSlug) {
      const hit = bySlug.get(routeSlug) || byId.get(routeSlug);
      if (hit) {
        setSelectedId(hit.id);
        return;
      }
    }
    if (!selectedId) {
      const def =
        bySlug.get('silverstone') ||
        bySlug.get('las-vegas') ||
        bySlug.get('monza') ||
        circuits[0];
      if (def) setSelectedId(def.id);
    }
  }, [circuits, routeSlug, bySlug, byId, selectedId]);

  const selected: Circuit | null = useMemo(
    () => (selectedId ? byId.get(selectedId) || null : null),
    [selectedId, byId]
  );

  // Load season filter details when a year is selected
  useEffect(() => {
    if (typeof selectedSeason === 'number') {
      ensureSeasonLoaded(selectedSeason);
    }
  }, [selectedSeason, ensureSeasonLoaded]);

  const filteredList = useMemo(() => {
    let base = sorted;
    if (typeof selectedSeason === 'number') {
      const det = seasonDetails[selectedSeason];
      if (det?.circuitIds?.length) {
        const allow = new Set(det.circuitIds);
        base = sorted
          .filter((c) => allow.has(c.id))
          .sort(
            (a, b) =>
              (det.roundById[a.id] ?? 999) - (det.roundById[b.id] ?? 999)
          );
      }
    }
    return filterCircuits(base, query);
  }, [sorted, selectedSeason, seasonDetails, query]);

  // Live Circuit Detection
  const liveCircuit = useMemo(
    () => matchLiveCircuit(liveState?.SessionInfo, circuits),
    [liveState?.SessionInfo, circuits]
  );
  const isLiveActive = isLiveSessionActive(liveState) && !isLivePracticeSession(liveState);

  useEffect(() => {
    if (routeLive && isLiveActive && liveCircuit) {
      setSelectedId(liveCircuit.id);
      setLiveOverlayActive(true);
    }
  }, [routeLive, isLiveActive, liveCircuit]);

  useEffect(() => {
    if (!liveOverlayActive || !selected) {
      setLiveTrackSamples(null);
      return;
    }
    let cancelled = false;
    api
      .loadCircuitTrackProfile(serverOrigin, selected.id)
      .then((res) => {
        if (!cancelled && res.trackSamples?.length) {
          setLiveTrackSamples(res.trackSamples);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [liveOverlayActive, selected, serverOrigin]);

  const launchReplay = useCallback(
    async (session: TelemetrySession, circuitObj: Circuit) => {
      const token = ++replayReqTokenRef.current;
      setSelectedSession(session);
      setReplayLoading(true);
      setReplayError(null);
      setLiveOverlayActive(false);

      try {
        const data = await api.loadTelemetryRace(serverOrigin, session.sessionKey, circuitObj.id);
        if (replayReqTokenRef.current !== token) return;
        if (!data.drivers || data.drivers.length === 0) {
          setReplayError('No GPS telemetry recorded for this session yet.');
          setTelemetry(null);
        } else {
          setTelemetry(data);
          setCurrentTime(0);
          setPlaying(true);
          setFocusedDriverNum(data.drivers[0]?.driverNumber ?? null);
        }
      } catch (err) {
        if (replayReqTokenRef.current === token) {
          setReplayError(err instanceof Error ? err.message : 'Unable to load telemetry');
        }
      } finally {
        if (replayReqTokenRef.current === token) {
          setReplayLoading(false);
        }
      }
    },
    [serverOrigin]
  );

  // Load available OpenF1 sessions whenever selected circuit changes
  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    replayReqTokenRef.current += 1;
    setTelemetry(null);
    setReplayError(null);
    setSessions([]);
    setSelectedSession(null);
    setSessionsLoading(true);

    api
      .loadTelemetrySessions(serverOrigin, selected.id)
      .then((res) => {
        if (cancelled) return;
        setSessionsSupported(Boolean(res.supported));
        setSessions(res.sessions || []);
        if (routeSessionKey && res.sessions?.length) {
          const match = res.sessions.find((s) => s.sessionKey === routeSessionKey);
          if (match) {
            void launchReplay(match, selected);
          }
        }
      })
      .catch(() => {
        if (!cancelled) setSessionsSupported(false);
      })
      .finally(() => {
        if (!cancelled) setSessionsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selected, serverOrigin, routeSessionKey, launchReplay]);

  // Playback timer at ~30fps when replay is active
  useEffect(() => {
    if (!telemetry || !playing) return undefined;
    const maxDur = Math.max(telemetry.maxDuration || 1, 1);
    let lastTs = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(0.25, (now - lastTs) / 1000);
      lastTs = now;
      setCurrentTime((prev) => {
        const next = prev + dt * playbackRate;
        if (next >= maxDur) return 0;
        return next;
      });
    }, 33);
    return () => clearInterval(id);
  }, [telemetry, playing, playbackRate]);

  // Sample all driver frames at currentTime
  const isRaceMode = Boolean(
    telemetry &&
      telemetry.mode === 'race' &&
      Array.isArray(telemetry.trackSamples) &&
      telemetry.trackSamples.length > 1
  );

  const replayFrames = useMemo(() => {
    if (!telemetry?.drivers?.length) return [];
    const totalLaps = telemetry.totalLaps || 60;
    const refLapDur = telemetry.refLapDuration || 95;
    return telemetry.drivers
      .map((driver, idx) => {
        const color = driver.teamColor || FALLBACK_COLORS[idx % FALLBACK_COLORS.length];
        const sample = isRaceMode
          ? sampleRaceAtTime(driver, currentTime, telemetry.trackSamples, refLapDur, totalLaps)
          : sampleTelemetryAtTime(driver, currentTime);
        if (!sample) return null;
        return { driver, sample, color };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [telemetry, currentTime, isRaceMode]);

  // Safety car sample if active window
  const safetyCarSample = useMemo(() => {
    if (!telemetry?.safetyCarWindows?.length || !telemetry.trackSamples?.length) return null;
    const win = telemetry.safetyCarWindows.find(
      (w) => currentTime >= w.start && currentTime <= w.end
    );
    if (!win) return null;
    const p = ((currentTime * 0.008) % 1 + 1) % 1;
    return sampleTelemetryAtProgress(telemetry.trackSamples, p);
  }, [telemetry, currentTime]);

  // Live Timing -> RenderedCar list when live overlay is toggled on
  const liveCars = useMemo<RenderedCar[]>(() => {
    if (!liveOverlayActive || !isLiveActive || !liveTrackSamples?.length) return [];
    const rows = buildLiveRows(liveState);
    if (!rows.length) return [];
    const refLap = parseLapTimeSeconds(rows[0]?.bestEver || rows[0]?.last?.v) || 90;
    const phase = (Date.now() / 1000 / refLap) % 1;
    return rows.map((r) => {
      const gapSec = parseGapSeconds(r.gap) ?? (r.pos - 1) * 1.1;
      const p = (((phase - gapSec / refLap) % 1) + 1) % 1;
      const sample = sampleTelemetryAtProgress(liveTrackSamples, p) || liveTrackSamples[0];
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
  }, [liveOverlayActive, isLiveActive, liveTrackSamples, liveState]);

  const mapCars: RenderedCar[] = telemetry
    ? replayFrames.map((f) => ({
        driverNumber: f.driver.driverNumber,
        acronym: f.driver.acronym,
        color: f.color,
        sample: f.sample,
        inPit: f.sample.inPit,
        retired: f.sample.retired,
      }))
    : liveCars;

  const handleStepLap = (delta: number) => {
    if (!telemetry?.trackSamples || !replayFrames.length) return;
    const leader =
      replayFrames.find((f) => f.driver.driverNumber === focusedDriverNum) || replayFrames[0];
    const laps = leader?.driver.raceLaps;
    if (!laps?.length) return;
    const curLap = leader.sample.lapNumber || 1;
    const targetNum = Math.max(1, Math.min(laps[laps.length - 1].l, curLap + delta));
    const found = laps.find((l) => l.l === targetNum);
    if (found) setCurrentTime(found.t0 + 0.2);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {/* Compact Brand Header */}
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <View style={styles.brandBadge}>
            <Text style={styles.brandBadgeText}>APEX</Text>
          </View>
          <View>
            <Text style={styles.headerTitle}>Circuit Explorer</Text>
            <Text style={styles.headerSub}>{circuits.length} F1 Circuits · Track & Replay</Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          <Pressable style={styles.iconAction} onPress={() => setPickerOpen(true)}>
            <Ionicons name="list-outline" size={18} color={COLORS.text} />
            <Text style={styles.iconActionText}>Circuits</Text>
          </Pressable>
        </View>
      </View>

      {loadingLocations && !circuits.length ? (
        <View style={styles.padded}>
          <StatusState loading />
        </View>
      ) : locationsError && !circuits.length ? (
        <View style={styles.padded}>
          <StatusState error={locationsError} onRetry={retryAll} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollBody} showsVerticalScrollIndicator={false}>
          {/* Live Session Quick Banner */}
          {isLiveActive && liveCircuit && (
            <Pressable
              onPress={() => {
                setSelectedId(liveCircuit.id);
                setTelemetry(null);
                setLiveOverlayActive((v) => !v);
              }}
              style={styles.liveBanner}
            >
              <View style={styles.liveDot} />
              <Text style={styles.liveBannerText} numberOfLines={1}>
                LIVE SESSION: {liveState?.SessionInfo?.Meeting?.Name || liveCircuit.location}
              </Text>
              <Text style={styles.liveBannerCta}>
                {liveOverlayActive ? 'Viewing Live' : 'Watch on Track →'}
              </Text>
            </Pressable>
          )}

          {/* Selected Circuit Summary */}
          {selected && (
            <GlassCard style={styles.circuitHeaderCard}>
              <View style={styles.circuitTopRow}>
                <View style={styles.flagTitle}>
                  <CountryFlag code={selected.cc} width={26} height={18} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.circuitCity}>{selected.location}</Text>
                    <Text style={styles.circuitName} numberOfLines={1}>
                      {selected.name} · {selected.country}
                    </Text>
                  </View>
                </View>

                <Pressable onPress={() => setPickerOpen(true)} style={styles.changeBtn}>
                  <Text style={styles.changeBtnText}>Switch</Text>
                  <Ionicons name="chevron-down" size={14} color={COLORS.accent} />
                </Pressable>
              </View>

              {/* Spec Chips */}
              <View style={styles.statsGrid}>
                <View style={styles.statCell}>
                  <Text style={styles.statLabel}>LENGTH</Text>
                  <Text style={styles.statVal}>
                    {selected.stats?.length != null
                      ? `${(selected.stats.length / 1000).toFixed(3)} km`
                      : '—'}
                  </Text>
                </View>
                <View style={styles.statCell}>
                  <Text style={styles.statLabel}>ALTITUDE</Text>
                  <Text style={styles.statVal}>
                    {selected.stats?.altitude != null ? `${selected.stats.altitude} m` : '—'}
                  </Text>
                </View>
                <View style={styles.statCell}>
                  <Text style={styles.statLabel}>OPENED</Text>
                  <Text style={styles.statVal}>{selected.stats?.opened ?? '—'}</Text>
                </View>
                <View style={styles.statCell}>
                  <Text style={styles.statLabel}>FIRST GP</Text>
                  <Text style={styles.statVal}>{selected.stats?.firstgp ?? '—'}</Text>
                </View>
              </View>
            </GlassCard>
          )}

          {/* Interactive Circuit Canvas (2D Vector / Cars / Optional 3D WebView) */}
          <TrackMapCanvas
            circuit={selected}
            cars={mapCars}
            safetyCarSample={safetyCarSample}
            focusedDriverNumber={telemetry ? focusedDriverNum : liveFocusNum}
            onSelectDriver={(num) => {
              if (telemetry) setFocusedDriverNum(Number(num));
              else setLiveFocusNum(String(num));
            }}
            followCam={followCam}
            liveMode={liveOverlayActive}
            height={290}
          />

          {/* Telemetry Replay Dock (when loaded) */}
          {replayLoading ? (
            <GlassCard style={styles.loadingReplay}>
              <ActivityIndicator color={COLORS.accent} />
              <Text style={styles.loadingReplayText}>
                Loading full-grid telemetry from PostgreSQL / OpenF1…
              </Text>
            </GlassCard>
          ) : telemetry ? (
            <TelemetryReplayPanel
              telemetry={telemetry}
              sessionMeta={selectedSession}
              currentTime={currentTime}
              playing={playing}
              playbackRate={playbackRate}
              followCam={followCam}
              focusedDriverNumber={focusedDriverNum}
              frames={replayFrames}
              onTogglePlay={() => setPlaying((p) => !p)}
              onChangeRate={setPlaybackRate}
              onSeek={setCurrentTime}
              onStepLap={isRaceMode ? handleStepLap : undefined}
              onToggleFollow={() => setFollowCam((f) => !f)}
              onFocusDriver={setFocusedDriverNum}
              onClose={() => {
                replayReqTokenRef.current += 1;
                setTelemetry(null);
              }}
            />
          ) : null}

          {replayError && (
            <GlassCard style={styles.warnBox}>
              <Text style={styles.warnText}>{replayError}</Text>
            </GlassCard>
          )}

          {/* OpenF1 2023-2026 Sessions Selector */}
          <GlassCard style={styles.sessionsCard}>
            <View style={styles.secHead}>
              <View>
                <Text style={styles.secEyebrow}>OPENF1 2023–2026 TELEMETRY</Text>
                <Text style={styles.secTitle}>Race & Session Replay</Text>
              </View>
              {sessionsLoading && <ActivityIndicator size="small" color={COLORS.accent} />}
            </View>

            {!sessionsLoading && (!sessionsSupported || !sessions.length) ? (
              <Text style={styles.emptySessions}>
                No OpenF1 2023–2026 sessions indexed for this circuit. Try Silverstone, Las Vegas,
                Monaco, Monza, or Suzuka.
              </Text>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.sessionList}
              >
                {sessions.map((s) => {
                  const active = selectedSession?.sessionKey === s.sessionKey && Boolean(telemetry);
                  return (
                    <Pressable
                      key={s.sessionKey}
                      onPress={() => selected && launchReplay(s, selected)}
                      style={[styles.sessionBtn, active && styles.sessionBtnActive]}
                    >
                      <Text style={[styles.sessionYear, active && { color: COLORS.onAccent }]}>
                        {s.year} · {s.sessionName}
                      </Text>
                      <Text style={[styles.sessionMeta, active && { color: COLORS.onAccent }]}>
                        Tap to replay
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </GlassCard>
        </ScrollView>
      )}

      {/* Searchable Circuit & Season Picker Modal */}
      <Modal
        visible={pickerOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setPickerOpen(false)}
      >
        <View style={[styles.modalRoot, { paddingTop: Math.max(insets.top, 16) }]}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Select Circuit ({filteredList.length})</Text>
            <Pressable onPress={() => setPickerOpen(false)} style={styles.closeModalBtn}>
              <Ionicons name="close" size={22} color={COLORS.text} />
            </Pressable>
          </View>

          <View style={styles.searchRow}>
            <Ionicons name="search" size={16} color={COLORS.text3} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search city, circuit, country…"
              placeholderTextColor={COLORS.text4}
              style={styles.searchInput}
            />
            {query.length > 0 && (
              <Pressable onPress={() => setQuery('')}>
                <Ionicons name="close-circle" size={16} color={COLORS.text3} />
              </Pressable>
            )}
          </View>

          {/* Season Filter Pills */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.pillBar}
            contentContainerStyle={styles.pillBarContent}
          >
            <PillButton
              label="All Circuits"
              active={selectedSeason === 'all'}
              onPress={() => setSelectedSeason('all')}
            />
            {seasons.slice(0, 12).map((s) => (
              <PillButton
                key={s.year}
                label={String(s.year)}
                active={selectedSeason === s.year}
                onPress={() => setSelectedSeason(s.year)}
              />
            ))}
          </ScrollView>

          {/* Sort Pills */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.pillBar}
            contentContainerStyle={styles.pillBarContent}
          >
            {(Object.keys(SORT_LABELS) as CircuitSortKey[]).map((k) => (
              <PillButton
                key={k}
                label={SORT_LABELS[k]}
                active={sort === k}
                onPress={() => setSort(k)}
              />
            ))}
          </ScrollView>

          <FlatList
            data={filteredList}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.pickerList}
            renderItem={({ item }) => {
              const active = item.id === selectedId;
              const round =
                typeof selectedSeason === 'number'
                  ? seasonDetails[selectedSeason]?.roundById?.[item.id]
                  : null;
              return (
                <Pressable
                  onPress={() => {
                    setSelectedId(item.id);
                    setLiveOverlayActive(false);
                    setPickerOpen(false);
                  }}
                  style={[styles.pickerItem, active && styles.pickerItemActive]}
                >
                  <CountryFlag code={item.cc} width={24} height={16} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pickerCity}>
                      {round ? `R${round} · ` : ''}
                      {item.location}
                    </Text>
                    <Text style={styles.pickerName} numberOfLines={1}>
                      {item.name} · {item.country}
                    </Text>
                  </View>
                  <Text style={styles.pickerLen}>
                    {item.stats?.length ? `${(item.stats.length / 1000).toFixed(2)}km` : ''}
                  </Text>
                </Pressable>
              );
            }}
          />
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
    paddingHorizontal: SPACING.lg,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandBadge: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  brandBadgeText: {
    color: COLORS.onAccent,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  headerTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
  },
  headerSub: {
    color: COLORS.text3,
    fontSize: 11,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.fill,
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
  },
  iconActionText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  settingsBtn: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.fill,
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  padded: {
    padding: SPACING.lg,
  },
  scrollBody: {
    padding: SPACING.md,
    gap: SPACING.md,
    paddingBottom: 28,
  },
  liveBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.redSoft,
    borderWidth: 1,
    borderColor: COLORS.red,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.red,
  },
  liveBannerText: {
    flex: 1,
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  liveBannerCta: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '800',
  },
  circuitHeaderCard: {
    gap: 12,
  },
  circuitTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  flagTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  circuitCity: {
    color: COLORS.text,
    fontSize: 19,
    fontWeight: '800',
  },
  circuitName: {
    color: COLORS.text2,
    fontSize: 12,
  },
  changeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentLine,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  changeBtnText: {
    color: COLORS.accent,
    fontSize: 12,
    fontWeight: '700',
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  statCell: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: RADIUS.sm,
    paddingVertical: 7,
    paddingHorizontal: 8,
  },
  statLabel: {
    color: COLORS.text4,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  statVal: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '800',
    marginTop: 2,
  },
  loadingReplay: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  loadingReplayText: {
    color: COLORS.text2,
    fontSize: 12,
  },
  warnBox: {
    borderColor: COLORS.amber,
    backgroundColor: COLORS.amberSoft,
  },
  warnText: {
    color: COLORS.amber,
    fontSize: 12,
  },
  sessionsCard: {
    gap: 10,
  },
  secHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  secEyebrow: {
    color: COLORS.accent,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  secTitle: {
    color: COLORS.text,
    fontSize: 15,
    fontWeight: '800',
    marginTop: 2,
  },
  emptySessions: {
    color: COLORS.text3,
    fontSize: 12,
    lineHeight: 18,
  },
  sessionList: {
    gap: 8,
  },
  sessionBtn: {
    backgroundColor: COLORS.fill,
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minWidth: 132,
  },
  sessionBtnActive: {
    backgroundColor: COLORS.accent,
    borderColor: COLORS.accent,
  },
  sessionYear: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '800',
  },
  sessionMeta: {
    color: COLORS.text3,
    fontSize: 11,
    marginTop: 2,
  },
  modalRoot: {
    flex: 1,
    backgroundColor: COLORS.bg,
    paddingHorizontal: SPACING.md,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  modalTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '800',
  },
  closeModalBtn: {
    padding: 4,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.panelSolid,
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    color: COLORS.text,
    fontSize: 14,
    paddingVertical: 2,
  },
  pillBar: {
    maxHeight: 40,
    marginBottom: 8,
  },
  pillBarContent: {
    gap: 6,
    alignItems: 'center',
  },
  pickerList: {
    gap: 8,
    paddingBottom: 32,
  },
  pickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.panelSolid,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: RADIUS.md,
    padding: 12,
  },
  pickerItemActive: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accentSoft,
  },
  pickerCity: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '800',
  },
  pickerName: {
    color: COLORS.text3,
    fontSize: 12,
  },
  pickerLen: {
    color: COLORS.text2,
    fontSize: 12,
    fontWeight: '700',
  },
});
