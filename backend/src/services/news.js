// ==============================
//  F1 RSS News Ingestion, Full-Article Caching & PostgreSQL Queries
// ==============================
import Parser from 'rss-parser';
import { pool } from '../db/pool.js';
import { logWarn } from '../utils/logger.js';

export const NEWS_SOURCES = [
  {
    slug: 'bbc-sport',
    name: 'BBC Sport',
    feedUrl: 'https://feeds.bbci.co.uk/sport/formula1/rss.xml',
  },
  {
    slug: 'motorsport',
    name: 'Motorsport.com',
    feedUrl: 'https://www.motorsport.com/rss/f1/news/',
  },
  {
    slug: 'autosport',
    name: 'Autosport',
    feedUrl: 'https://www.autosport.com/rss/f1/news/',
  },
  {
    slug: 'racefans',
    name: 'RaceFans',
    feedUrl: 'https://www.racefans.net/feed/',
  },
  {
    slug: 'planetf1',
    name: 'PlanetF1',
    feedUrl: 'https://www.planetf1.com/rss',
  },
  {
    slug: 'the-race',
    name: 'The Race',
    feedUrl: 'https://www.the-race.com/feed/',
  },
  {
    slug: 'gpfans',
    name: 'GPfans',
    feedUrl: 'https://www.gpfans.com/en/rss.xml',
  },
];

const parser = new Parser({
  customFields: {
    item: [
      ['media:content', 'mediaContent'],
      ['media:thumbnail', 'mediaThumbnail'],
    ],
  },
});

const MAX_SUMMARY = 280;
export const NEWS_PAGE_SIZE = 24;

let initialSyncPromise = null;
let backfilledOnce = false;
const contentFetchAttempted = new Set();

function makeSlug(title, id) {
  const base = String(title || 'f1-story')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72)
    .replace(/-+$/, '');
  return `${base || 'story'}-${id}`;
}

export function classifyCategory(title = '', summary = '') {
  const txt = `${title} ${summary}`.toLowerCase();
  if (/(qualifying|pole\b|\bq1\b|\bq2\b|\bq3\b|shootout|grid penalty|front row)/.test(txt)) {
    return 'Qualifying';
  }
  if (/(race report|grand prix|winner|victory|chequered|podium|verdict|takes win)/.test(txt)) {
    return 'Race Report';
  }
  if (
    /(technical|\bdrs\b|engine|power unit|aerodynamic|floor|wing|upgrade|regulation|2026|2030|chassis|tyre|pirelli)/.test(
      txt
    )
  ) {
    return 'Technical';
  }
  if (/(contract|sign|deal|seat|transfer|line-up|retire|replaces|joins)/.test(txt)) {
    return 'Driver Market';
  }
  if (
    /(breaking|confirms?|official|\bfia\b|stewards|penalty|disqualified|investigation|banned)/.test(
      txt
    )
  ) {
    return 'Breaking';
  }
  return 'Analysis';
}

function estimateReadMinutes(text) {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / 210));
}

function decodeEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#0?39;|&#8217;|&#8216;/gi, "'")
    .replace(/&rsquo;|&lsquo;/gi, "'")
    .replace(/&ldquo;|&rdquo;|&#8220;|&#8221;/gi, '"')
    .replace(/&ndash;|&mdash;|&#8211;|&#8212;/gi, '–')
    .replace(/&hellip;|&#8230;/gi, '…')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function stripHtml(html) {
  return decodeEntities(String(html || '').replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .replace(/\s+([’']s\b|[.,!?;:])/g, '$1')
    .trim();
}

const NOISE_PARA_RE =
  /(cookie|privacy policy|terms of service|subscribe|newsletter|sign up|advertisement|skip to|all rights reserved|read more:|follow us on|©\s*20)/i;

function extractParagraphsFromHtml(html) {
  if (!html || typeof html !== 'string') return [];
  let scope = html;
  const artMatch = /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html);
  if (artMatch) scope = artMatch[1];

  const cleaned = scope.replace(
    /<(script|style|noscript|svg|header|footer|nav|aside|figcaption|form)\b[^>]*>[\s\S]*?<\/\1>/gi,
    ' '
  );

  const rawParagraphs = [...cleaned.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((m) =>
    stripHtml(m[1])
  );
  const seen = new Set();
  const kept = [];

  for (const p of rawParagraphs) {
    if (p.length < 40 || NOISE_PARA_RE.test(p)) continue;
    if (/^[a-z0-9_'.,\s\[\]]{1,40}[;{}()]/.test(p)) continue;
    if (seen.has(p)) continue;
    seen.add(p);
    kept.push(p);
    if (kept.length >= 16) break;
  }
  return kept;
}

function extractTeaser(item) {
  const raw = item.contentSnippet || item.summary || item.content || item['content:encoded'] || '';
  const text = stripHtml(raw);
  if (!text) return null;
  if (text.length <= MAX_SUMMARY) return text;
  return `${text.slice(0, MAX_SUMMARY).replace(/\s+\S*$/, '')}…`;
}

function extractRssBody(item) {
  const html = item['content:encoded'] || item.content || '';
  const paras = extractParagraphsFromHtml(html);
  if (paras.length >= 2) return paras.join('\n\n');
  const plain = stripHtml(html || item.summary || item.contentSnippet || '');
  return plain.length > MAX_SUMMARY ? plain : null;
}

function extractImageUrl(item) {
  const candidates = [
    item.enclosure?.type?.startsWith('image') ? item.enclosure.url : undefined,
    item.mediaContent?.$?.url,
    item.mediaThumbnail?.$?.url,
    /<img[^>]+src=["']([^"']+)["']/i.exec(item['content:encoded'] ?? item.content ?? '')?.[1],
  ];
  return candidates.find((u) => typeof u === 'string' && /^https?:\/\//.test(u)) || null;
}

async function parseFeed(xml) {
  const feed = await parser.parseString(xml);
  const now = Date.now();
  const articles = [];

  for (const item of feed.items || []) {
    const title = stripHtml(item.title || '');
    const url = String(item.link || '').trim();
    if (!title || !/^https?:\/\//.test(url)) continue;

    const parsed = new Date(item.isoDate || item.pubDate || now);
    const publishedAt =
      Number.isNaN(parsed.getTime()) || parsed.getTime() > now ? new Date(now) : parsed;

    const summary = extractTeaser(item);
    const content = extractRssBody(item);
    const category = classifyCategory(title, summary || '');
    const readMinutes = estimateReadMinutes(content || summary || title);

    articles.push({
      title,
      url,
      summary,
      content,
      category,
      readMinutes,
      imageUrl: extractImageUrl(item),
      publishedAt,
    });
  }
  return articles;
}

async function fetchXml(url) {
  const res = await fetch(url, {
    headers: {
      'user-agent': 'Apex/1.0 (+unofficial F1 hub)',
      accept: 'application/rss+xml, application/xml, text/xml, */*',
    },
    signal: AbortSignal.timeout(10000),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

/** Pull RSS feeds from configured F1 publishers and upsert into PostgreSQL. */
export async function ingestNews() {
  const reports = await Promise.all(
    NEWS_SOURCES.map(async (src) => {
      try {
        const { rows } = await pool.query(
          `INSERT INTO news_sources (slug, name, feed_url)
           VALUES ($1, $2, $3)
           ON CONFLICT (slug) DO UPDATE SET
             name = EXCLUDED.name,
             feed_url = EXCLUDED.feed_url
           RETURNING id`,
          [src.slug, src.name, src.feedUrl]
        );
        const sourceId = rows[0].id;
        const articles = await parseFeed(await fetchXml(src.feedUrl));
        const deduped = [...new Map(articles.map((a) => [a.url, a])).values()];
        let inserted = 0;

        if (deduped.length > 0) {
          const r = await pool.query(
            `INSERT INTO news_articles (source_id, category, title, url, summary, content, read_minutes, image_url, published_at)
             SELECT $1, u.category, u.title, u.url, u.summary, u.content, u.read_minutes, u.image_url, u.published_at
             FROM UNNEST(
               $2::varchar[],
               $3::text[],
               $4::text[],
               $5::text[],
               $6::text[],
               $7::int[],
               $8::text[],
               $9::timestamptz[]
             ) AS u(category, title, url, summary, content, read_minutes, image_url, published_at)
             ON CONFLICT (url) DO NOTHING
             RETURNING id, title`,
            [
              sourceId,
              deduped.map((a) => a.category),
              deduped.map((a) => a.title),
              deduped.map((a) => a.summary),
              deduped.map((a) => a.content),
              deduped.map((a) => a.readMinutes),
              deduped.map((a) => a.imageUrl),
              deduped.map((a) => a.publishedAt),
            ]
          );
          inserted = r.rows.length;
          if (inserted > 0) {
            await pool.query(
              `UPDATE news_articles AS na
               SET slug = u.slug
               FROM UNNEST($1::bigint[], $2::text[]) AS u(id, slug)
               WHERE na.id = u.id`,
              [r.rows.map((row) => row.id), r.rows.map((row) => makeSlug(row.title, row.id))]
            );
          }
        }
        return {
          source: src.slug,
          name: src.name,
          fetched: articles.length,
          inserted,
        };
      } catch (err) {
        logWarn('news', `Feed fetch failed (${src.slug}: ${src.feedUrl})`, err);
        return {
          source: src.slug,
          name: src.name,
          fetched: 0,
          inserted: 0,
          error: err.message,
        };
      }
    })
  );
  return reports;
}

async function backfillNewsSlugsAndCategories() {
  if (backfilledOnce) return;
  backfilledOnce = true;

  // Run one-time classification pass if existing rows have default 'Analysis' without slug or mixed categories
  const stats = await pool.query(
    'SELECT COUNT(*) FILTER (WHERE slug IS NULL)::int AS no_slug, COUNT(DISTINCT category)::int AS cats FROM news_articles'
  );
  const needAll = stats.rows[0].cats <= 1 || stats.rows[0].no_slug > 0;
  const { rows } = await pool.query(
    needAll
      ? 'SELECT id::text, title, summary, content, slug FROM news_articles LIMIT 1000'
      : 'SELECT id::text, title, summary, content, slug FROM news_articles WHERE slug IS NULL OR category IS NULL LIMIT 500'
  );
  for (const r of rows) {
    const slug = r.slug || makeSlug(r.title, r.id);
    const cat = classifyCategory(r.title, r.summary || '');
    const mins = estimateReadMinutes(r.content || r.summary || r.title);
    await pool.query(
      'UPDATE news_articles SET slug = $1, category = $2, read_minutes = COALESCE(read_minutes, $3) WHERE id = $4',
      [slug, cat, mins, r.id]
    );
  }
}

/** Ensure PostgreSQL has initial news seeded and slugged before serving queries. */
export async function ensureInitialNewsSeeded() {
  const countRes = await pool.query('SELECT COUNT(*)::int AS cnt FROM news_articles');
  if (countRes.rows[0].cnt > 0) {
    await backfillNewsSlugsAndCategories();
    return false;
  }
  if (!initialSyncPromise) {
    initialSyncPromise = ingestNews()
      .catch((err) => {
        console.warn('Initial news seed notice:', err.message);
      })
      .finally(() => {
        initialSyncPromise = null;
      });
  }
  await initialSyncPromise;
  return true;
}

export async function getNewsArticles({
  source = null,
  category = null,
  q = null,
  page = 1,
  limit = NEWS_PAGE_SIZE,
} = {}) {
  await ensureInitialNewsSeeded();
  const safeLimit = Math.max(1, Math.min(Number(limit) || NEWS_PAGE_SIZE, 50));
  const safePage = Math.max(1, Number(page) || 1);
  const offset = (safePage - 1) * safeLimit;
  const qPattern = q && q.trim() ? `%${q.trim()}%` : null;

  const { rows } = await pool.query(
    `SELECT a.id::text, a.slug, a.category, a.title, a.url, a.summary,
            COALESCE(a.read_minutes, 1) AS "readMinutes",
            (a.content IS NOT NULL AND LENGTH(a.content) >= 280) AS "hasFullContent",
            a.image_url AS "imageUrl",
            a.published_at AS "publishedAt",
            s.name AS "sourceName",
            s.slug AS "sourceSlug"
     FROM news_articles a
     INNER JOIN news_sources s ON s.id = a.source_id
     WHERE ($1::text IS NULL OR s.slug = $1)
       AND ($2::text IS NULL OR LOWER(a.category) = LOWER($2))
       AND ($3::text IS NULL OR a.title ILIKE $3 OR COALESCE(a.summary, '') ILIKE $3)
     ORDER BY a.published_at DESC
     LIMIT $4 OFFSET $5`,
    [source || null, category || null, qPattern, safeLimit + 1, offset]
  );

  const catRes = await pool.query(
    `SELECT COALESCE(category, 'Analysis') AS category, COUNT(*)::int AS count
     FROM news_articles
     GROUP BY COALESCE(category, 'Analysis')
     ORDER BY count DESC`
  );

  return {
    page: safePage,
    hasMore: rows.length > safeLimit,
    articles: rows.slice(0, safeLimit),
    categories: catRes.rows,
  };
}

/**
 * Fetch a single article by slug or numeric ID from PostgreSQL, enriching full readable
 * paragraphs from the publisher page once when only a short RSS teaser was stored.
 */
export async function getNewsArticleBySlugOrId(slugOrId) {
  await ensureInitialNewsSeeded();
  const key = String(slugOrId || '').trim();
  if (!key) return null;

  const isNumeric = /^\d+$/.test(key);
  const { rows } = await pool.query(
    `SELECT a.id::text, a.source_id, a.slug, a.category, a.title, a.url, a.summary, a.content,
            COALESCE(a.read_minutes, 1) AS "readMinutes",
            a.image_url AS "imageUrl",
            a.published_at AS "publishedAt",
            s.name AS "sourceName",
            s.slug AS "sourceSlug"
     FROM news_articles a
     INNER JOIN news_sources s ON s.id = a.source_id
     WHERE a.slug = $1 OR ($2::boolean AND a.id = $3::bigint)
     LIMIT 1`,
    [key, isNumeric, isNumeric ? key : 0]
  );

  const article = rows[0];
  if (!article) return null;

  let content = article.content || '';
  let imageUrl = article.imageUrl;
  let readMinutes = article.readMinutes || 1;
  let sourceType = 'database';

  if (content.length < 280 && !contentFetchAttempted.has(article.id)) {
    contentFetchAttempted.add(article.id);
    try {
      const res = await fetch(article.url, {
        headers: {
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          accept: 'text/html,application/xhtml+xml',
        },
        signal: AbortSignal.timeout(8500),
      });
      if (res.ok) {
        const html = await res.text();
        const extracted = extractParagraphsFromHtml(html);
        if (extracted.length >= 2) {
          const joined = extracted.join('\n\n');
          if (joined.length > content.length) {
            content = joined;
            readMinutes = estimateReadMinutes(content);
            sourceType = 'enriched';
          }
        }
        const og =
          /property=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1] ||
          /content=["']([^"']+)["'][^>]+property=["']og:image["']/i.exec(html)?.[1];
        const isTinyThumb = !imageUrl || /-\d{2,3}x\d{2,3}\./.test(imageUrl);
        if (og && /^https?:\/\//.test(og) && isTinyThumb) {
          imageUrl = og;
        }
        if (content.length >= 280 || imageUrl !== article.imageUrl) {
          await pool.query(
            `UPDATE news_articles
             SET content = COALESCE(NULLIF($1, ''), content),
                 read_minutes = $2,
                 image_url = COALESCE(NULLIF($3, ''), image_url)
             WHERE id = $4`,
            [content, readMinutes, imageUrl || '', article.id]
          );
        }
      }
    } catch {
      /* Publisher blocked or timed out; serve stored RSS summary + external link gracefully */
    }
  }

  const paragraphs = content
    ? content
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
    : article.summary
      ? [article.summary]
      : [];

  const relRes = await pool.query(
    `SELECT a.id::text, a.slug, a.category, a.title, a.url, a.summary,
            a.image_url AS "imageUrl",
            a.published_at AS "publishedAt",
            s.name AS "sourceName",
            s.slug AS "sourceSlug"
     FROM news_articles a
     INNER JOIN news_sources s ON s.id = a.source_id
     WHERE a.id <> $1::bigint
     ORDER BY (a.category = $2)::int DESC, a.published_at DESC
     LIMIT 4`,
    [article.id, article.category]
  );

  return {
    id: article.id,
    slug: article.slug,
    category: article.category || classifyCategory(article.title, article.summary || ''),
    title: article.title,
    url: article.url,
    summary: article.summary,
    paragraphs,
    hasFullContent: paragraphs.length >= 2 && content.length >= 280,
    readMinutes,
    imageUrl,
    publishedAt: article.publishedAt,
    sourceName: article.sourceName,
    sourceSlug: article.sourceSlug,
    cacheSource: sourceType,
    related: relRes.rows,
  };
}

export async function getNewsSources() {
  const { rows } = await pool.query(
    `SELECT s.slug, s.name, COUNT(a.id)::int AS "articleCount"
     FROM news_sources s
     LEFT JOIN news_articles a ON a.source_id = s.id
     WHERE s.enabled = TRUE
     GROUP BY s.id, s.slug, s.name
     ORDER BY s.name ASC`
  );
  return rows;
}
