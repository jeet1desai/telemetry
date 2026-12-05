// ==============================
//  RaceResultsScreen — Grand Prix Classification & Qualifying Q1/Q2/Q3
// ==============================
import { useNavigation, useRoute } from '@react-navigation/native';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { GlassCard, PillButton, StatusState } from '../../components/Primitives';
import { useConfig } from '../../context/ConfigContext';
import { useSync } from '../../context/SyncContext';
import { COLORS, RADIUS, SPACING } from '../../theme/tokens';
import type { RaceDetail, ScheduleRace } from '../../types/apex';
import { api } from '../../utils/api';
import { geometryToSvgPath } from '../../utils/geometry';
import { formatLocalSession } from '../../utils/telemetry';

const SEASONS = ['current', '2026', '2025', '2024', '2023', '2022', '2021'];

export function RaceResultsScreen() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const navigation = useNavigation<any>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const route = useRoute<any>();
  const { serverOrigin, ready } = useConfig();
  const { syncRevision } = useSync();

  const [season, setSeason] = useState<string>(route?.params?.season || 'current');
  const [round, setRound] = useState<string>(route?.params?.round || 'last');
  const [tab, setTab] = useState<'race' | 'qualifying'>('race');
  const [rounds, setRounds] = useState<ScheduleRace[]>([]);
  const [race, setRace] = useState<RaceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (route?.params?.round) setRound(String(route.params.round));
    if (route?.params?.season) setSeason(String(route.params.season));
  }, [route?.params?.round, route?.params?.season]);

  const load = useCallback(
    async (isPull = false) => {
      if (!ready) return;
      if (isPull) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [sched, detail] = await Promise.all([
          api.loadDashboardSchedule(serverOrigin, season).catch(() => null),
          api.loadDashboardRaceDetail(serverOrigin, round, season),
        ]);
        if (sched?.races) setRounds(sched.races.filter((r) => r.done));
        setRace(detail);
        setTab('race');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load race classification');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [serverOrigin, ready, round, season]
  );

  useEffect(() => {
    void load();
  }, [load, syncRevision]);

  const svgPath = race?.circuit?.geometry
    ? geometryToSvgPath(race.circuit.geometry, 260, 100, 10)
    : '';

  return (
    <ScrollView
      style={styles.screen}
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
      {/* Season Selector */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
        {SEASONS.map((y) => (
          <PillButton
            key={y}
            label={y === 'current' ? 'Current' : y}
            active={season === y}
            onPress={() => {
              setSeason(y);
              setRound('last');
            }}
          />
        ))}
      </ScrollView>

      {/* Round Picker */}
      {rounds.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
          {rounds.map((r) => (
            <PillButton
              key={r.round}
              label={`R${r.round} ${r.raceName.replace(' Grand Prix', '')}`}
              active={String(race?.round) === String(r.round)}
              onPress={() => setRound(String(r.round))}
            />
          ))}
        </ScrollView>
      )}

      {loading && !race ? (
        <StatusState loading />
      ) : error && !race ? (
        <StatusState error={error} onRetry={() => void load()} />
      ) : (
        race && (
          <>
            <GlassCard style={styles.hero}>
              <Text style={styles.eyebrow}>
                {race.season} · ROUND {race.round}
              </Text>
              <Text style={styles.title}>{race.raceName}</Text>
              <Text style={styles.sub}>
                {race.circuit?.name || race.jolpicaCircuit?.circuitName} ·{' '}
                {formatLocalSession(
                  race.time ? `${race.date}T${race.time}` : `${race.date}T00:00:00Z`
                )}
              </Text>
              {svgPath ? (
                <View style={styles.svgWrap}>
                  <Svg width="100%" height={84} viewBox="0 0 260 100">
                    <Path
                      d={svgPath}
                      fill="none"
                      stroke={COLORS.accent}
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>
                </View>
              ) : null}
              {race.circuit?.slug && (
                <Pressable
                  onPress={() =>
                    navigation.navigate('ExploreTab', { slug: race.circuit!.slug })
                  }
                  style={styles.trackCta}
                >
                  <Text style={styles.trackCtaText}>Open Track & Telemetry →</Text>
                </Pressable>
              )}
            </GlassCard>

            <View style={styles.tabRow}>
              <PillButton
                label={`Race (${race.results?.length || 0})`}
                active={tab === 'race'}
                onPress={() => setTab('race')}
                style={{ flex: 1 }}
              />
              <PillButton
                label={`Qualifying (${race.qualifying?.length || 0})`}
                active={tab === 'qualifying'}
                disabled={!race.qualifying?.length}
                onPress={() => setTab('qualifying')}
                style={{ flex: 1 }}
              />
            </View>

            <GlassCard style={styles.tableCard}>
              {tab === 'race'
                ? race.results.map((r) => {
                    const isFl = r.fastestLap?.rank === '1';
                    return (
                      <View key={r.driver.driverId} style={styles.row}>
                        <Text style={styles.pos}>{r.position}</Text>
                        <View style={[styles.bar, { backgroundColor: r.teamColor }]} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.driverName}>
                            {r.driver.givenName}{' '}
                            <Text style={{ fontWeight: '900' }}>{r.driver.familyName}</Text>
                          </Text>
                          <Text style={styles.teamSub}>
                            {r.constructor?.name} · Grid {r.grid || 'PL'}
                            {r.gridDelta
                              ? r.gridDelta > 0
                                ? ` ▲${r.gridDelta}`
                                : ` ▼${Math.abs(r.gridDelta)}`
                              : ''}
                          </Text>
                        </View>
                        <View style={styles.rightCol}>
                          <Text style={styles.timeText}>{r.timeText}</Text>
                          <Text style={[styles.flText, isFl && { color: COLORS.purple }]}>
                            {r.fastestLap?.Time?.time || '—'} · {r.points} PTS
                          </Text>
                        </View>
                      </View>
                    );
                  })
                : race.qualifying.map((q) => (
                    <View key={q.driver.driverId} style={styles.row}>
                      <Text style={styles.pos}>{q.position}</Text>
                      <View style={[styles.bar, { backgroundColor: q.teamColor }]} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.driverName}>
                          {q.driver.givenName}{' '}
                          <Text style={{ fontWeight: '900' }}>{q.driver.familyName}</Text>
                        </Text>
                        <Text style={styles.teamSub}>{q.constructor?.name}</Text>
                      </View>
                      <View style={styles.qualiGrid}>
                        <Text style={styles.qTime}>Q1 {q.q1 || '–'}</Text>
                        <Text style={styles.qTime}>Q2 {q.q2 || '–'}</Text>
                        <Text style={[styles.qTime, { color: COLORS.accent, fontWeight: '800' }]}>
                          Q3 {q.q3 || '–'}
                        </Text>
                      </View>
                    </View>
                  ))}
            </GlassCard>
          </>
        )
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  body: { padding: SPACING.md, gap: SPACING.sm, paddingBottom: 28 },
  pills: { gap: 6 },
  hero: { gap: 8 },
  eyebrow: { color: COLORS.accent, fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  title: { color: COLORS.text, fontSize: 20, fontWeight: '900' },
  sub: { color: COLORS.text2, fontSize: 12 },
  svgWrap: {
    backgroundColor: '#06080c',
    borderRadius: RADIUS.sm,
    padding: 6,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  trackCta: {
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentLine,
    borderRadius: RADIUS.sm,
    paddingVertical: 8,
    alignItems: 'center',
  },
  trackCtaText: { color: COLORS.accent, fontSize: 12, fontWeight: '800' },
  tabRow: { flexDirection: 'row', gap: 8 },
  tableCard: { padding: 0, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  pos: { width: 22, color: COLORS.text2, fontSize: 12, fontWeight: '800' },
  bar: { width: 3, height: 28, borderRadius: 2 },
  driverName: { color: COLORS.text, fontSize: 13 },
  teamSub: { color: COLORS.text3, fontSize: 10 },
  rightCol: { alignItems: 'flex-end' },
  timeText: { color: COLORS.text, fontSize: 12, fontWeight: '800' },
  flText: { color: COLORS.text3, fontSize: 10 },
  qualiGrid: { alignItems: 'flex-end' },
  qTime: { color: COLORS.text2, fontSize: 10, fontVariant: ['tabular-nums'] },
});
