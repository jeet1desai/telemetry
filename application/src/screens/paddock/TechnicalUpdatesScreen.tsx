// ==============================
//  TechnicalUpdatesScreen — FIA Car Upgrades Matrix & Submission Detail Viewer
// ==============================
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { ConstructorMark } from '../../components/CountryFlag';
import { GlassCard, PillButton, StatusState } from '../../components/Primitives';
import { useConfig } from '../../context/ConfigContext';
import { useSync } from '../../context/SyncContext';
import { COLORS, RADIUS, SPACING } from '../../theme/tokens';
import type { TechnicalUpdateItem, TechnicalUpdatesMatrix } from '../../types/apex';
import { api } from '../../utils/api';
import { getApiBaseUrl } from '../../utils/config';

function heatColor(count: number): string {
  if (!count || count <= 0) return 'rgba(255,255,255,0.03)';
  if (count <= 2) return 'rgba(204, 255, 0, 0.16)';
  if (count <= 5) return 'rgba(204, 255, 0, 0.32)';
  if (count <= 9) return 'rgba(204, 255, 0, 0.52)';
  return COLORS.accent;
}

export function TechnicalUpdatesScreen() {
  const insets = useSafeAreaInsets();
  const { serverOrigin, ready } = useConfig();
  const { syncRevision } = useSync();

  const [season, setSeason] = useState(2026);
  const [category, setCategory] = useState('');
  const [data, setData] = useState<TechnicalUpdatesMatrix | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedCell, setSelectedCell] = useState<{
    teamName: string;
    teamId: string;
    teamColor: string;
    roundMeta: TechnicalUpdatesMatrix['rounds'][number];
    items: TechnicalUpdateItem[];
  } | null>(null);
  const [pdfDocId, setPdfDocId] = useState<string | number | null>(null);

  const load = useCallback(
    async (isPull = false) => {
      if (!ready) return;
      if (isPull) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await api.loadTechnicalUpdates(serverOrigin, { season, category });
        setData(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load upgrades');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [serverOrigin, ready, season, category]
  );

  useEffect(() => {
    void load();
  }, [load, syncRevision]);

  const teams = data?.teams || [];
  const rounds = data?.rounds || [];
  const categories = data?.categories || [];
  const seasons = data?.seasons || [2026, 2025];

  return (
    <View style={styles.screen}>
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
        <View style={styles.seasonRow}>
          {seasons.map((yr) => (
            <PillButton
              key={yr}
              label={`${yr} Season`}
              active={season === yr}
              onPress={() => setSeason(yr)}
            />
          ))}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
          <PillButton
            label={`All (${categories.reduce((s, c) => s + c.count, 0)})`}
            active={category === ''}
            onPress={() => setCategory('')}
          />
          {categories.map((c) => (
            <PillButton
              key={c.category}
              label={`${c.category} (${c.count})`}
              active={category === c.category}
              onPress={() => setCategory(c.category)}
            />
          ))}
        </ScrollView>

        {loading && !data ? (
          <StatusState loading />
        ) : error && !data ? (
          <StatusState error={error} onRetry={() => void load()} />
        ) : teams.length === 0 ? (
          <StatusState emptyText={`No FIA Car Presentation Submissions recorded for ${season} yet.`} />
        ) : (
          teams.map((team) => (
            <GlassCard key={team.teamId} style={styles.teamCard}>
              <View style={styles.teamHead}>
                <ConstructorMark
                  constructorId={team.teamId}
                  constructorName={team.teamName}
                  teamColor={team.teamColor}
                />
                <Text style={styles.teamName}>{team.teamName}</Text>
                <Text style={styles.teamCount}>{team.totalUpdates} updates</Text>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.roundsStrip}
              >
                {rounds.map((r) => {
                  const items = team.rounds?.[String(r.round)] || [];
                  const count = items.length;
                  return (
                    <Pressable
                      key={r.round}
                      onPress={() =>
                        setSelectedCell({
                          teamName: team.teamName,
                          teamId: team.teamId,
                          teamColor: team.teamColor,
                          roundMeta: r,
                          items,
                        })
                      }
                      style={[
                        styles.heatCell,
                        { backgroundColor: heatColor(count) },
                        count >= 10 && { borderColor: COLORS.accent },
                      ]}
                    >
                      <Text style={[styles.heatRound, count >= 10 && { color: COLORS.onAccent }]}>
                        R{r.round}
                      </Text>
                      <Text style={[styles.heatCount, count >= 10 && { color: COLORS.onAccent }]}>
                        {count > 0 ? count : '–'}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </GlassCard>
          ))
        )}
      </ScrollView>

      {/* Submission Detail Modal */}
      <Modal
        visible={Boolean(selectedCell)}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSelectedCell(null)}
      >
        <View style={[styles.modalRoot, { paddingTop: Math.max(insets.top, 16) }]}>
          <View style={styles.modalHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.modalEyebrow}>
                {season} ROUND {selectedCell?.roundMeta.round} · {selectedCell?.items.length || 0}{' '}
                UPDATES
              </Text>
              <Text style={styles.modalTitle} numberOfLines={2}>
                {selectedCell?.teamName} — {selectedCell?.roundMeta.raceName}
              </Text>
            </View>
            <Pressable onPress={() => setSelectedCell(null)} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={COLORS.text} />
            </Pressable>
          </View>

          {selectedCell?.roundMeta.docId && (
            <Pressable
              onPress={() => setPdfDocId(selectedCell.roundMeta.docId!)}
              style={styles.pdfBtn}
            >
              <Ionicons name="document-text-outline" size={16} color={COLORS.onAccent} />
              <Text style={styles.pdfBtnText}>View Official FIA PDF</Text>
            </Pressable>
          )}

          <ScrollView contentContainerStyle={styles.modalBody} showsVerticalScrollIndicator={false}>
            {!selectedCell?.items.length ? (
              <StatusState emptyText="No component submissions recorded for this round." />
            ) : (
              selectedCell.items.map((item, idx) => (
                <GlassCard key={item.id || idx} style={styles.itemCard}>
                  <View style={styles.itemHead}>
                    <Text style={styles.itemNum}>#{item.number}</Text>
                    <Text style={styles.itemComp}>{item.component}</Text>
                  </View>
                  <View style={styles.itemTags}>
                    <Text style={styles.itemCat}>{item.category}</Text>
                    {item.reason && <Text style={styles.itemReason}>{item.reason}</Text>}
                  </View>
                  {item.differences && (
                    <View style={styles.itemSection}>
                      <Text style={styles.itemLabel}>Geometric Change</Text>
                      <Text style={styles.itemText}>{item.differences}</Text>
                    </View>
                  )}
                  {item.description && (
                    <View style={styles.itemSection}>
                      <Text style={styles.itemLabel}>How It Works</Text>
                      <Text style={styles.itemText}>{item.description}</Text>
                    </View>
                  )}
                </GlassCard>
              ))
            )}
          </ScrollView>
        </View>
      </Modal>

      {/* Embedded FIA PDF Modal */}
      <Modal
        visible={Boolean(pdfDocId)}
        animationType="slide"
        onRequestClose={() => setPdfDocId(null)}
      >
        <View style={[styles.modalRoot, { paddingTop: Math.max(insets.top, 14) }]}>
          <View style={styles.modalHead}>
            <Text style={styles.modalTitle}>Official FIA Document</Text>
            <Pressable onPress={() => setPdfDocId(null)} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={COLORS.text} />
            </Pressable>
          </View>
          {pdfDocId && (
            <WebView
              source={{ uri: `${getApiBaseUrl(serverOrigin)}/fia-docs/${pdfDocId}/pdf` }}
              style={{ flex: 1, backgroundColor: COLORS.bg }}
            />
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.bg },
  body: { padding: SPACING.md, gap: SPACING.sm, paddingBottom: 28 },
  seasonRow: { flexDirection: 'row', gap: 8 },
  catRow: { gap: 6 },
  teamCard: { gap: 10 },
  teamHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  teamName: { flex: 1, color: COLORS.text, fontSize: 15, fontWeight: '800' },
  teamCount: { color: COLORS.accent, fontSize: 12, fontWeight: '800' },
  roundsStrip: { gap: 6 },
  heatCell: {
    width: 44,
    height: 46,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.line,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  heatRound: { color: COLORS.text3, fontSize: 9, fontWeight: '700' },
  heatCount: { color: COLORS.text, fontSize: 13, fontWeight: '900' },
  modalRoot: { flex: 1, backgroundColor: COLORS.bg, paddingHorizontal: SPACING.md },
  modalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  modalEyebrow: { color: COLORS.accent, fontSize: 10, fontWeight: '800' },
  modalTitle: { color: COLORS.text, fontSize: 16, fontWeight: '900' },
  closeBtn: { padding: 4 },
  pdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: COLORS.accent,
    borderRadius: RADIUS.sm,
    paddingVertical: 10,
    marginTop: 10,
  },
  pdfBtnText: { color: COLORS.onAccent, fontSize: 12, fontWeight: '800' },
  modalBody: { paddingVertical: 12, gap: 10, paddingBottom: 32 },
  itemCard: { gap: 8 },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemNum: { color: COLORS.accent, fontSize: 12, fontWeight: '900' },
  itemComp: { flex: 1, color: COLORS.text, fontSize: 14, fontWeight: '800' },
  itemTags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  itemCat: {
    color: COLORS.textSoft,
    fontSize: 10,
    fontWeight: '700',
    backgroundColor: COLORS.fill,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 4,
  },
  itemReason: {
    color: COLORS.green,
    fontSize: 10,
    fontWeight: '700',
    backgroundColor: COLORS.greenSoft,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 4,
  },
  itemSection: { gap: 3 },
  itemLabel: { color: COLORS.text3, fontSize: 11, fontWeight: '700' },
  itemText: { color: COLORS.textSoft, fontSize: 12, lineHeight: 18 },
});
