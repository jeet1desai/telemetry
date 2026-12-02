// ==============================
//  FiaDocsPage — Official FIA Stewards & Technical Documents (/dashboard/fia-docs)
// ==============================
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import DashboardTopBar from '../components/DashboardTopBar.jsx';
import { RetryIcon, SearchIcon } from '../components/Icons.jsx';
import { useSync } from '../context/SyncContext.jsx';
import { loadFiaDocuments, timeAgo } from '../utils/data.js';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');

const CAT_LABELS = {
  'Grid/Points': 'Grid & Points',
  'Session Results': 'Session Results',
  'Technical/Scrutineering': 'Technical',
  'Infringements/Decisions': 'Infringements',
  'Notices/Procedures': 'Notices',
};

const CAT_CLASS = {
  'Grid/Points': 'is-grid',
  'Session Results': 'is-results',
  'Technical/Scrutineering': 'is-tech',
  'Infringements/Decisions': 'is-infringe',
  'Notices/Procedures': 'is-notice',
};

function DocIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="8" y1="13" x2="16" y2="13" />
      <line x1="8" y1="17" x2="13" y2="17" />
    </svg>
  );
}

export default function FiaDocsPage() {
  const { syncRevision } = useSync();
  const [searchParams, setSearchParams] = useSearchParams();
  const seasonParam = searchParams.get('season') || '';
  const eventParam = searchParams.get('event') || '';
  const categoryParam = searchParams.get('category') || '';
  const qParam = searchParams.get('q') || '';

  const [searchInput, setSearchInput] = useState(qParam);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeDoc, setActiveDoc] = useState(null);

  useEffect(() => {
    setSearchInput(qParam);
  }, [qParam]);

  const fetchDocs = () => {
    setLoading(true);
    setError(null);
    loadFiaDocuments({
      season: seasonParam,
      event: eventParam,
      category: categoryParam,
      q: qParam,
    })
      .then((res) => setData(res))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchDocs();
  }, [seasonParam, eventParam, categoryParam, qParam, syncRevision]);

  useEffect(() => {
    const titleEv = data?.event || eventParam || 'FIA Documents';
    const titleYr = data?.season || seasonParam || '';
    document.title = titleYr ? `${titleYr} ${titleEv} · FIA Docs · Apex` : 'FIA Documents · Apex';
  }, [data?.season, data?.event, seasonParam, eventParam]);

  useEffect(() => {
    if (searchInput === qParam) return undefined;
    const t = setTimeout(() => {
      const next = new URLSearchParams(searchParams);
      if (searchInput.trim()) next.set('q', searchInput.trim());
      else next.delete('q');
      setSearchParams(next);
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    if (!activeDoc) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setActiveDoc(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeDoc]);

  const updateFilter = (patch) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, String(v));
      else next.delete(k);
    }
    setSearchParams(next);
  };

  const docs = data?.docs || [];
  const seasons = data?.seasons || [];
  const events = data?.events || [];
  const categories = data?.categories || [];
  const activeSeason = data?.season || seasonParam || '';
  const activeEvent = data?.event || eventParam || '';

  return (
    <div className="page-shell">
      <DashboardTopBar subtitle="FIA Official Documents" />

      <main className="page-main">
        <section className="dir-hero">
          <div>
            <p className="dir-eyebrow">
              OFFICIAL FIA DECISION DOCUMENTS · AUTO-SYNCED TO POSTGRESQL
              {data?.lastSyncedAt ? ` · SYNCED ${timeAgo(data.lastSyncedAt).toUpperCase()}` : ''}
            </p>
            <h1 className="dir-title">
              {activeSeason ? `${activeSeason} · ` : ''}
              {activeEvent || 'FIA Documents'}
            </h1>
            <p className="dir-lead">
              Steward decisions, technical scrutineering notices, starting grids, and race director
              bulletins auto-fetched from FIA.com and cached in PostgreSQL. Click any document to
              read or download its PDF.
            </p>
          </div>
        </section>

        {/* Search, Season/Event Selectors & Category Tabs */}
        <section className="filter-dock glass" aria-label="Filter FIA documents">
          <div className="filter-dock-top">
            <div className="search-field filter-dock-search">
              <SearchIcon size={15} />
              <input
                type="search"
                placeholder="Search FIA Doc #, driver car #, infringement, technical notice…"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                aria-label="Search FIA documents"
              />
            </div>

            <div className="filter-dock-controls">
              {seasons.length > 0 && (
                <select
                  className="dir-select"
                  value={activeSeason}
                  aria-label="Select championship season"
                  onChange={(e) =>
                    updateFilter({
                      season: e.target.value,
                      event: '',
                      category: '',
                    })
                  }
                >
                  {seasons.map((yr) => (
                    <option key={yr} value={yr}>
                      Season {yr}
                    </option>
                  ))}
                </select>
              )}

              {events.length > 0 && (
                <select
                  className="dir-select"
                  style={{ maxWidth: 250 }}
                  value={activeEvent}
                  aria-label="Select Grand Prix event"
                  onChange={(e) => updateFilter({ event: e.target.value, category: '' })}
                >
                  {events.map((ev) => (
                    <option key={ev.name} value={ev.name}>
                      {ev.name}
                      {ev.cachedCount > 0 ? ` (${ev.cachedCount})` : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="filter-dock-tabs" role="group" aria-label="Filter by document category">
            <button
              type="button"
              className={`filter-tab${!categoryParam ? ' is-active' : ''}`}
              onClick={() => updateFilter({ category: '' })}
            >
              <span>All Documents</span>
              {categories.length > 0 && (
                <span className="filter-tab-cnt">
                  {categories.reduce((acc, c) => acc + c.count, 0)}
                </span>
              )}
            </button>
            {categories.map((c) => (
              <button
                key={c.category}
                type="button"
                className={`filter-tab${categoryParam === c.category ? ' is-active' : ''}`}
                onClick={() => updateFilter({ category: c.category })}
              >
                <span>{CAT_LABELS[c.category] || c.category}</span>
                <span className="filter-tab-cnt">{c.count}</span>
              </button>
            ))}
          </div>
        </section>

        {loading && !docs.length ? (
          <div className="fia-grid">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="dash-card glass dash-skel" style={{ height: 124 }} />
            ))}
          </div>
        ) : error ? (
          <div className="dir-state glass">
            <p>Could not load FIA documents: {error}</p>
            <button type="button" className="btn btn-primary" onClick={fetchDocs}>
              <RetryIcon />
              <span>Retry</span>
            </button>
          </div>
        ) : docs.length === 0 ? (
          <div className="dir-state glass">
            <p>No FIA documents matched this filter. Use Sync in the navbar to refresh.</p>
          </div>
        ) : (
          <>
            <div className="fia-grid">
              {docs.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  className="fia-card glass"
                  onClick={() => setActiveDoc(doc)}
                >
                  <div className="fia-card-meta">
                    <span className="fia-card-ev">
                      <DocIcon />
                      <span>{doc.event}</span>
                    </span>
                    <time>
                      {doc.publishedAt
                        ? new Date(doc.publishedAt).toLocaleDateString(undefined, {
                            month: 'numeric',
                            day: 'numeric',
                            year: 'numeric',
                          })
                        : '—'}
                    </time>
                  </div>

                  <h2 className="fia-card-title">{doc.title}</h2>

                  <div className="fia-card-foot">
                    <span className={`fia-cat-badge ${CAT_CLASS[doc.category] || 'is-notice'}`}>
                      {doc.category}
                    </span>
                    <span className="fia-open-hint">View PDF →</span>
                  </div>
                </button>
              ))}
            </div>
          </>
        )}

        {/* In-App FIA PDF Reader Modal */}
        {activeDoc && (
          <div
            className="fia-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label={activeDoc.title}
            onClick={(e) => {
              if (e.target === e.currentTarget) setActiveDoc(null);
            }}
          >
            <div className="fia-modal glass">
              <header className="fia-modal-head">
                <div>
                  <span className={`fia-cat-badge ${CAT_CLASS[activeDoc.category] || 'is-notice'}`}>
                    {activeDoc.category}
                  </span>
                  <h3>{activeDoc.title}</h3>
                  <p>
                    {activeDoc.season} {activeDoc.event}
                    {activeDoc.publishedAt
                      ? ` · Published ${new Date(activeDoc.publishedAt).toLocaleString()}`
                      : ''}
                  </p>
                </div>

                <div className="fia-modal-actions">
                  <a
                    href={`${API_BASE}/fia-docs/${activeDoc.id}/pdf?download=1`}
                    className="pill-btn"
                  >
                    Download PDF
                  </a>
                  <a
                    href={activeDoc.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="pill-btn is-active"
                  >
                    Open on FIA ↗
                  </a>
                  <button
                    type="button"
                    className="pill-btn"
                    onClick={() => setActiveDoc(null)}
                    aria-label="Close document viewer"
                  >
                    Close
                  </button>
                </div>
              </header>

              <iframe
                title={activeDoc.title}
                src={`${API_BASE}/fia-docs/${activeDoc.id}/pdf#view=FitH`}
                className="fia-pdf-frame"
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
