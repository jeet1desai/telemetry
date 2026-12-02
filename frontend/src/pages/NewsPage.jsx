// ==============================
//  NewsPage — Master-Detail F1 News Hub & In-App Article Reader (/dashboard/news/:slug?)
// ==============================
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import DashboardTopBar from '../components/DashboardTopBar.jsx';
import { RetryIcon, SearchIcon } from '../components/Icons.jsx';
import { useSync } from '../context/SyncContext.jsx';
import { loadDashboardArticle, loadDashboardNews, timeAgo } from '../utils/data.js';

function catToneClass(cat) {
  const k = String(cat || '').toLowerCase();
  if (k === 'breaking') return ' is-breaking';
  if (k === 'technical') return ' is-technical';
  if (k === 'qualifying') return ' is-qualifying';
  if (k === 'race report') return ' is-race';
  return '';
}

function buildNewsUrl({ slug = '', source = '', category = '', q = '', page = 1 } = {}) {
  const qs = new URLSearchParams();
  if (source) qs.set('source', source);
  if (category) qs.set('category', category);
  if (q) qs.set('q', q);
  if (page > 1) qs.set('page', String(page));
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  return slug ? `/dashboard/news/${slug}${suffix}` : `/dashboard/news${suffix}`;
}

export default function NewsPage() {
  const { syncRevision } = useSync();
  const { slug } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const source = searchParams.get('source') || '';
  const category = searchParams.get('category') || '';
  const qParam = searchParams.get('q') || '';
  const page = Math.max(1, Number(searchParams.get('page')) || 1);

  const [searchInput, setSearchInput] = useState(qParam);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [article, setArticle] = useState(null);
  const [articleLoading, setArticleLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setSearchInput(qParam);
  }, [qParam]);

  const loadList = () => {
    setLoading(true);
    setError(null);
    loadDashboardNews({ source, category, q: qParam, page, limit: 24 })
      .then((res) => setData(res))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadList();
  }, [source, category, qParam, page, syncRevision]);

  // Debounce live search query updates
  useEffect(() => {
    if (searchInput === qParam) return undefined;
    const t = setTimeout(() => {
      const next = new URLSearchParams(searchParams);
      if (searchInput.trim()) next.set('q', searchInput.trim());
      else next.delete('q');
      next.delete('page');
      setSearchParams(next);
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput]);

  const articles = data?.articles || [];
  const sources = data?.sources || [];
  const categories = data?.categories || [];

  // Default desktop reader selection falls back to top article in feed when no slug route is open
  const targetSlug = slug || articles[0]?.slug || '';
  const preview = articles.find((a) => a.slug === targetSlug) || null;

  useEffect(() => {
    if (!targetSlug) {
      setArticle(null);
      document.title = 'F1 News · Apex';
      return undefined;
    }

    let cancelled = false;
    setArticleLoading(true);
    setCopied(false);

    loadDashboardArticle(targetSlug)
      .then((res) => {
        if (cancelled) return;
        setArticle(res);
        document.title = `${res.title} · Apex News`;
      })
      .catch(() => {
        if (!cancelled) setArticle(null);
      })
      .finally(() => {
        if (!cancelled) setArticleLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [targetSlug]);

  const updateFilter = (patch) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, String(v));
      else next.delete(k);
    }
    if (!('page' in patch)) next.delete('page');
    setSearchParams(next);
  };

  const activeDetail = article && article.slug === targetSlug ? article : preview;
  const proseParagraphs =
    article && article.slug === targetSlug && article.paragraphs?.length
      ? article.paragraphs
      : preview?.summary
        ? [preview.summary]
        : [];

  const handleCopyLink = () => {
    const shareUrl = `${window.location.origin}/dashboard/news/${targetSlug}`;
    navigator.clipboard?.writeText(shareUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className="page-shell">
      <DashboardTopBar subtitle="F1 News & Reader" />

      <main className="page-main">
        <section className="dir-hero">
          <div>
            <p className="dir-eyebrow">POSTGRESQL RSS & FULL-ARTICLE ARCHIVE</p>
            <h1 className="dir-title">Apex News Hub</h1>
            <p className="dir-lead">
              Click any headline to read full articles directly inside Apex, persisted in PostgreSQL
              across BBC Sport, Motorsport.com, Autosport, RaceFans, PlanetF1, The Race, and GPfans.
            </p>
          </div>
        </section>

        {/* Search, Publisher Select & Category Tabs */}
        <section className="filter-dock glass" aria-label="Filter F1 news">
          <div className="filter-dock-top">
            <div className="search-field filter-dock-search">
              <SearchIcon size={15} />
              <input
                type="search"
                placeholder="Search F1 stories, drivers, teams, regulations…"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                aria-label="Search news headlines"
              />
            </div>

            {sources.length > 0 && (
              <div className="filter-dock-controls">
                <select
                  className="dir-select"
                  value={source}
                  aria-label="Filter by publisher"
                  onChange={(e) => updateFilter({ source: e.target.value })}
                >
                  <option value="">All Publishers</option>
                  {sources.map((s) => (
                    <option key={s.slug} value={s.slug}>
                      {s.name} ({s.articleCount})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="filter-dock-tabs" role="group" aria-label="Filter by category">
            <button
              type="button"
              className={`filter-tab${!category ? ' is-active' : ''}`}
              onClick={() => updateFilter({ category: '' })}
            >
              <span>Latest</span>
            </button>
            {categories.map((c) => (
              <button
                key={c.category}
                type="button"
                className={`filter-tab${category === c.category ? ' is-active' : ''}`}
                onClick={() => updateFilter({ category: c.category })}
              >
                <span>{c.category}</span>
                <span className="filter-tab-cnt">{c.count}</span>
              </button>
            ))}
          </div>
        </section>

        {loading && !data ? (
          <div className="news-split">
            <div className="dash-card glass dash-skel" style={{ height: 520 }} />
            <div className="dash-card glass dash-skel" style={{ height: 520 }} />
          </div>
        ) : error ? (
          <div className="dir-state glass">
            <p>Could not load news feed: {error}</p>
            <button type="button" className="btn btn-primary" onClick={loadList}>
              <RetryIcon />
              <span>Retry</span>
            </button>
          </div>
        ) : articles.length === 0 && !activeDetail ? (
          <div className="dir-state glass">
            <p>No matching F1 stories found. Try clearing filters or syncing RSS feeds.</p>
          </div>
        ) : (
          <div className={`news-split${slug ? ' has-selection' : ''}`}>
            {/* Left Feed List Pane */}
            <section className="news-list-pane glass" aria-label="Headlines feed">
              <div className="news-list-head">
                <strong>
                  {category || 'All Stories'}
                  {source ? ` · ${sources.find((s) => s.slug === source)?.name || source}` : ''}
                </strong>
                <span>Page {page}</span>
              </div>

              <div className="news-feed-list">
                {articles.map((a) => {
                  const isSel = a.slug === targetSlug;
                  return (
                    <Link
                      key={a.id}
                      to={buildNewsUrl({
                        slug: a.slug,
                        source,
                        category,
                        q: qParam,
                        page,
                      })}
                      className={`news-feed-item${isSel ? ' is-selected' : ''}`}
                    >
                      {a.imageUrl && (
                        <img
                          src={a.imageUrl}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="news-item-thumb"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      )}

                      <div className="news-item-body">
                        <h3>{a.title}</h3>
                        <div className="news-item-meta">
                          <span className="news-item-source">
                            {a.sourceName} · {timeAgo(a.publishedAt)}
                          </span>
                          <span className={`news-cat-chip${catToneClass(a.category)}`}>
                            {a.category || 'Analysis'}
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>

              <div className="news-pager">
                {page > 1 ? (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => updateFilter({ page: page - 1 })}
                  >
                    ← Newer
                  </button>
                ) : (
                  <span />
                )}
                {data?.hasMore && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => updateFilter({ page: page + 1 })}
                  >
                    Older Stories →
                  </button>
                )}
              </div>
            </section>

            {/* Right Full-Article Reader Pane */}
            <article className="news-reader-pane glass" aria-label="Article reader">
              <button
                type="button"
                className="pill-btn news-mobile-back"
                onClick={() => navigate(buildNewsUrl({ source, category, q: qParam, page }))}
              >
                ← Back to Headlines
              </button>

              {!activeDetail ? (
                <p className="dash-subline">Select any story from the left to read details.</p>
              ) : (
                <>
                  <div className="news-reader-top">
                    <div className="news-reader-badges">
                      <span className={`news-cat-chip${catToneClass(activeDetail.category)}`}>
                        {activeDetail.category || 'Analysis'}
                      </span>
                      <span className="dash-pill">{activeDetail.sourceName}</span>
                      <span>
                        {activeDetail.publishedAt
                          ? new Date(activeDetail.publishedAt).toLocaleString(undefined, {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : ''}
                      </span>
                      {activeDetail.readMinutes ? (
                        <span>· {activeDetail.readMinutes} min read</span>
                      ) : null}
                    </div>

                    <div className="news-reader-actions">
                      <button type="button" className="pill-btn" onClick={handleCopyLink}>
                        {copied ? 'Link Copied' : 'Copy Link'}
                      </button>
                      <a
                        href={activeDetail.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="pill-btn is-active"
                      >
                        Read Original ↗
                      </a>
                    </div>
                  </div>

                  <h2 className="news-reader-title">{activeDetail.title}</h2>

                  {activeDetail.imageUrl && (
                    <img
                      src={activeDetail.imageUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="news-reader-hero"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  )}

                  {articleLoading && (!article || article.slug !== targetSlug) ? (
                    <div className="dash-skel" style={{ height: 180, borderRadius: 10 }} />
                  ) : null}

                  <div className="news-reader-prose">
                    {proseParagraphs.map((para, idx) => (
                      <p key={idx}>{para}</p>
                    ))}
                  </div>

                  <div className="news-reader-footer">
                    <span>
                      {article?.hasFullContent
                        ? 'Full article cached in PostgreSQL.'
                        : 'Publisher RSS summary shown — open original link for full coverage.'}
                    </span>
                    <a
                      href={activeDetail.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="dash-more"
                    >
                      Open on {activeDetail.sourceName} →
                    </a>
                  </div>

                  {article?.related?.length > 0 && (
                    <div className="news-related">
                      <h4>More Paddock Coverage</h4>
                      <div className="news-related-grid">
                        {article.related.map((rel) => (
                          <Link
                            key={rel.id}
                            to={buildNewsUrl({
                              slug: rel.slug,
                              source,
                              category,
                              q: qParam,
                              page,
                            })}
                            className="news-related-card"
                          >
                            <span>
                              {rel.sourceName} · {timeAgo(rel.publishedAt)}
                            </span>
                            <strong>{rel.title}</strong>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </article>
          </div>
        )}
      </main>
    </div>
  );
}
