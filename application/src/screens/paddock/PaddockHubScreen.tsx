// ==============================
//  PaddockHubScreen — Technical, Telemetry Lab, News, FIA Docs, Circuits & About
// ==============================
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppHeader, GlassCard } from '../../components/Primitives';
import { COLORS, SPACING } from '../../theme/tokens';

const PADDOCK_ITEMS = [
  {
    route: 'TechnicalUpdates',
    title: 'Car Upgrades Matrix',
    desc: 'Teams × Rounds FIA aero & technical presentation submissions',
    icon: 'construct-outline' as const,
  },
  {
    route: 'TelemetryHub',
    title: 'All-Driver Telemetry Lab',
    desc: 'OpenF1 2023–2026 circuits & DB-cached lap telemetry',
    icon: 'speedometer-outline' as const,
  },
  {
    tab: 'SeasonTab',
    route: 'RaceResults',
    title: 'Race Results',
    desc: 'GP & Qualifying classifications across every round',
    icon: 'trophy-outline' as const,
  },
  {
    tab: 'SeasonTab',
    route: 'SeasonMatrix',
    title: 'GP Matrix',
    desc: 'Poles, Sprints & Podiums overview matrix',
    icon: 'grid-outline' as const,
  },
  {
    route: 'News',
    title: 'F1 News Hub',
    desc: 'Motorsport, Autosport, BBC, RaceFans & full-text reader',
    icon: 'newspaper-outline' as const,
  },
  {
    route: 'FiaDocs',
    title: 'FIA Official Documents',
    desc: 'Stewards verdicts, starting grids & inline PDF viewer',
    icon: 'document-text-outline' as const,
  },
  {
    route: 'CircuitsDirectory',
    title: 'Circuits Directory (78)',
    desc: 'Every World Championship track · length, altitude & history',
    icon: 'map-outline' as const,
  },
  {
    route: 'About',
    title: 'About & Data Sync',
    desc: 'Platform architecture, data sources & database sync',
    icon: 'information-circle-outline' as const,
  },
];

export function PaddockHubScreen() {
  const insets = useSafeAreaInsets();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const navigation = useNavigation<any>();

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <AppHeader title="Paddock Hub" />

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {PADDOCK_ITEMS.map((item) => (
          <Pressable
            key={item.route}
            onPress={() =>
              'tab' in item && item.tab
                ? navigation.navigate(item.tab, { screen: item.route })
                : navigation.navigate(item.route)
            }
          >
            <GlassCard style={styles.card}>
              <View style={styles.iconWrap}>
                <Ionicons name={item.icon} size={22} color={COLORS.accent} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.cardTitle}>{item.title}</Text>
                <Text style={styles.cardDesc}>{item.desc}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={COLORS.text3} />
            </GlassCard>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  body: { padding: SPACING.md, gap: SPACING.sm, paddingBottom: 28 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconWrap: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: COLORS.accentSoft,
    borderWidth: 1,
    borderColor: COLORS.accentLine,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { color: COLORS.text, fontSize: 15, fontWeight: '800' },
  cardDesc: { color: COLORS.text3, fontSize: 12, lineHeight: 17 },
});
