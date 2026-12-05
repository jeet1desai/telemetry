// ==============================
//  DashboardScreen — Apex Pitwall Command Center (/dashboard parity)
// ==============================
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Countdown } from '../components/Countdown';
import { CountryFlag } from '../components/CountryFlag';
import { GlassCard, StatusState } from '../components/Primitives';
import { useConfig } from '../context/ConfigContext';
import { useSync } from '../context/SyncContext';
import { COLORS, RADIUS, SPACING } from '../theme/tokens';
import type { DashboardOverview } from '../types/apex';
import { api } from '../utils/api';
import { geometryToSvgPath } from '../utils/geometry';
import { formatLocalSession } from '../utils/telemetry';

export function DashboardScreen() {
  const insets = useSafeAreaInsets();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const navigation = useNavigation<any>();
  const { serverOrigin, ready } = useConfig();
  const { syncRevision, syncing, triggerSync } = useSync();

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
    ? geometryToSvgPath(nextCircuit.geometry, 300, 140, 14)
    : '';
  const totalRounds = data?.totalRounds || 0;
  const completedRounds = data?.completedRounds || 0;
  const seasonPct = totalRounds ? Math.round((completedRounds / totalRounds) * 100) : 0;
  const leader = data?.driverStandings?.[0] || null;

  const quickLinks = [
    {
      title: 'Telemetry Lab',
      sub: '2023–26 OpenF1 laps',
      icon: 'speedometer-outline' as const,
      onPress: () => navigation.navigate('PaddockTab', { screen: 'TelemetryHub' }),
    },
    {
      title: 'Car Upgrades',
      sub: 'Teams × Rounds FIA matrix',
      icon: 'construct-outline' as const,
      onPress: () => navigation.navigate('PaddockTab', { screen: 'TechnicalUpdates' }),
    },
    {
      title: 'Race Results',
      sub: 'GP & Qualifying classifications',
      icon: 'trophy-outline' as const,
      onPress: () => navigation.navigate('SeasonTab', { screen: 'RaceResults' }),
    },
    {
      title: 'GP Matrix',
      sub: 'Poles, Sprints & Podiums',
      icon: 'grid-outline' as const,
      onPress: () => navigation.navigate('SeasonTab', { screen: 'SeasonMatrix' }),
    },
    {
      title: 'F1 News Hub',
      sub: 'Full articles & reports',
      icon: 'newspaper-outline' as const,
      onPress: () => navigation.navigate('PaddockTab', { screen: 'News' }),
    },
    {
      title: 'FIA Documents',
      sub: 'Stewards & technical PDFs',
      icon: 'document-text-outline' as const,
      onPress: () => navigation.navigate('PaddockTab', { screen: 'FiaDocs' }),
    },
    {
      title: 'Circuits (78)',
      sub: 'Directory & track specs',
      icon: 'map-outline' as const,
      onPress: () => navigation.navigate('PaddockTab', { screen: 'CircuitsDirectory' }),
    },
    {
      title: 'About Apex',
      sub: 'Stack & API architecture',
      icon: 'information-circle-outline' as const,
      onPress: () => navigation.navigate('PaddockTab', { screen: 'About' }),
    },
  ];

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <View>
          <Text style={styles.eyebrow}>PITWALL COMMAND</Text>
          <Text style={styles.title}>
            {data ? `${data.season} Dashboard` : 'Apex Telemetry'}
          </Text>
        </View>

        <View style={styles.topActions}>
          <Pressable
            onPress={() => void triggerSync()}
            disabled={syncing}
            style={styles.syncBtn}
          >
            {syncing ? (
              <ActivityIndicator size="small" color={COLORS.onAccent} />
            ) : (
              <Ionicons name="sync-outline" size={16} color={COLORS.onAccent} />
            )}
            <Text style={styles.syncBtnText}>{syncing ? 'Syncing' : 'Sync'}</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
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
            <>
              {/* KPI Strip */}
              <View style={styles.kpiRow}>
                <Pressable
                  style={{ flex: 1 }}
                  onPress={() => navigation.navigate('SeasonTab', { screen: 'Schedules' })}
                >
                  <GlassCard style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>SEASON PROGRESS</Text>
                    <Text style={styles.kpiVal}>
                      {completedRounds}/{totalRounds}
                    </Text>
                    <Text style={styles.kpiSub}>{seasonPct}% completed</Text>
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
                  style={{ flex: 1 }}
                  onPress={() => navigation.navigate('SeasonTab', { screen: 'Standings' })}
                >
                  <GlassCard style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>WDC LEADER</Text>
                    <Text style={styles.kpiVal}>
                      {leader ? `${leader.points} PTS` : '—'}
                    </Text>
                    <Text style={styles.kpiSub} numberOfLines={1}>
                      {leader?.driver
                        ? `${leader.driver.code || leader.driver.familyName} · ${leader.wins}W`
                        : 'Opening round'}
                    </Text>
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

              <Pressable
                onPress={() => navigation.navigate('PaddockTab', { screen: 'TelemetryHub' })}
              >
                <GlassCard style={styles.telemetryStrip}>
                  <View>
                    <Text style={styles.kpiLabel}>OPENF1 2023–2026 TELEMETRY LAB</Text>
                    <Text style={styles.telemetryMain}>
                      {data.telemetryTracksCount} Circuits · {data.cachedTelemetryCount} DB Cached
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={COLORS.accent} />
                </GlassCard>
              </Pressable>

              {/* Next Grand Prix Hero Stage */}
              {next ? (
                <GlassCard style={styles.heroCard}>
                  <View style={styles.heroMetaRow}>
                    <View style={styles.liveChip}>
                      <View style={styles.pulseDot} />
                      <Text style={styles.liveChipText}>{next.session.name.toUpperCase()}</Text>
                    </View>
                    <Text style={styles.roundTag}>
                      ROUND {next.race.round} OF {data.totalRounds}
                    </Text>
                    {nextCircuit?.cc && <CountryFlag code={nextCircuit.cc} width={22} height={15} />}
                  </View>

                  <Text style={styles.heroTitle}>{next.race.raceName}</Text>
                  <Text style={styles.heroSub}>
                    {nextCircuit?.name || next.race.jolpicaCircuit?.circuitName} ·{' '}
                    {next.race.jolpicaCircuit?.Location?.locality},{' '}
                    {next.race.jolpicaCircuit?.Location?.country}
                  </Text>

                  <Countdown target={next.session.iso} />

                  {nextSvg ? (
                    <View style={styles.blueprintBox}>
                      <Text style={styles.visorTag}>TRACK BLUEPRINT</Text>
                      <Svg width="100%" height={125} viewBox="0 0 300 140">
                        <Path
                          d={nextSvg}
                          fill="none"
                          stroke={COLORS.accent}
                          strokeWidth={3}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </Svg>
                    </View>
                  ) : null}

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
                    <View style={[styles.specBox, { flex: 1.4 }]}>
                      <Text style={styles.specLabel}>STARTS (LOCAL)</Text>
                      <Text style={styles.specVal} numberOfLines={1}>
                        {formatLocalSession(next.session.iso)}
                      </Text>
                    </View>
                  </View>

                  {/* Weekend Sessions List */}
                  <View style={styles.sessionsGrid}>
                    {next.race.sessions.map((s) => {
                      const isNext = s.name === next.session.name;
                      const isPast = new Date(s.iso).getTime() < Date.now();
                      return (
                        <View
                          key={s.name}
                          style={[
                            styles.slotRow,
                            isNext && styles.slotNext,
                            isPast && styles.slotPast,
                          ]}
                        >
                          <View style={styles.slotLeft}>
                            <Text style={styles.slotName}>{s.name}</Text>
                            <Text style={styles.slotBadge}>
                              {isNext ? 'NEXT' : isPast ? 'DONE' : 'SOON'}
                            </Text>
                          </View>
                          <Text style={styles.slotTime}>{formatLocalSession(s.iso)}</Text>
                        </View>
                      );
                    })}
                  </View>

                  <View style={styles.heroActions}>
                    {nextCircuit?.slug && (
                      <Pressable
                        onPress={() =>
                          navigation.navigate('ExploreTab', { slug: nextCircuit.slug })
                        }
                        style={styles.primaryCta}
                      >
                        <Text style={styles.primaryCtaText}>Open Track & Telemetry</Text>
                        <Ionicons name="arrow-forward" size={16} color={COLORS.onAccent} />
                      </Pressable>
                    )}
                    <Pressable
                      onPress={() => navigation.navigate('LiveTab')}
                      style={styles.ghostCta}
                    >
                      <Text style={styles.ghostCtaText}>Live Tower</Text>
                    </Pressable>
                  </View>
                </GlassCard>
              ) : (
                <GlassCard style={styles.heroCard}>
                  <Text style={styles.heroTitle}>{data.season} Season Complete</Text>
                  <Text style={styles.heroSub}>
                    All {data.totalRounds} Grand Prix rounds have finished.
                  </Text>
                </GlassCard>
              )}

              {/* Quick Access Grid */}
              <Text style={styles.gridHeading}>PITWALL MODULES</Text>
              <View style={styles.modulesGrid}>
                {quickLinks.map((m) => (
                  <Pressable key={m.title} onPress={m.onPress} style={styles.moduleItem}>
                    <GlassCard style={styles.moduleCard}>
                      <Ionicons name={m.icon} size={20} color={COLORS.accent} />
                      <Text style={styles.moduleTitle}>{m.title}</Text>
                      <Text style={styles.moduleSub} numberOfLines={2}>
                        {m.sub}
                      </Text>
                    </GlassCard>
                  </Pressable>
                ))}
              </View>
            </>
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  eyebrow: {
    color: COLORS.accent,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  title: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '800',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  syncBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.accent,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  syncBtnText: {
    color: COLORS.onAccent,
    fontSize: 12,
    fontWeight: '800',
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
  body: {
    padding: SPACING.md,
    gap: SPACING.md,
    paddingBottom: 28,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  kpiCard: {
    gap: 4,
  },
  kpiLabel: {
    color: COLORS.text4,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  kpiVal: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: '900',
  },
  kpiSub: {
    color: COLORS.text2,
    fontSize: 11,
  },
  progTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
    marginTop: 4,
  },
  progFill: {
    height: '100%',
  },
  telemetryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  telemetryMain: {
    color: COLORS.green,
    fontSize: 14,
    fontWeight: '800',
    marginTop: 2,
  },
  heroCard: {
    gap: 12,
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
    gap: 5,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentLine,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.accent,
  },
  liveChipText: {
    color: COLORS.accent,
    fontSize: 10,
    fontWeight: '800',
  },
  roundTag: {
    color: COLORS.text3,
    fontSize: 11,
    fontWeight: '700',
    marginRight: 'auto',
  },
  heroTitle: {
    color: COLORS.text,
    fontSize: 22,
    fontWeight: '900',
  },
  heroSub: {
    color: COLORS.text2,
    fontSize: 12,
  },
  blueprintBox: {
    backgroundColor: '#070a0f',
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: RADIUS.md,
    padding: 8,
  },
  visorTag: {
    color: COLORS.text4,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  specsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  specBox: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: RADIUS.sm,
    padding: 8,
  },
  specLabel: {
    color: COLORS.text4,
    fontSize: 9,
    fontWeight: '700',
  },
  specVal: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '800',
    marginTop: 2,
  },
  sessionsGrid: {
    gap: 6,
  },
  slotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  slotNext: {
    borderColor: COLORS.accent,
    backgroundColor: COLORS.accentSoft,
  },
  slotPast: {
    opacity: 0.6,
  },
  slotLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  slotName: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  slotBadge: {
    color: COLORS.accent,
    fontSize: 9,
    fontWeight: '800',
  },
  slotTime: {
    color: COLORS.text2,
    fontSize: 11,
  },
  heroActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  primaryCta: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.accent,
    borderRadius: RADIUS.md,
    paddingVertical: 11,
  },
  primaryCtaText: {
    color: COLORS.onAccent,
    fontSize: 13,
    fontWeight: '800',
  },
  ghostCta: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.fill,
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostCtaText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  gridHeading: {
    color: COLORS.text3,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: 4,
  },
  modulesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  moduleItem: {
    width: '48.6%',
  },
  moduleCard: {
    gap: 6,
    minHeight: 96,
  },
  moduleTitle: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '800',
  },
  moduleSub: {
    color: COLORS.text3,
    fontSize: 11,
    lineHeight: 15,
  },
});
