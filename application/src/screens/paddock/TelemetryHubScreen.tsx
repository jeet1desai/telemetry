// ==============================
//  TelemetryHubScreen — OpenF1 2023-2026 Car Telemetry Lab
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
  TextInput,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { CountryFlag } from '../../components/CountryFlag';
import { GlassCard, PillButton, StatusState } from '../../components/Primitives';
import { useConfig } from '../../context/ConfigContext';
import { useSync } from '../../context/SyncContext';
import { COLORS, RADIUS, SPACING } from '../../theme/tokens';
import type { GeoJsonGeometry } from '../../types/apex';
import { api } from '../../utils/api';
import { geometryToSvgPath, normalizeText } from '../../utils/geometry';

interface HubTrack {
  id: string;
  slug: string;
  location: string;
  name: string;
  country: string;
  cc: string;
  cachedLaps: number;
  sessionCount: number;
  latestYear?: number;
  geometry?: GeoJsonGeometry | null;
}

export function TelemetryHubScreen() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const navigation = useNavigation<any>();
  const { serverOrigin, ready } = useConfig();
  const { syncRevision } = useSync();

  const [tracks, setTracks] = useState<HubTrack[]>([]);
  const [query, setQuery] = useState('');
  const [cachedOnly, setCachedOnly] = useState(false);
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
        const res = await api.loadDashboardTelemetryHub(serverOrigin);
        setTracks(res.tracks || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load telemetry lab');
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

  const filtered = useMemo(() => {
    const q = normalizeText(query.trim());
    return tracks.filter((t) => {
      if (cachedOnly && t.cachedLaps === 0) return false;
      if (!q) return true;
      return normalizeText(`${t.location} ${t.name} ${t.country} ${t.cc}`).includes(q);
    });
  }, [tracks, query, cachedOnly]);

  const totalCached = useMemo(
    () => tracks.reduce((s, t) => s + (t.cachedLaps || 0), 0),
    [tracks]
  );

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
      <View style={styles.metricsRow}>
        <GlassCard style={styles.metricBox}>
          <Text style={styles.metricLabel}>TELEMETRY CIRCUITS</Text>
          <Text style={styles.metricVal}>{tracks.length}</Text>
        </GlassCard>
        <GlassCard style={styles.metricBox}>
          <Text style={styles.metricLabel}>CACHED LAPS IN DB</Text>
          <Text style={[styles.metricVal, { color: COLORS.green }]}>{totalCached}</Text>
        </GlassCard>
      </View>

      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search telemetry tracks (Silverstone, Monaco…)"
        placeholderTextColor={COLORS.text4}
        style={styles.searchInput}
      />

      <View style={styles.filterRow}>
        <PillButton
          label={`All Supported (${tracks.length})`}
          active={!cachedOnly}
          onPress={() => setCachedOnly(false)}
        />
        <PillButton
          label={`Instant DB (${tracks.filter((t) => t.cachedLaps > 0).length})`}
          active={cachedOnly}
          onPress={() => setCachedOnly(true)}
        />
      </View>

      {loading && !tracks.length ? (
        <StatusState loading />
      ) : error && !tracks.length ? (
        <StatusState error={error} onRetry={() => void load()} />
      ) : filtered.length === 0 ? (
        <StatusState emptyText="No matching telemetry circuits." />
      ) : (
        filtered.map((t) => {
          const svg = t.geometry ? geometryToSvgPath(t.geometry, 200, 90, 10) : '';
          return (
            <Pressable
              key={t.id}
              onPress={() => navigation.navigate('ExploreTab', { slug: t.slug })}
            >
              <GlassCard style={styles.card}>
                <View style={styles.cardTop}>
                  <CountryFlag code={t.cc} width={22} height={15} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.city}>{t.location}</Text>
                    <Text style={styles.name} numberOfLines={1}>
                      {t.name}
                    </Text>
                  </View>
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>
                      {t.cachedLaps > 0 ? `${t.cachedLaps} cached` : `${t.sessionCount || 0} sess`}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={COLORS.accent} />
                </View>
                {svg ? (
                  <View style={styles.svgWrap}>
                    <Svg width="100%" height={76} viewBox="0 0 200 90">
                      <Path
                        d={svg}
                        fill="none"
                        stroke={COLORS.accent}
                        strokeWidth={2.2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </Svg>
                  </View>
                ) : null}
              </GlassCard>
            </Pressable>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  body: { padding: SPACING.md, gap: SPACING.sm, paddingBottom: 28 },
  metricsRow: { flexDirection: 'row', gap: 8 },
  metricBox: { flex: 1, gap: 4 },
  metricLabel: { color: COLORS.text4, fontSize: 10, fontWeight: '800' },
  metricVal: { color: COLORS.text, fontSize: 22, fontWeight: '900' },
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
  filterRow: { flexDirection: 'row', gap: 8 },
  card: { gap: 10 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  city: { color: COLORS.text, fontSize: 15, fontWeight: '800' },
  name: { color: COLORS.text3, fontSize: 11 },
  badge: {
    backgroundColor: COLORS.greenSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeText: { color: COLORS.green, fontSize: 10, fontWeight: '800' },
  svgWrap: {
    backgroundColor: '#06080c',
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 4,
  },
});
