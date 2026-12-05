// ==============================
//  SeasonMatrixScreen — Season Grand Prix Matrix (Sprint, Pole, Podiums)
// ==============================
import { useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ConstructorMark, CountryFlag } from '../../components/CountryFlag';
import { GlassCard, PillButton, StatusState } from '../../components/Primitives';
import { useConfig } from '../../context/ConfigContext';
import { useSync } from '../../context/SyncContext';
import { COLORS, RADIUS, SPACING } from '../../theme/tokens';
import type { MatrixDriverEntry, SeasonMatrixRow } from '../../types/apex';
import { api } from '../../utils/api';

const SEASONS = ['current', '2026', '2025', '2024', '2023', '2022', '2021'];

function EntryChip({ label, entry }: { label: string; entry?: MatrixDriverEntry | null }) {
  if (!entry) {
    return (
      <View style={styles.chipEmpty}>
        <Text style={styles.chipLabel}>{label}</Text>
        <Text style={styles.chipDash}>—</Text>
      </View>
    );
  }
  return (
    <View style={[styles.chipFilled, { borderLeftColor: entry.teamColor || COLORS.accent }]}>
      <Text style={styles.chipLabel}>{label}</Text>
      <View style={styles.chipRow}>
        <ConstructorMark
          constructorId={entry.constructorId}
          constructorName={entry.constructorName}
          teamColor={entry.teamColor}
        />
        <Text style={styles.chipName} numberOfLines={1}>
          {entry.familyName}
        </Text>
      </View>
    </View>
  );
}

export function SeasonMatrixScreen() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const navigation = useNavigation<any>();
  const { serverOrigin, ready } = useConfig();
  const { syncRevision } = useSync();

  const [season, setSeason] = useState('current');
  const [filter, setFilter] = useState<'all' | 'completed' | 'sprint'>('all');
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<SeasonMatrixRow[]>([]);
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
        const res = await api.loadDashboardSeasonMatrix(serverOrigin, season);
        setRows(res.rows || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load GP matrix');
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

  const visibleRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === 'sprint' && !r.hasSprint) return false;
      if (filter === 'completed' && !r.p1) return false;
      if (!q) return true;
      return [
        `r${r.round}`,
        r.raceName,
        r.countryName,
        r.circuitName,
        r.polePosition?.familyName,
        r.p1?.familyName,
        r.p2?.familyName,
        r.p3?.familyName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [rows, filter, query]);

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
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search GP, circuit or driver (e.g. Verstappen)…"
        placeholderTextColor={COLORS.text4}
        style={styles.searchInput}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
        {SEASONS.map((y) => (
          <PillButton
            key={y}
            label={y === 'current' ? 'Current' : y}
            active={season === y}
            onPress={() => setSeason(y)}
          />
        ))}
      </ScrollView>

      <View style={styles.filterRow}>
        <PillButton label="All" active={filter === 'all'} onPress={() => setFilter('all')} />
        <PillButton
          label="Completed"
          active={filter === 'completed'}
          onPress={() => setFilter('completed')}
        />
        <PillButton
          label="Sprint Weekends"
          active={filter === 'sprint'}
          onPress={() => setFilter('sprint')}
        />
      </View>

      {loading && !rows.length ? (
        <StatusState loading />
      ) : error && !rows.length ? (
        <StatusState error={error} onRetry={() => void load()} />
      ) : visibleRows.length === 0 ? (
        <StatusState emptyText="No matching Grand Prix weekends." />
      ) : (
        visibleRows.map((r) => (
          <Pressable
            key={r.round}
            onPress={() =>
              r.p1 &&
              navigation.navigate('RaceResults', {
                round: String(r.round),
                season,
              })
            }
          >
            <GlassCard style={styles.card}>
              <View style={styles.cardHead}>
                <Text style={styles.roundText}>R{r.round}</Text>
                {r.countryCode && <CountryFlag code={r.countryCode} width={20} height={14} />}
                <Text style={styles.gpTitle} numberOfLines={1}>
                  {r.raceName}
                </Text>
                {r.hasSprint && <Text style={styles.sprintBadge}>SPRINT</Text>}
              </View>

              <View style={styles.grid}>
                <EntryChip label="POLE" entry={r.polePosition} />
                <EntryChip label="P1 WINNER" entry={r.p1} />
                <EntryChip label="P2" entry={r.p2} />
                <EntryChip label="P3" entry={r.p3} />
              </View>

              {r.hasSprint && (
                <View style={styles.grid}>
                  <EntryChip label="SPRINT POLE" entry={r.sprintPole} />
                  <EntryChip label="SPRINT WIN" entry={r.sprintWinner} />
                </View>
              )}
            </GlassCard>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  body: { padding: SPACING.md, gap: SPACING.sm, paddingBottom: 28 },
  searchInput: {
    backgroundColor: COLORS.panelSolid,
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    borderRadius: RADIUS.md,
    color: COLORS.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  pills: { gap: 6 },
  filterRow: { flexDirection: 'row', gap: 6 },
  card: { gap: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  roundText: { color: COLORS.accent, fontSize: 12, fontWeight: '900' },
  gpTitle: { flex: 1, color: COLORS.text, fontSize: 14, fontWeight: '800' },
  sprintBadge: {
    color: COLORS.amber,
    fontSize: 9,
    fontWeight: '800',
    backgroundColor: COLORS.amberSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chipEmpty: {
    flex: 1,
    minWidth: '46%',
    backgroundColor: 'rgba(255,255,255,0.02)',
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: RADIUS.sm,
    padding: 7,
  },
  chipFilled: {
    flex: 1,
    minWidth: '46%',
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: COLORS.line,
    borderLeftWidth: 3,
    borderRadius: RADIUS.sm,
    padding: 7,
    gap: 4,
  },
  chipLabel: { color: COLORS.text4, fontSize: 9, fontWeight: '800' },
  chipDash: { color: COLORS.text4, fontSize: 12 },
  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chipName: { color: COLORS.text, fontSize: 12, fontWeight: '800', flex: 1 },
});
