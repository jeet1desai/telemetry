// ==============================
//  SeasonHubScreen — Tabbed Container for Schedules, Standings, Results & GP Matrix
// ==============================
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PillButton } from '../../components/Primitives';
import { COLORS, SPACING } from '../../theme/tokens';
import { RaceResultsScreen } from './RaceResultsScreen';
import { SchedulesScreen } from './SchedulesScreen';
import { SeasonMatrixScreen } from './SeasonMatrixScreen';
import { StandingsScreen } from './StandingsScreen';

type SeasonSubTab = 'schedules' | 'standings' | 'results' | 'matrix';

export function SeasonHubScreen() {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<SeasonSubTab>('schedules');

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>FIA WORLD CHAMPIONSHIP</Text>
        <Text style={styles.title}>Season Center</Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabBar}
        contentContainerStyle={styles.tabContent}
      >
        <PillButton
          label="Schedules"
          active={tab === 'schedules'}
          onPress={() => setTab('schedules')}
        />
        <PillButton
          label="Standings"
          active={tab === 'standings'}
          onPress={() => setTab('standings')}
        />
        <PillButton
          label="Race Results"
          active={tab === 'results'}
          onPress={() => setTab('results')}
        />
        <PillButton
          label="GP Matrix"
          active={tab === 'matrix'}
          onPress={() => setTab('matrix')}
        />
      </ScrollView>

      <View style={{ flex: 1 }}>
        {tab === 'schedules' && <SchedulesScreen />}
        {tab === 'standings' && <StandingsScreen />}
        {tab === 'results' && <RaceResultsScreen />}
        {tab === 'matrix' && <SeasonMatrixScreen />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  eyebrow: { color: COLORS.accent, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  title: { color: COLORS.text, fontSize: 18, fontWeight: '800' },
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
});
