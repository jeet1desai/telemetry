// ==============================
//  NewsScreen — F1 News Hub & In-App Article Reader
// ==============================
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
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
import { GlassCard, PillButton, StatusState } from '../../components/Primitives';
import { useConfig } from '../../context/ConfigContext';
import { useSync } from '../../context/SyncContext';
import { COLORS, RADIUS, SPACING } from '../../theme/tokens';
import type { NewsArticle } from '../../types/apex';
import { api } from '../../utils/api';
import { timeAgo } from '../../utils/telemetry';

export function NewsScreen() {
  const insets = useSafeAreaInsets();
  const { serverOrigin, ready } = useConfig();
  const { syncRevision } = useSync();

  const [source, setSource] = useState('');
  const [category, setCategory] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [categories, setCategories] = useState<Array<{ category: string; count: number }>>([]);
  const [sources, setSources] = useState<Array<{ slug: string; name: string; articleCount: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [readerArticle, setReaderArticle] = useState<NewsArticle | null>(null);
  const [readerLoading, setReaderLoading] = useState(false);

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
        const res = await api.loadDashboardNews(serverOrigin, {
          source,
          category,
          q: query,
          limit: 30,
        });
        setArticles(res.articles || []);
        setCategories(res.categories || []);
        setSources(res.sources || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load news feed');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [serverOrigin, ready, source, category, query]
  );

  useEffect(() => {
    void load();
  }, [load, syncRevision]);

  const openArticle = async (item: NewsArticle) => {
    setReaderArticle(item);
    setReaderLoading(true);
    try {
      const full = await api.loadDashboardArticle(serverOrigin, item.slug || String(item.id));
      setReaderArticle(full);
    } catch {
      /* keep preview summary fallback */
    } finally {
      setReaderLoading(false);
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
        <TextInput
          value={searchInput}
          onChangeText={setSearchInput}
          placeholder="Search F1 stories, drivers, teams…"
          placeholderTextColor={COLORS.text4}
          style={styles.searchInput}
        />

        {/* Category Pills */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
          <PillButton label="Latest" active={category === ''} onPress={() => setCategory('')} />
          {categories.map((c) => (
            <PillButton
              key={c.category}
              label={`${c.category} (${c.count})`}
              active={category === c.category}
              onPress={() => setCategory(c.category)}
            />
          ))}
        </ScrollView>

        {/* Source Pills */}
        {sources.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
            <PillButton label="All Publishers" active={source === ''} onPress={() => setSource('')} />
            {sources.map((s) => (
              <PillButton
                key={s.slug}
                label={s.name}
                active={source === s.slug}
                onPress={() => setSource(s.slug)}
              />
            ))}
          </ScrollView>
        )}

        {loading && !articles.length ? (
          <StatusState loading />
        ) : error && !articles.length ? (
          <StatusState error={error} onRetry={() => void load()} />
        ) : articles.length === 0 ? (
          <StatusState emptyText="No matching F1 stories found." />
        ) : (
          articles.map((a) => (
            <Pressable key={a.id} onPress={() => void openArticle(a)}>
              <GlassCard style={styles.articleCard}>
                {a.imageUrl ? (
                  <Image source={{ uri: a.imageUrl }} style={styles.thumb} resizeMode="cover" />
                ) : null}
                <View style={styles.metaRow}>
                  {a.category && <Text style={styles.catBadge}>{a.category.toUpperCase()}</Text>}
                  <Text style={styles.metaText}>
                    {a.sourceName || 'Apex Feed'} · {timeAgo(a.publishedAt)}
                  </Text>
                </View>
                <Text style={styles.headline}>{a.title}</Text>
                {a.summary ? (
                  <Text style={styles.summary} numberOfLines={2}>
                    {a.summary}
                  </Text>
                ) : null}
              </GlassCard>
            </Pressable>
          ))
        )}
      </ScrollView>

      {/* Full Article Reader Modal */}
      <Modal
        visible={Boolean(readerArticle)}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setReaderArticle(null)}
      >
        <View style={[styles.modalRoot, { paddingTop: Math.max(insets.top, 14) }]}>
          <View style={styles.modalHead}>
            <Text style={styles.modalPublisher} numberOfLines={1}>
              {readerArticle?.sourceName || 'Apex Article'} ·{' '}
              {timeAgo(readerArticle?.publishedAt)}
            </Text>
            <View style={styles.modalActions}>
              {readerArticle?.url && (
                <Pressable
                  onPress={() => void Linking.openURL(readerArticle.url!)}
                  style={styles.extBtn}
                >
                  <Ionicons name="open-outline" size={16} color={COLORS.accent} />
                </Pressable>
              )}
              <Pressable onPress={() => setReaderArticle(null)} style={styles.closeBtn}>
                <Ionicons name="close" size={22} color={COLORS.text} />
              </Pressable>
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.readerBody} showsVerticalScrollIndicator={false}>
            {readerArticle?.imageUrl && (
              <Image
                source={{ uri: readerArticle.imageUrl }}
                style={styles.heroImg}
                resizeMode="cover"
              />
            )}
            <Text style={styles.readerTitle}>{readerArticle?.title}</Text>
            {readerLoading && (
              <View style={styles.loaderRow}>
                <ActivityIndicator size="small" color={COLORS.accent} />
                <Text style={styles.loaderText}>Loading full article…</Text>
              </View>
            )}
            {(readerArticle?.paragraphs?.length
              ? readerArticle.paragraphs
              : readerArticle?.summary
                ? [readerArticle.summary]
                : []
            ).map((p, idx) => (
              <Text key={idx} style={styles.prose}>
                {p}
              </Text>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </View>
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
  articleCard: { gap: 8 },
  thumb: { width: '100%', height: 150, borderRadius: RADIUS.sm, backgroundColor: '#101520' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  catBadge: {
    color: COLORS.accent,
    fontSize: 10,
    fontWeight: '800',
    backgroundColor: COLORS.accentSoft,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  metaText: { color: COLORS.text3, fontSize: 11 },
  headline: { color: COLORS.text, fontSize: 16, fontWeight: '800', lineHeight: 22 },
  summary: { color: COLORS.text2, fontSize: 12, lineHeight: 18 },
  modalRoot: { flex: 1, backgroundColor: COLORS.bg, paddingHorizontal: SPACING.md },
  modalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  modalPublisher: { flex: 1, color: COLORS.accent, fontSize: 12, fontWeight: '800' },
  modalActions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  extBtn: { padding: 4 },
  closeBtn: { padding: 4 },
  readerBody: { paddingVertical: 14, gap: 12, paddingBottom: 40 },
  heroImg: { width: '100%', height: 190, borderRadius: RADIUS.md },
  readerTitle: { color: COLORS.text, fontSize: 20, fontWeight: '900', lineHeight: 26 },
  loaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  loaderText: { color: COLORS.text3, fontSize: 12 },
  prose: { color: COLORS.textSoft, fontSize: 14, lineHeight: 22 },
});
