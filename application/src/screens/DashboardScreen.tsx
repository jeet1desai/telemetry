// ==============================
//  DashboardScreen — Apex Pitwall Command Center (/dashboard parity)
// ==============================
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Path, Pattern, Rect } from 'react-native-svg';
import { Countdown } from '../components/Countdown';
import { AppHeader, GlassCard, StatusState } from '../components/Primitives';
import { useConfig } from '../context/ConfigContext';
import { useSync } from '../context/SyncContext';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';
import type { DashboardOverview } from '../types/apex';
import { api } from '../utils/api';
import { geometryToSvgPath } from '../utils/geometry';
import { formatLocalSession } from '../utils/telemetry';

export function DashboardScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isWide = width >= 760;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const navigation = useNavigation<any>();
  const { serverOrigin, ready } = useConfig();
  const { syncRevision } = useSync();

  const [data, setData] = useState<DashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (isPull = false) => {
      if (!ready) return;
      if (isPull) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await api.loadDashboardOverview(serverOrigin);
        setData(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load dashboard');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [serverOrigin, ready]
  );

  useEffect(() => {
    void load();
  }, [load, syncRevision]);

  const next = data?.next || null;
  const nextCircuit = next?.race?.circuit || null;
  const nextSvg = nextCircuit?.geometry
    ? geometryToSvgPath(nextCircuit.geometry, 320, 170, 16)
    : '';
  const totalRounds = data?.totalRounds || 0;
  const completedRounds = data?.completedRounds || 0;
  const seasonPct = totalRounds ? Math.round((completedRounds / totalRounds) * 100) : 0;
  const leader = data?.driverStandings?.[0] || null;
  const teamLeader = data?.constructorStandings?.[0] || null;
  const latestRace = data?.latestRace || null;
  const latestSvg = latestRace?.circuit?.geometry
    ? geometryToSvgPath(latestRace.circuit.geometry, 320, 170, 16)
    : '';
  const topDrivers = (data?.driverStandings || []).slice(0, 4);
  const topTeams = (data?.constructorStandings || []).slice(0, 4);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <AppHeader
        title="Pitwall"
        right={
          data?.season ? (
            <View style={styles.seasonBadge}>
              <Text style={styles.seasonBadgeText}>{data.season} SEASON</Text>
            </View>
          ) : undefined
        }
      />

      <ScrollView
        contentContainerStyle={[styles.body, isWide && styles.bodyWide]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load(true)}
            tintColor={COLORS.accent}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {loading && !data ? (
          <StatusState loading />
        ) : error && !data ? (
          <StatusState error={error} onRetry={() => void load()} />
        ) : (
          data && (
            <View style={[styles.container, isWide && styles.containerWide]}>
              {/* Top Pitwall KPI Ribbon */}
              <View style={[styles.kpiCompactRow, isWide && styles.kpiWideRow]}>
                <Pressable
                  style={styles.kpiTileFlex}
                  onPress={() => navigation.navigate('SeasonTab', { screen: 'Schedules' })}
                >
                  <GlassCard style={[styles.kpiTile, !isWide && styles.kpiTileCompact]}>
                    <View style={styles.kpiTop}>
                      <Text style={styles.kpiLabel} numberOfLines={1}>
                        {isWide ? 'CHAMPIONSHIP SEASON' : 'SEASON'}
                      </Text>
                      <View style={styles.kpiTag}>
                        <Text style={styles.kpiTagText}>
                          {isWide ? `${seasonPct}% COMPLETE` : `${seasonPct}%`}
                        </Text>
                      </View>
                    </View>
                    <View style={[styles.kpiValRow, !isWide && styles.kpiValCol]}>
                      <Text style={[styles.kpiVal, !isWide && styles.kpiValCompact]}>
                        {completedRounds} / {totalRounds}
                      </Text>
                      <Text style={styles.kpiInlineSub} numberOfLines={1}>
                        Rounds finished
                      </Text>
                    </View>
                    <View style={styles.progTrack}>
                      <View
                        style={[
                          styles.progFill,
                          { width: `${seasonPct}%`, backgroundColor: COLORS.accent },
                        ]}
                      />
                    </View>
                  </GlassCard>
                </Pressable>

                <Pressable
                  style={styles.kpiTileFlex}
                  onPress={() => navigation.navigate('SeasonTab', { screen: 'Standings' })}
                >
                  <GlassCard style={[styles.kpiTile, !isWide && styles.kpiTileCompact]}>
                    <View style={styles.kpiTop}>
                      <Text style={styles.kpiLabel} numberOfLines={1}>
                        {isWide ? 'CHAMPIONSHIP LEADER' : 'LEADER'}
                      </Text>
                      {leader?.driver?.code ? (
                        <View style={styles.kpiTag}>
                          <Text style={styles.kpiTagText}>{leader.driver.code}</Text>
                        </View>
                      ) : null}
                    </View>
                    <View style={[styles.kpiValRow, !isWide && styles.kpiValCol]}>
                      <Text style={[styles.kpiVal, !isWide && styles.kpiValCompact]}>
                        {leader ? `${leader.points} PTS` : '—'}
                      </Text>
                      <Text style={styles.kpiInlineSub} numberOfLines={1}>
                        {leader?.driver
                          ? isWide
                            ? `${leader.driver.givenName} ${leader.driver.familyName} · ${leader.wins} wins`
                            : `${leader.driver.familyName} · ${leader.wins}W`
                          : 'Season opening'}
                      </Text>
                    </View>
                    <View style={styles.progTrack}>
                      <View
                        style={[
                          styles.progFill,
                          {
                            width: '100%',
                            backgroundColor: leader?.teamColor || COLORS.accent,
                          },
                        ]}
                      />
                    </View>
                  </GlassCard>
                </Pressable>
              </View>

              {/* Primary Next GP Blueprint Stage */}
              {next ? (
                <GlassCard style={[styles.heroCard, isWide && styles.heroCardWide]}>
                  <View style={[styles.heroSplit, isWide && styles.heroSplitWide]}>
                    <View style={[styles.heroCopy, isWide && styles.heroCopyWide]}>
                      <View style={styles.heroMetaRow}>
                        <View style={styles.liveChip}>
                          <View style={styles.pulseDot} />
                          <Text style={styles.liveChipText}>{next.session.name.toUpperCase()}</Text>
                        </View>
                        <View style={styles.roundPill}>
                          <Text style={styles.roundPillText}>
                            ROUND {next.race.round} OF {data.totalRounds}
                          </Text>
                        </View>
                        {nextCircuit?.cc ? (
                          <Text style={styles.ccText}>{nextCircuit.cc}</Text>
                        ) : null}
                      </View>

                      <Text style={[styles.heroTitle, isWide && styles.heroTitleWide]}>
                        {next.race.raceName}
                      </Text>
                      <Text style={styles.heroSub}>
                        {nextCircuit?.name || next.race.jolpicaCircuit?.circuitName} ·{' '}
                        {next.race.jolpicaCircuit?.Location?.locality},{' '}
                        {next.race.jolpicaCircuit?.Location?.country}
                      </Text>

                      <View style={styles.cdWrap}>
                        <Countdown target={next.session.iso} />
                      </View>

                      <View style={styles.specsRow}>
                        <View style={styles.specBox}>
                          <Text style={styles.specLabel}>LENGTH</Text>
                          <Text style={styles.specVal}>
                            {nextCircuit?.length != null
                              ? `${(nextCircuit.length / 1000).toFixed(3)} km`
                              : '—'}
                          </Text>
                        </View>
                        <View style={styles.specBox}>
                          <Text style={styles.specLabel}>ALTITUDE</Text>
                          <Text style={styles.specVal}>
                            {nextCircuit?.altitude != null ? `${nextCircuit.altitude} m` : '—'}
                          </Text>
                        </View>
                        <View style={styles.specBox}>
                          <Text style={styles.specLabel}>STARTS (LOCAL)</Text>
                          <Text style={styles.specVal} numberOfLines={1}>
                            {formatLocalSession(next.session.iso)}
                          </Text>
                        </View>
                      </View>
                    </View>

                    {nextSvg ? (
                      <View style={[styles.blueprintBox, isWide && styles.blueprintBoxWide]}>
                        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
                          <Defs>
                            <Pattern
                              id="blueprintGrid"
                              width="18"
                              height="18"
                              patternUnits="userSpaceOnUse"
                            >
                              <Path
                                d="M 18 0 L 0 0 0 18"
                                fill="none"
                                stroke="rgba(255,255,255,0.045)"
                                strokeWidth="1"
                              />
                            </Pattern>
                          </Defs>
                          <Rect width="100%" height="100%" fill="url(#blueprintGrid)" />
                        </Svg>
                        <Text style={styles.visorTag}>TRACK BLUEPRINT</Text>
                        <View style={styles.blueprintSvgWrap}>
                          <Svg width="100%" height={isWide ? 210 : 145} viewBox="0 0 320 170">
                            <Path
                              d={nextSvg}
                              fill="none"
                              stroke="rgba(204,255,0,0.22)"
                              strokeWidth={7}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                            <Path
                              d={nextSvg}
                              fill="none"
                              stroke={COLORS.accent}
                              strokeWidth={2.8}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </Svg>
                        </View>
                        <Text style={styles.visorFoot}>
                          {(nextCircuit?.location || '').toUpperCase()}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {/* Weekend Sessions Matrix */}
                  <View style={[styles.sessionsGrid, !isWide && styles.sessionsGridMobile, isWide && styles.sessionsGridWide]}>
                    {next.race.sessions.map((s, idx) => {
                      const isNext = s.name === next.session.name;
                      const isPast = new Date(s.iso).getTime() < Date.now();
                      const spanFullMobile =
                        !isWide &&
                        next.race.sessions.length % 2 === 1 &&
                        idx === next.race.sessions.length - 1;
                      return (
                        <View
                          key={s.name}
                          style={[
                            styles.slotCard,
                            !isWide && styles.slotCardMobile,
                            spanFullMobile && styles.slotCardFull,
                            isWide && styles.slotCardWide,
                            isNext && styles.slotNext,
                            isPast && styles.slotPast,
                          ]}
                        >
                          <View style={styles.slotHead}>
                            <Text style={styles.slotName} numberOfLines={1}>
                              {s.name}
                            </Text>
                            {isNext ? (
                              <View style={styles.slotNextTag}>
                                <Text style={styles.slotNextTagText}>NEXT</Text>
                              </View>
                            ) : (
                              <Text style={styles.slotBadge}>{isPast ? 'DONE' : 'SOON'}</Text>
                            )}
                          </View>
                          <Text style={styles.slotTime} numberOfLines={1}>
                            {formatLocalSession(s.iso)}
                          </Text>
                        </View>
                      );
                    })}
                  </View>

                  <View style={[styles.heroActions, !isWide && styles.heroActionsMobile]}>
                    {nextCircuit?.slug && (
                      <Pressable
                        onPress={() =>
                          navigation.navigate('ExploreTab', { slug: nextCircuit.slug })
                        }
                        style={[styles.primaryCta, !isWide && styles.primaryCtaMobile]}
                      >
                        <Text style={styles.primaryCtaText}>Open 3D Track & Telemetry</Text>
                        <Ionicons name="chevron-forward" size={16} color={COLORS.onAccent} />
                      </Pressable>
                    )}
                    <View style={isWide ? styles.ghostRowWide : styles.ghostRowMobile}>
                      <Pressable
                        onPress={() => navigation.navigate('SeasonTab', { screen: 'Schedules' })}
                        style={[styles.ghostCta, !isWide && styles.ghostCtaMobile]}
                      >
                        <Text style={styles.ghostCtaText}>
                          {isWide ? 'Full Weekend Timetable' : 'Timetable'}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => navigation.navigate('LiveTab')}
                        style={[styles.ghostCta, !isWide && styles.ghostCtaMobile]}
                      >
                        <Text style={styles.ghostCtaText}>
                          {isWide ? 'Live Timing Tower' : 'Live Tower'}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </GlassCard>
              ) : (
                <GlassCard style={[styles.heroCard, isWide && styles.heroCardWide]}>
                  <View style={[styles.heroSplit, isWide && styles.heroSplitWide]}>
                    <View style={[styles.heroCopy, isWide && styles.heroCopyWide]}>
                      <View style={styles.heroMetaRow}>
                        <View style={styles.liveChip}>
                          <View style={styles.pulseDot} />
                          <Text style={styles.liveChipText}>SEASON COMPLETE</Text>
                        </View>
                        <View style={styles.roundPill}>
                          <Text style={styles.roundPillText}>
                            {completedRounds} / {totalRounds} ROUNDS
                          </Text>
                        </View>
                        {latestRace?.circuit?.cc ? (
                          <Text style={styles.ccText}>{latestRace.circuit.cc}</Text>
                        ) : null}
                      </View>

                      <Text style={[styles.heroTitle, isWide && styles.heroTitleWide]}>
                        {data.season} World Championship
                      </Text>
                      <Text style={styles.heroSub}>
                        All {data.totalRounds} Grand Prix rounds finished · Final standings &amp;
                        finale podium
                      </Text>

                      {/* WDC & WCC Champions Row */}
                      <View style={[styles.crownsRow, !isWide && styles.crownsCol]}>
                        {leader ? (
                          <Pressable
                            onPress={() =>
                              navigation.navigate('SeasonTab', { screen: 'Standings' })
                            }
                            style={[
                              styles.crownCard,
                              { borderLeftColor: leader.teamColor || COLORS.accent },
                            ]}
                          >
                            <View style={styles.crownTop}>
                              <Text style={styles.crownKicker}>DRIVERS CHAMPION</Text>
                              {leader.driver?.code ? (
                                <View style={styles.kpiTag}>
                                  <Text style={styles.kpiTagText}>{leader.driver.code}</Text>
                                </View>
                              ) : null}
                            </View>
                            <Text style={styles.crownName} numberOfLines={1}>
                              {leader.driver?.givenName} {leader.driver?.familyName}
                            </Text>
                            <Text style={styles.crownMeta} numberOfLines={1}>
                              <Text style={styles.crownPts}>{leader.points} PTS</Text> ·{' '}
                              {leader.wins}W · {leader.constructor?.name}
                            </Text>
                          </Pressable>
                        ) : null}

                        {teamLeader ? (
                          <Pressable
                            onPress={() =>
                              navigation.navigate('SeasonTab', { screen: 'Standings' })
                            }
                            style={[
                              styles.crownCard,
                              { borderLeftColor: teamLeader.teamColor || COLORS.green },
                            ]}
                          >
                            <View style={styles.crownTop}>
                              <Text style={styles.crownKicker}>CONSTRUCTORS CHAMPION</Text>
                              <View style={styles.kpiTag}>
                                <Text style={styles.kpiTagText}>WCC P1</Text>
                              </View>
                            </View>
                            <Text style={styles.crownName} numberOfLines={1}>
                              {teamLeader.constructor?.name}
                            </Text>
                            <Text style={styles.crownMeta} numberOfLines={1}>
                              <Text style={styles.crownPts}>{teamLeader.points} PTS</Text> ·{' '}
                              {teamLeader.wins} wins
                            </Text>
                          </Pressable>
                        ) : null}
                      </View>

                      {/* Mini Final Standings Strip */}
                      {(topDrivers.length > 0 || topTeams.length > 0) && (
                        <View style={[styles.finalistsGrid, !isWide && styles.finalistsCol]}>
                          {topDrivers.length > 0 ? (
                            <View style={styles.miniBoard}>
                              <Text style={styles.miniTitle}>DRIVERS TOP {topDrivers.length}</Text>
                              {topDrivers.map((d) => (
                                <View key={d.driver?.driverId || d.position} style={styles.miniRow}>
                                  <Text style={styles.miniPos}>P{d.position}</Text>
                                  <View
                                    style={[
                                      styles.miniBar,
                                      { backgroundColor: d.teamColor || COLORS.accent },
                                    ]}
                                  />
                                  <Text style={styles.miniName} numberOfLines={1}>
                                    {d.driver?.code || d.driver?.familyName}
                                  </Text>
                                  <Text style={styles.miniSub} numberOfLines={1}>
                                    {d.driver?.familyName}
                                  </Text>
                                  <Text style={styles.miniPts}>{d.points}</Text>
                                </View>
                              ))}
                            </View>
                          ) : null}

                          {topTeams.length > 0 ? (
                            <View style={styles.miniBoard}>
                              <Text style={styles.miniTitle}>TEAMS TOP {topTeams.length}</Text>
                              {topTeams.map((c) => (
                                <View
                                  key={c.constructor?.constructorId || c.position}
                                  style={styles.miniRow}
                                >
                                  <Text style={styles.miniPos}>P{c.position}</Text>
                                  <View
                                    style={[
                                      styles.miniBar,
                                      { backgroundColor: c.teamColor || COLORS.green },
                                    ]}
                                  />
                                  <Text style={styles.miniNameWide} numberOfLines={1}>
                                    {c.constructor?.name}
                                  </Text>
                                  <Text style={styles.miniPts}>{c.points}</Text>
                                </View>
                              ))}
                            </View>
                          ) : null}
                        </View>
                      )}
                    </View>

                    {latestRace ? (
                      <View style={[styles.blueprintBox, isWide && styles.blueprintBoxWide]}>
                        <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
                          <Defs>
                            <Pattern
                              id="blueprintGridComplete"
                              width="18"
                              height="18"
                              patternUnits="userSpaceOnUse"
                            >
                              <Path
                                d="M 18 0 L 0 0 0 18"
                                fill="none"
                                stroke="rgba(255,255,255,0.045)"
                                strokeWidth="1"
                              />
                            </Pattern>
                          </Defs>
                          <Rect width="100%" height="100%" fill="url(#blueprintGridComplete)" />
                        </Svg>
                        <Text style={styles.visorTag}>
                          R{latestRace.round} · {latestRace.raceName.toUpperCase()}
                        </Text>
                        {latestSvg ? (
                          <View style={styles.blueprintSvgWrap}>
                            <Svg width="100%" height={isWide ? 160 : 120} viewBox="0 0 320 170">
                              <Path
                                d={latestSvg}
                                fill="none"
                                stroke="rgba(204,255,0,0.22)"
                                strokeWidth={7}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                              <Path
                                d={latestSvg}
                                fill="none"
                                stroke={COLORS.accent}
                                strokeWidth={2.8}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                            </Svg>
                          </View>
                        ) : null}
                        {latestRace.podium?.length ? (
                          <View style={styles.podiumList}>
                            {latestRace.podium.map((p) => (
                              <View key={String(p.position)} style={styles.miniRow}>
                                <Text
                                  style={[
                                    styles.miniPos,
                                    Number(p.position) === 1 && { color: COLORS.accent },
                                  ]}
                                >
                                  P{p.position}
                                </Text>
                                <View
                                  style={[
                                    styles.miniBar,
                                    { backgroundColor: p.teamColor || COLORS.accent },
                                  ]}
                                />
                                <Text style={styles.miniName}>
                                  {p.driver?.code || p.driver?.familyName}
                                </Text>
                                <Text style={styles.miniSub} numberOfLines={1}>
                                  {p.constructor?.name}
                                </Text>
                                <Text style={styles.miniPts}>{p.timeText}</Text>
                              </View>
                            ))}
                          </View>
                        ) : null}
                      </View>
                    ) : null}
                  </View>

                  <View style={[styles.heroActions, !isWide && styles.heroActionsMobile]}>
                    <Pressable
                      onPress={() => navigation.navigate('SeasonTab', { screen: 'Standings' })}
                      style={[styles.primaryCta, !isWide && styles.primaryCtaMobile]}
                    >
                      <Text style={styles.primaryCtaText}>Final Championship Standings</Text>
                      <Ionicons name="chevron-forward" size={16} color={COLORS.onAccent} />
                    </Pressable>
                    <View style={isWide ? styles.ghostRowWide : styles.ghostRowMobile}>
                      <Pressable
                        onPress={() =>
                          navigation.navigate('SeasonTab', { screen: 'RaceResults' })
                        }
                        style={[styles.ghostCta, !isWide && styles.ghostCtaMobile]}
                      >
                        <Text style={styles.ghostCtaText}>
                          {isWide ? 'Race Classification' : 'Results'}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => navigation.navigate('SeasonTab', { screen: 'Schedules' })}
                        style={[styles.ghostCta, !isWide && styles.ghostCtaMobile]}
                      >
                        <Text style={styles.ghostCtaText}>Calendar</Text>
                      </Pressable>
                    </View>
                  </View>
                </GlassCard>
              )}
            </View>
          )
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  seasonBadge: {
    backgroundColor: COLORS.fill,
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  seasonBadgeText: {
    color: COLORS.text2,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  body: {
    padding: SPACING.md,
    paddingBottom: 28,
  },
  bodyWide: {
    paddingHorizontal: SPACING.xl,
    paddingVertical: SPACING.lg,
  },
  container: {
    gap: 12,
  },
  containerWide: {
    maxWidth: 1240,
    width: '100%',
    alignSelf: 'center',
    gap: 16,
  },
  kpiCompactRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
  },
  kpiWideRow: {
    gap: 14,
  },
  kpiTileFlex: {
    flex: 1,
  },
  kpiTile: {
    flex: 1,
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 14,
    gap: 8,
  },
  kpiTileCompact: {
    padding: 11,
    borderRadius: 12,
    gap: 6,
  },
  kpiTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  kpiLabel: {
    color: COLORS.text3,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.9,
  },
  kpiTag: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  kpiTagText: {
    color: COLORS.text2,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  kpiValRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 10,
  },
  kpiValCol: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 2,
  },
  kpiVal: {
    color: COLORS.text,
    fontSize: 24,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  kpiValCompact: {
    fontSize: 19,
  },
  kpiInlineSub: {
    color: COLORS.text3,
    fontSize: 12,
    flexShrink: 1,
  },
  progTrack: {
    height: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
    marginTop: 2,
  },
  progFill: {
    height: '100%',
    borderRadius: 999,
  },
  heroCard: {
    borderRadius: 18,
    borderColor: COLORS.lineStrong,
    backgroundColor: 'rgba(13, 18, 28, 0.96)',
    gap: 16,
  },
  heroCardWide: {
    padding: 24,
    gap: 18,
  },
  heroSplit: {
    gap: 16,
  },
  heroSplitWide: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 32,
  },
  heroCopy: {
    justifyContent: 'center',
  },
  heroCopyWide: {
    flex: 1.25,
  },
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  liveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentLine,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.accent,
  },
  liveChipText: {
    color: COLORS.accent,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  roundPill: {
    backgroundColor: COLORS.fill,
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  roundPillText: {
    color: COLORS.text2,
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  ccText: {
    color: COLORS.text2,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  heroTitle: {
    color: COLORS.text,
    fontSize: 26,
    fontWeight: '900',
    marginTop: 12,
  },
  heroTitleWide: {
    fontSize: 38,
    lineHeight: 40,
  },
  heroSub: {
    color: COLORS.text2,
    fontSize: 13,
    marginTop: 6,
  },
  cdWrap: {
    marginTop: 16,
  },
  blueprintBox: {
    backgroundColor: 'rgba(7, 10, 15, 0.72)',
    borderWidth: 1,
    borderColor: COLORS.accentLine,
    borderRadius: 14,
    padding: 16,
    minHeight: 205,
    justifyContent: 'space-between',
    alignItems: 'center',
    overflow: 'hidden',
  },
  blueprintBoxWide: {
    flex: 0.9,
    minHeight: 265,
  },
  visorTag: {
    alignSelf: 'flex-start',
    color: COLORS.accent,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  blueprintSvgWrap: {
    width: '100%',
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  visorFoot: {
    color: COLORS.text3,
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  specsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  specBox: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 9,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  specLabel: {
    color: COLORS.text3,
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  specVal: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },
  sessionsGrid: {
    gap: 8,
  },
  sessionsGridMobile: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  sessionsGridWide: {
    flexDirection: 'row',
    gap: 10,
  },
  slotCard: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 4,
  },
  slotCardMobile: {
    width: '48.6%',
  },
  slotCardFull: {
    width: '100%',
  },
  slotCardWide: {
    flex: 1,
  },
  slotNext: {
    borderColor: COLORS.accent,
    backgroundColor: 'rgba(204,255,0,0.07)',
  },
  slotPast: {
    opacity: 0.55,
  },
  slotHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  slotName: {
    color: COLORS.text,
    fontSize: 11.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  slotNextTag: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 3,
  },
  slotNextTagText: {
    color: COLORS.onAccent,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  slotBadge: {
    color: COLORS.text3,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  slotTime: {
    color: COLORS.text2,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  heroActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  heroActionsMobile: {
    flexDirection: 'column',
    gap: 8,
  },
  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.accent,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  primaryCtaMobile: {
    width: '100%',
  },
  primaryCtaText: {
    color: COLORS.onAccent,
    fontSize: 13,
    fontWeight: '800',
  },
  ghostRowWide: {
    flexDirection: 'row',
    gap: 10,
  },
  ghostRowMobile: {
    flexDirection: 'row',
    gap: 8,
  },
  ghostCta: {
    paddingHorizontal: 15,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: COLORS.fill,
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostCtaMobile: {
    flex: 1,
  },
  ghostCtaText: {
    color: COLORS.text,
    fontSize: 12.5,
    fontWeight: '700',
  },
  crownsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  crownsCol: {
    flexDirection: 'column',
  },
  crownCard: {
    flex: 1,
    backgroundColor: 'rgba(7, 10, 15, 0.78)',
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    borderLeftWidth: 3,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  crownTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  crownKicker: {
    color: COLORS.text3,
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  crownName: {
    color: COLORS.text,
    fontSize: 17,
    fontWeight: '900',
  },
  crownMeta: {
    color: COLORS.text2,
    fontSize: 12,
  },
  crownPts: {
    color: COLORS.accent,
    fontWeight: '800',
  },
  finalistsGrid: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  finalistsCol: {
    flexDirection: 'column',
  },
  miniBoard: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.035)',
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 11,
    padding: 10,
    gap: 6,
  },
  miniTitle: {
    color: COLORS.text3,
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  miniRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  miniPos: {
    width: 20,
    color: COLORS.text3,
    fontSize: 11,
    fontWeight: '800',
  },
  miniBar: {
    width: 3,
    height: 13,
    borderRadius: 2,
  },
  miniName: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '800',
    minWidth: 30,
  },
  miniNameWide: {
    flex: 1,
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  miniSub: {
    flex: 1,
    color: COLORS.text3,
    fontSize: 11.5,
  },
  miniPts: {
    color: COLORS.text2,
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  podiumList: {
    width: '100%',
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
    paddingTop: 10,
    gap: 6,
  },
});
