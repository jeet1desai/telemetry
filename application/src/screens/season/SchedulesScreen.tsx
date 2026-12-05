// ==============================
//  SchedulesScreen — Race Calendar & Local Weekend Timetables
// ==============================
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Countdown } from '../../components/Countdown';
import { CountryFlag } from '../../components/CountryFlag';
import { GlassCard, PillButton, StatusState } from '../../components/Primitives';
import { useConfig } from '../../context/ConfigContext';
import { useSync } from '../../context/SyncContext';
import { COLORS, RADIUS, SPACING } from '../../theme/tokens';
import type { ScheduleRace } from '../../types/apex';
import { api } from '../../utils/api';
import { geometryToSvgPath } from '../../utils/geometry';
import { formatLocalSession } from '../../utils/telemetry';

const SEASONS = ['current', '2026', '2025', '2024', '2023', '2022', '2021'];

export function SchedulesScreen() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const navigation = useNavigation<any>();
  const { serverOrigin, ready } = useConfig();
  const { syncRevision } = useSync();

  const [season, setSeason] = useState('current');
  const [filter, setFilter] = useState<'all' | 'upcoming' | 'done'>('all');
  const [expandedRound, setExpandedRound] = useState<number | null>(null);
  const [data, setData] = useState<{
    season: number | string;
    races: ScheduleRace[];
    next?: { race: ScheduleRace; session: { name: string; iso: string } } | null;
  } | null>(null);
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
        const res = await api.loadDashboardSchedule(serverOrigin, season);
        setData(res);
        setExpandedRound(res.next?.race?.round || res.races?.[0]?.round || null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load schedules');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [serverOrigin, ready, season]
  );

  useEffect(() => {
    void load();
  }, [load, syncRevision]);

  const visibleRaces = useMemo(() => {
    const races = data?.races || [];
    if (filter === 'upcoming') return races.filter((r) => !r.done);
    if (filter === 'done') return races.filter((r) => r.done);
    return races;
  }, [data, filter]);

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
      {/* Next Up Countdown */}
      {data?.next && (
        <GlassCard style={styles.nextCard}>
          <Text style={styles.eyebrow}>
            NEXT: R{data.next.race.round} · {data.next.session.name.toUpperCase()}
          </Text>
          <Text style={styles.nextTitle}>{data.next.race.raceName}</Text>
          <Countdown target={data.next.session.iso} />
        </GlassCard>
      )}

      {/* Season Selector */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
        {SEASONS.map((yr) => (
          <PillButton
            key={yr}
            label={yr === 'current' ? 'Current' : yr}
            active={season === yr}
            onPress={() => setSeason(yr)}
          />
        ))}
      </ScrollView>

      {/* Filter Tabs */}
      <View style={styles.filterRow}>
        <PillButton
          label={`All (${data?.races?.length || 0})`}
          active={filter === 'all'}
          onPress={() => setFilter('all')}
        />
        <PillButton
          label={`Upcoming (${data?.races?.filter((r) => !r.done).length || 0})`}
          active={filter === 'upcoming'}
          onPress={() => setFilter('upcoming')}
        />
        <PillButton
          label={`Completed (${data?.races?.filter((r) => r.done).length || 0})`}
          active={filter === 'done'}
          onPress={() => setFilter('done')}
        />
      </View>

      {loading && !data ? (
        <StatusState loading />
      ) : error && !data ? (
        <StatusState error={error} onRetry={() => void load()} />
      ) : visibleRaces.length === 0 ? (
        <StatusState emptyText="No races match this filter." />
      ) : (
        visibleRaces.map((r) => {
          const open = expandedRound === r.round;
          const svgPath = r.circuit?.geometry
            ? geometryToSvgPath(r.circuit.geometry, 240, 100, 10)
            : '';
          return (
            <GlassCard key={r.round} style={styles.raceCard}>
              <Pressable
                onPress={() => setExpandedRound(open ? null : r.round)}
                style={styles.raceHead}
              >
                <View style={styles.roundBadge}>
                  <Text style={styles.roundBadgeText}>R{r.round}</Text>
                </View>
                {r.circuit?.cc && <CountryFlag code={r.circuit.cc} width={22} height={15} />}
                <View style={{ flex: 1 }}>
                  <Text style={styles.raceName}>{r.raceName}</Text>
                  <Text style={styles.raceLoc} numberOfLines={1}>
                    {r.circuit?.name || r.jolpicaCircuit?.circuitName} ·{' '}
                    {r.done ? 'Completed' : 'Upcoming'}
                  </Text>
                </View>
                <Ionicons
                  name={open ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={COLORS.text3}
                />
              </Pressable>

              {open && (
                <View style={styles.expandBody}>
                  {svgPath ? (
                    <View style={styles.svgBox}>
                      <Svg width="100%" height={86} viewBox="0 0 240 100">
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

                  <View style={styles.sessionList}>
                    {(r.sessions || []).map((s) => (
                      <View key={s.name} style={styles.sessRow}>
                        <Text style={styles.sessName}>{s.name}</Text>
                        <Text style={styles.sessTime}>{formatLocalSession(s.iso)}</Text>
                      </View>
                    ))}
                  </View>

                  <View style={styles.cardActions}>
                    {r.circuit?.slug && (
                      <Pressable
                        onPress={() =>
                          navigation.navigate('ExploreTab', { slug: r.circuit!.slug })
                        }
                        style={styles.ctaBtn}
                      >
                        <Text style={styles.ctaBtnText}>3D Track</Text>
                      </Pressable>
                    )}
                    {r.done && (
                      <Pressable
                        onPress={() =>
                          navigation.navigate('RaceResults', {
                            round: String(r.round),
                            season,
                          })
                        }
                        style={styles.ghostBtn}
                      >
                        <Text style={styles.ghostBtnText}>Classification</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              )}
            </GlassCard>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  body: {
    padding: SPACING.md,
    gap: SPACING.sm,
    paddingBottom: 28,
  },
  nextCard: {
    gap: 8,
  },
  eyebrow: {
    color: COLORS.accent,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  nextTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '800',
  },
  pills: {
    gap: 6,
    paddingVertical: 2,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 6,
  },
  raceCard: {
    gap: 10,
  },
  raceHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  roundBadge: {
    backgroundColor: COLORS.fill,
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  roundBadgeText: {
    color: COLORS.accent,
    fontSize: 11,
    fontWeight: '800',
  },
  raceName: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '800',
  },
  raceLoc: {
    color: COLORS.text3,
    fontSize: 11,
  },
  expandBody: {
    gap: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
  },
  svgBox: {
    backgroundColor: '#06080c',
    borderRadius: RADIUS.sm,
    padding: 6,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  sessionList: {
    gap: 6,
  },
  sessRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  sessName: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  sessTime: {
    color: COLORS.text2,
    fontSize: 12,
  },
  cardActions: {
    flexDirection: 'row',
    gap: 8,
  },
  ctaBtn: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
  },
  ctaBtnText: {
    color: COLORS.onAccent,
    fontSize: 12,
    fontWeight: '800',
  },
  ghostBtn: {
    backgroundColor: COLORS.fill,
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
  },
  ghostBtnText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
});
