// ==============================
//  AboutScreen — Apex F1 Architecture, Credits & Data Sync
// ==============================
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GlassCard } from '../../components/Primitives';
import { useSync } from '../../context/SyncContext';
import { COLORS, RADIUS, SPACING } from '../../theme/tokens';

export function AboutScreen() {
  const { syncing, lastSyncedAt, syncError, triggerSync } = useSync();

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.body}>
      <GlassCard style={styles.card}>
        <Text style={styles.eyebrow}>MOBILE PITWALL CLIENT</Text>
        <Text style={styles.title}>APEX F1 Telemetry</Text>
        <Text style={styles.lead}>
          Full mobile companion to the Apex F1 Telemetry web platform — bringing 78 historical
          tracks, OpenF1 2023–2026 lap & race replays, SignalR real-time timing, championship
          standings, FIA car upgrades, and steward PDFs to iOS & Android.
        </Text>
      </GlassCard>

      <GlassCard style={styles.card}>
        <Text style={styles.sectionTitle}>DATA SYNC</Text>
        <View style={styles.kvRow}>
          <Text style={styles.kvKey}>Last DB Sync</Text>
          <Text style={styles.kvVal}>
            {lastSyncedAt ? new Date(lastSyncedAt).toLocaleTimeString() : 'Not run yet'}
          </Text>
        </View>
        {syncError ? <Text style={styles.errText}>{syncError}</Text> : null}

        <Pressable onPress={() => void triggerSync()} disabled={syncing} style={styles.primaryBtn}>
          <Ionicons name="sync-outline" size={16} color={COLORS.onAccent} />
          <Text style={styles.primaryText}>{syncing ? 'Syncing…' : 'Sync Post-Race Data'}</Text>
        </Pressable>
      </GlassCard>

      <GlassCard style={styles.card}>
        <Text style={styles.sectionTitle}>DATA SOURCES</Text>
        <Text style={styles.bullet}>• OpenF1 API & PostgreSQL cached race telemetry (2023–2026)</Text>
        <Text style={styles.bullet}>• Formula 1 Live Timing SignalR Core WebSocket feed</Text>
        <Text style={styles.bullet}>• Jolpica-F1 & Ergast historical championship database</Text>
        <Text style={styles.bullet}>• Official FIA Car Presentation Submissions & Steward PDFs</Text>
        <Text style={styles.bullet}>• Paddock RSS feeds with full article persistence</Text>
      </GlassCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  body: { padding: SPACING.md, gap: SPACING.md, paddingBottom: 32 },
  card: { gap: 10 },
  eyebrow: { color: COLORS.accent, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  title: { color: COLORS.text, fontSize: 22, fontWeight: '900' },
  lead: { color: COLORS.text2, fontSize: 13, lineHeight: 20 },
  sectionTitle: { color: COLORS.text3, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  kvRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  kvKey: { color: COLORS.text3, fontSize: 12 },
  kvVal: { color: COLORS.text, fontSize: 12, fontWeight: '700' },
  errText: { color: COLORS.red, fontSize: 12 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.accent,
    paddingVertical: 10,
    borderRadius: RADIUS.sm,
    marginTop: 4,
  },
  primaryText: { color: COLORS.onAccent, fontSize: 12, fontWeight: '800' },
  bullet: { color: COLORS.text2, fontSize: 12, lineHeight: 19 },
});
