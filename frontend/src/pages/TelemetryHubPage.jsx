// ==============================
//  TelemetryHubPage — 2023-2026 OpenF1 Telemetry Circuits Hub (/dashboard/telemetry)
// ==============================
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import DashboardTopBar from '../components/DashboardTopBar.jsx';
import { ChevronRightIcon, RetryIcon, SearchIcon } from '../components/Icons.jsx';
import { useSync } from '../context/SyncContext.jsx';
import { geometryToSvgPath, loadDashboardTelemetryHub, normalize } from '../utils/data.js';

export default function TelemetryHubPage() {
  const { syncRevision } = useSync();
  const [tracks, setTracks] = useState([]);
  const [query, setQuery] = useState('');
  const [cachedOnly, setCachedOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = () => {
    setLoading(true);
    setError(null);
    loadDashboardTelemetryHub()
      .then((res) => setTracks(res.tracks || []))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    document.title = 'Telemetry Hub · Apex';
    load();
  }, [syncRevision]);

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    return tracks.filter((t) => {
      if (cachedOnly && t.cachedLaps === 0) return false;
      if (!q) return true;
      return normalize(`${t.location} ${t.name} ${t.country} ${t.cc}`).includes(q);
    });
  }, [tracks, query, cachedOnly]);

  const totalCachedLaps = useMemo(
    () => tracks.reduce((sum, t) => sum + (t.cachedLaps || 0), 0),
    [tracks]
  );

  return (
    <div className="page-shell">
      <DashboardTopBar subtitle="3D Satellite Telemetry Hub" />

      <main className="page-main">
        <section className="dir-hero">
          <div>
            <p className="dir-eyebrow">OPENF1 2023–2026 CAR TELEMETRY</p>
            <h1 className="dir-title">All-Driver Telemetry Lab</h1>
            <p className="dir-lead">
              Launch synchronized full-race replays (Lap 1 through Checkered Flag) aligned onto 3D
              satellite tracks with speed traces, DRS zones, throttle/brake bars, and Follow-3D
              camera.
            </p>
          </div>

          <div className="dir-metrics">
            <div className="dir-metric glass">
              <span className="dir-metric-label">TELEMETRY CIRCUITS</span>
              <strong className="dir-metric-val">{tracks.length}</strong>
            </div>
            <div className="dir-metric glass">
              <span className="dir-metric-label">CACHED LAPS IN DB</span>
              <strong className="dir-metric-val">{totalCachedLaps}</strong>
            </div>
          </div>
        </section>

        <section className="dir-toolbar glass">
          <div className="search-field dir-search">
            <SearchIcon size={16} />
            <input
              type="search"
              placeholder="Search telemetry tracks (Silverstone, Barcelona, Monaco…)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search telemetry tracks"
            />
          </div>

          <div className="dir-seasons">
            <button
              type="button"
              className={`pill-btn${!cachedOnly ? ' is-active' : ''}`}
              onClick={() => setCachedOnly(false)}
            >
              All Supported ({tracks.length})
            </button>
            <button
              type="button"
              className={`pill-btn${cachedOnly ? ' is-active' : ''}`}
              onClick={() => setCachedOnly(true)}
            >
              Instant DB Replay ({tracks.filter((t) => t.cachedLaps > 0).length})
            </button>
          </div>
        </section>

        {loading && !tracks.length ? (
          <div className="dir-grid">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="dir-card glass dash-skel" style={{ height: 250 }} />
            ))}
          </div>
        ) : error ? (
          <div className="dir-state glass">
            <p>Could not load telemetry hub: {error}</p>
            <button type="button" className="btn btn-primary" onClick={load}>
              <RetryIcon />
              <span>Retry</span>
            </button>
          </div>
        ) : (
          <div className="dir-grid">
            {filtered.map((t) => {
              const svgPath = t.geometry ? geometryToSvgPath(t.geometry, 240, 88, 10) : '';
              const toUrl = t.readySessionKey
                ? `/circuit/${t.slug}?telemetry=${t.readySessionKey}`
                : `/circuit/${t.slug}`;

              return (
                <Link key={t.id} to={toUrl} className="dir-card glass">
                  <div className="dir-card-head">
                    <span className="badge">{t.cc}</span>
                    <span className="dir-country">{t.country}</span>
                    {t.cachedLaps > 0 && <span className="dir-round">{t.cachedLaps} LAPS</span>}
                    <ChevronRightIcon size={16} />
                  </div>

                  <div className="dir-card-track">
                    {svgPath ? (
                      <svg viewBox="0 0 240 88" className="track-svg" aria-hidden="true">
                        <path d={svgPath} />
                      </svg>
                    ) : (
                      <span className="dir-no-outline">No outline</span>
                    )}
                  </div>

                  <div>
                    <h2 className="dir-card-city">{t.location}</h2>
                    <p className="dir-card-name">{t.name}</p>
                  </div>

                  <dl className="dir-card-stats">
                    <div>
                      <dt>Length</dt>
                      <dd>{t.length != null ? `${(t.length / 1000).toFixed(2)} km` : '—'}</dd>
                    </div>
                    <div>
                      <dt>Sessions</dt>
                      <dd>{t.sessionCount > 0 ? t.sessionCount : '2023–26'}</dd>
                    </div>
                    <div>
                      <dt>Mode</dt>
                      <dd>{t.readySessionKey ? 'Auto Launch' : 'Follow 3D'}</dd>
                    </div>
                  </dl>
                </Link>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
