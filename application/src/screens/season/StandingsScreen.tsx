// ==============================
//  StandingsScreen — Drivers' & Constructors' World Championship Tables
// ==============================
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GlassCard, PillButton, StatusState } from '../../components/Primitives';
import { useConfig } from '../../context/ConfigContext';
import { useSync } from '../../context/SyncContext';
import { COLORS, RADIUS, SPACING } from '../../theme/tokens';
import type { StandingItem } from '../../types/apex';
import { api } from '../../utils/api';

const SEASONS = ['current', '2026', '2025', '2024', '2023', '2022', '2021', '2020'];

export function StandingsScreen() {
  const { serverOrigin, ready } = useConfig();
  const { syncRevision } = useSync();

  const [type, setType] = useState<'drivers' | 'constructors'>('drivers');
  const [season, setSeason] = useState('current');
  const [items, setItems] = useState<StandingItem[]>([]);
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
        const res = await api.loadDashboardStandings(serverOrigin, type, season);
        setItems(res.items || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load standings');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [serverOrigin, ready, type, season]
  );

  useEffect(() => {
    void load();
  }, [load, syncRevision]);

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
      <View style={styles.typeRow}>
        <PillButton
          label="Drivers (WDC)"
          active={type === 'drivers'}
          onPress={() => setType('drivers')}
          style={{ flex: 1 }}
        />
        <PillButton
          label="Constructors (WCC)"
          active={type === 'constructors'}
          onPress={() => setType('constructors')}
          style={{ flex: 1 }}
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.seasons}>
        {SEASONS.map((y) => (
          <PillButton
            key={y}
            label={y === 'current' ? 'Current' : y}
            active={season === y}
            onPress={() => setSeason(y)}
          />
        ))}
      </ScrollView>

      {loading && !items.length ? (
        <StatusState loading />
      ) : error && !items.length ? (
        <StatusState error={error} onRetry={() => void load()} />
      ) : items.length === 0 ? (
        <StatusState emptyText="No standings recorded for this season yet." />
      ) : (
        <GlassCard style={styles.tableCard}>
          {items.map((item, idx) => (
            <View
              key={item.driver?.driverId || item.constructor?.constructorId || idx}
              style={styles.row}
            >
              <Text style={styles.pos}>{item.position}</Text>
              <View style={[styles.bar, { backgroundColor: item.teamColor || COLORS.accent }]} />
              <View style={styles.infoCol}>
                <View style={styles.nameRow}>
                  {type === 'drivers' ? (
                    <>
                      <Text style={styles.nameMain}>
                        {item.driver?.givenName} <Text style={{ fontWeight: '900' }}>{item.driver?.familyName}</Text>
                      </Text>
                      {item.driver?.code && (
                        <Text style={styles.codePill}>{item.driver.code}</Text>
                      )}
                    </>
                  ) : (
                    <Text style={[styles.nameMain, { fontWeight: '900' }]}>
                      {item.constructor?.name}
                    </Text>
                  )}
                </View>

                {type === 'drivers' && (
                  <Text style={styles.teamName}>{item.constructor?.name || '—'}</Text>
                )}

                <View style={styles.progTrack}>
                  <View
                    style={[
                      styles.progFill,
                      {
                        width: `${Math.min(100, Math.max(4, item.leaderPct || 0))}%`,
                        backgroundColor: item.teamColor || COLORS.accent,
                      },
                    ]}
                  />
                </View>
              </View>

              <View style={styles.ptsCol}>
                <Text style={styles.ptsVal}>{item.points}</Text>
                <Text style={styles.ptsSub}>
                  {item.wins}W · {item.gapToLeader > 0 ? `-${item.gapToLeader}` : 'LEAD'}
                </Text>
              </View>
            </View>
          ))}
        </GlassCard>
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
  typeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  seasons: {
    gap: 6,
  },
  tableCard: {
    padding: 0,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  pos: {
    width: 24,
    color: COLORS.text2,
    fontSize: 13,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  bar: {
    width: 3,
    height: 34,
    borderRadius: 2,
  },
  infoCol: {
    flex: 1,
    gap: 3,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  nameMain: {
    color: COLORS.text,
    fontSize: 14,
  },
  codePill: {
    color: COLORS.textSoft,
    fontSize: 10,
    fontWeight: '800',
    backgroundColor: COLORS.fill,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: RADIUS.sm - 3,
  },
  teamName: {
    color: COLORS.text3,
    fontSize: 11,
  },
  progTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
    marginTop: 2,
  },
  progFill: {
    height: '100%',
  },
  ptsCol: {
    alignItems: 'flex-end',
  },
  ptsVal: {
    color: COLORS.accent,
    fontSize: 16,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  ptsSub: {
    color: COLORS.text3,
    fontSize: 10,
    fontVariant: ['tabular-nums'],
  },
});
