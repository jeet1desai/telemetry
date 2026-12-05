// ==============================
//  FiaDocsScreen — Official FIA Stewards & Technical Documents + In-App PDF Viewer
// ==============================
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { GlassCard, PillButton, StatusState } from '../../components/Primitives';
import { useConfig } from '../../context/ConfigContext';
import { useSync } from '../../context/SyncContext';
import { COLORS, RADIUS, SPACING } from '../../theme/tokens';
import type { FiaDocument } from '../../types/apex';
import { api } from '../../utils/api';
import { getApiBaseUrl } from '../../utils/config';
import { timeAgo } from '../../utils/telemetry';

export function FiaDocsScreen() {
  const insets = useSafeAreaInsets();
  const { serverOrigin, ready } = useConfig();
  const { syncRevision } = useSync();

  const [season, setSeason] = useState('');
  const [event, setEvent] = useState('');
  const [category, setCategory] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');

  const [docs, setDocs] = useState<FiaDocument[]>([]);
  const [seasons, setSeasons] = useState<number[]>([]);
  const [events, setEvents] = useState<Array<{ name: string; cachedCount: number }>>([]);
  const [categories, setCategories] = useState<Array<{ category: string; count: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncingFia, setSyncingFia] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeDoc, setActiveDoc] = useState<FiaDocument | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setQuery(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(
    async (isPull = false) => {
      if (!ready) return;
      if (isPull) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await api.loadFiaDocuments(serverOrigin, {
          season,
          event,
          category,
          q: query,
        });
        setDocs(res.docs || []);
        setSeasons(res.seasons || []);
        setEvents(res.events || []);
        setCategories(res.categories || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load FIA documents');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [serverOrigin, ready, season, event, category, query]
  );

  useEffect(() => {
    void load();
  }, [load, syncRevision]);

  const handleFiaSync = async () => {
    setSyncingFia(true);
    try {
      await api.syncFiaDocuments(
        serverOrigin,
        season ? Number(season) : undefined,
        event || undefined
      );
      await load(true);
    } catch {
      /* handled cleanly */
    } finally {
      setSyncingFia(false);
    }
  };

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
        <View style={styles.searchRow}>
          <TextInput
            value={searchInput}
            onChangeText={setSearchInput}
            placeholder="Search Doc #, car #, infringement…"
            placeholderTextColor={COLORS.text4}
            style={styles.searchInput}
          />
          <Pressable onPress={() => void handleFiaSync()} disabled={syncingFia} style={styles.syncBtn}>
            {syncingFia ? (
              <ActivityIndicator size="small" color={COLORS.onAccent} />
            ) : (
              <Ionicons name="cloud-download-outline" size={16} color={COLORS.onAccent} />
            )}
          </Pressable>
        </View>

        {seasons.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
            {seasons.map((yr) => (
              <PillButton
                key={yr}
                label={`Season ${yr}`}
                active={(season || String(seasons[0])) === String(yr)}
                onPress={() => {
                  setSeason(String(yr));
                  setEvent('');
                }}
              />
            ))}
          </ScrollView>
        )}

        {events.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
            <PillButton label="All Events" active={event === ''} onPress={() => setEvent('')} />
            {events.map((ev) => (
              <PillButton
                key={ev.name}
                label={ev.name}
                active={event === ev.name}
                onPress={() => setEvent(ev.name)}
              />
            ))}
          </ScrollView>
        )}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
          <PillButton label="All Categories" active={category === ''} onPress={() => setCategory('')} />
          {categories.map((c) => (
            <PillButton
              key={c.category}
              label={`${c.category} (${c.count})`}
              active={category === c.category}
              onPress={() => setCategory(c.category)}
            />
          ))}
        </ScrollView>

        {loading && !docs.length ? (
          <StatusState loading />
        ) : error && !docs.length ? (
          <StatusState error={error} onRetry={() => void load()} />
        ) : docs.length === 0 ? (
          <StatusState emptyText="No FIA documents match the selected filters." />
        ) : (
          docs.map((doc) => (
            <Pressable key={doc.id} onPress={() => setActiveDoc(doc)}>
              <GlassCard style={styles.docCard}>
                <View style={styles.docTop}>
                  <Text style={styles.docCat}>{doc.category}</Text>
                  <Text style={styles.docEvent} numberOfLines={1}>
                    {doc.season} · {doc.event}
                  </Text>
                </View>
                <Text style={styles.docTitle}>
                  {doc.docNumber ? `Doc ${doc.docNumber} · ` : ''}
                  {doc.title}
                </Text>
                <View style={styles.docFoot}>
                  <Text style={styles.docTime}>{timeAgo(doc.publishedAt)}</Text>
                  <Text style={styles.docCta}>Open PDF →</Text>
                </View>
              </GlassCard>
            </Pressable>
          ))
        )}
      </ScrollView>

      {/* PDF Viewer Modal */}
      <Modal
        visible={Boolean(activeDoc)}
        animationType="slide"
        onRequestClose={() => setActiveDoc(null)}
      >
        <View style={[styles.modalRoot, { paddingTop: Math.max(insets.top, 14) }]}>
          <View style={styles.modalHead}>
            <Text style={styles.modalTitle} numberOfLines={1}>
              {activeDoc?.title}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              {activeDoc && (
                <Pressable
                  onPress={() =>
                    void Linking.openURL(
                      `${getApiBaseUrl(serverOrigin)}/fia-docs/${activeDoc.id}/pdf?download=1`
                    )
                  }
                >
                  <Ionicons name="download-outline" size={20} color={COLORS.accent} />
                </Pressable>
              )}
              <Pressable onPress={() => setActiveDoc(null)}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </Pressable>
            </View>
          </View>
          {activeDoc && (
            <WebView
              source={{
                uri: `${getApiBaseUrl(serverOrigin)}/fia-docs/${activeDoc.id}/pdf`,
              }}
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
  searchRow: { flexDirection: 'row', gap: 8 },
  searchInput: {
    flex: 1,
    backgroundColor: COLORS.panelSolid,
    borderWidth: 1,
    borderColor: COLORS.lineStrong,
    borderRadius: RADIUS.md,
    color: COLORS.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  syncBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: RADIUS.md,
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pills: { gap: 6 },
  docCard: { gap: 6 },
  docTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  docCat: {
    color: COLORS.accent,
    fontSize: 10,
    fontWeight: '800',
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  docEvent: { flex: 1, color: COLORS.text3, fontSize: 11 },
  docTitle: { color: COLORS.text, fontSize: 14, fontWeight: '800', lineHeight: 20 },
  docFoot: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  docTime: { color: COLORS.text4, fontSize: 11 },
  docCta: { color: COLORS.accent, fontSize: 12, fontWeight: '800' },
  modalRoot: { flex: 1, backgroundColor: COLORS.bg },
  modalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: SPACING.md,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  modalTitle: { flex: 1, color: COLORS.text, fontSize: 14, fontWeight: '800' },
});
