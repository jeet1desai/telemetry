// ==============================
//  CircuitsDirectoryScreen — Searchable & Sortable 78 F1 Circuits Directory
// ==============================
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { CountryFlag } from '../../components/CountryFlag';
import { GlassCard, PillButton, StatusState } from '../../components/Primitives';
import { CircuitSortKey, filterCircuits, useCircuits } from '../../context/CircuitsContext';
import { COLORS, RADIUS, SPACING } from '../../theme/tokens';
import { geometryToSvgPath } from '../../utils/geometry';

const SORT_OPTIONS: Array<{ key: CircuitSortKey; label: string }> = [
  { key: 'city', label: 'City' },
  { key: 'circuit', label: 'Circuit' },
  { key: 'length', label: 'Length' },
  { key: 'altitude', label: 'Altitude' },
  { key: 'firstgp', label: 'First GP' },
];

export function CircuitsDirectoryScreen() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const navigation = useNavigation<any>();
  const { sorted, sort, setSort, loadingLocations, locationsError, retryAll } = useCircuits();
  const [query, setQuery] = useState('');

  const visible = useMemo(() => filterCircuits(sorted, query), [sorted, query]);

  return (
    <View style={styles.screen}>
      <View style={styles.controls}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search 78 circuits (city, track, country)…"
          placeholderTextColor={COLORS.text4}
          style={styles.searchInput}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sorts}>
          {SORT_OPTIONS.map((opt) => (
            <PillButton
              key={opt.key}
              label={opt.label}
              active={sort === opt.key}
              onPress={() => setSort(opt.key)}
            />
          ))}
        </ScrollView>
      </View>

      {loadingLocations && !sorted.length ? (
        <View style={styles.padded}>
          <StatusState loading />
        </View>
      ) : locationsError && !sorted.length ? (
        <View style={styles.padded}>
          <StatusState error={locationsError} onRetry={retryAll} />
        </View>
      ) : (
        <FlatList
          data={visible}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => {
            const svg = item.geometry ? geometryToSvgPath(item.geometry, 140, 76, 8) : '';
            return (
              <Pressable
                onPress={() => navigation.navigate('ExploreTab', { slug: item.slug })}
              >
                <GlassCard style={styles.card}>
                  <View style={styles.leftCol}>
                    <View style={styles.titleRow}>
                      <CountryFlag code={item.cc} width={20} height={14} />
                      <Text style={styles.city}>{item.location}</Text>
                    </View>
                    <Text style={styles.name} numberOfLines={1}>
                      {item.name} · {item.country}
                    </Text>
                    <View style={styles.specs}>
                      <Text style={styles.specText}>
                        {item.stats?.length
                          ? `${(item.stats.length / 1000).toFixed(2)} km`
                          : '—'}
                      </Text>
                      <Text style={styles.specText}>
                        {item.stats?.altitude != null ? `${item.stats.altitude} m` : '—'}
                      </Text>
                      <Text style={styles.specText}>
                        GP {item.stats?.firstgp ?? '—'}
                      </Text>
                    </View>
                  </View>

                  {svg ? (
                    <View style={styles.miniSvg}>
                      <Svg width={96} height={54} viewBox="0 0 140 76">
                        <Path
                          d={svg}
                          fill="none"
                          stroke={COLORS.accent}
                          strokeWidth={2.5}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </Svg>
                    </View>
                  ) : (
                    <Ionicons name="chevron-forward" size={16} color={COLORS.text3} />
                  )}
                </GlassCard>
              </Pressable>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  controls: {
    padding: SPACING.md,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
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
  sorts: { gap: 6 },
  padded: { padding: SPACING.lg },
  list: { padding: SPACING.md, gap: SPACING.sm, paddingBottom: 28 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  leftCol: { flex: 1, gap: 4 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  city: { color: COLORS.text, fontSize: 15, fontWeight: '800' },
  name: { color: COLORS.text3, fontSize: 11 },
  specs: { flexDirection: 'row', gap: 10, marginTop: 2 },
  specText: { color: COLORS.text2, fontSize: 11, fontWeight: '700' },
  miniSvg: {
    backgroundColor: '#06080c',
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 4,
  },
});
