// ==============================
//  CircuitsDirectoryPage — Full-page searchable grid with year filters & SVG track previews
// ==============================
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import DashboardTopBar from '../components/DashboardTopBar.jsx';
import { ChevronRightIcon, RetryIcon, SearchEmptyIcon, SearchIcon } from '../components/Icons.jsx';
import { useCircuits } from '../context/CircuitsContext.jsx';
import { normalize } from '../utils/data.js';

export default function CircuitsDirectoryPage() {
  const {
    circuits,
    outlines,
    seasons,
    seasonDetails,
    loadingSeasonYear,
    seasonErrorYear,
    loadingLocations,
    locationsError,
    retryLocations,
    retrySeasons,
    ensureSeasonLoaded,
  } = useCircuits();

  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState('city'); // 'round' | 'city' | 'circuit' | 'length' | 'altitude' | 'firstgp'
  const [season, setSeason] = useState('all');

  useEffect(() => {
    document.title = 'Circuits Directory · Apex';
  }, []);

  useEffect(() => {
    if (season !== 'all') {
      ensureSeasonLoaded(season);
    }
  }, [season, ensureSeasonLoaded]);

  const seasonDetail = season !== 'all' ? seasonDetails[season] || null : null;
  const seasonIds = useMemo(
    () => (seasonDetail ? new Set(seasonDetail.circuitIds) : null),
    [seasonDetail]
  );
  const roundById = seasonDetail ? seasonDetail.roundById : null;
  const seasonLoading = season !== 'all' && loadingSeasonYear === season && !seasonDetail;
  const seasonError = season !== 'all' && seasonErrorYear === season && !seasonDetail;

  const handleSelectSeason = (yr) => {
    setSeason(yr);
    if (yr === 'all') {
      if (sortBy === 'round') setSortBy('city');
    } else {
      setSortBy('round');
    }
  };

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    let list = circuits;

    if (season !== 'all') {
      list = seasonIds ? list.filter((c) => seasonIds.has(c.id)) : [];
    }
    if (q) {
      list = list.filter((c) => c.search.includes(q));
    }

    return list.slice().sort((a, b) => {
      if (sortBy === 'round' && roundById) {
        return (roundById.get(a.id) ?? 999) - (roundById.get(b.id) ?? 999);
      }
      if (sortBy === 'circuit') return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
      if (sortBy === 'length')
        return ((b.stats && b.stats.length) || 0) - ((a.stats && a.stats.length) || 0);
      if (sortBy === 'altitude') {
        return ((b.stats && b.stats.altitude) ?? -9999) - ((a.stats && a.stats.altitude) ?? -9999);
      }
      if (sortBy === 'firstgp') {
        return ((a.stats && a.stats.firstgp) ?? 9999) - ((b.stats && b.stats.firstgp) ?? 9999);
      }
      return a.location.localeCompare(b.location, 'en', { sensitivity: 'base' });
    });
  }, [circuits, query, sortBy, season, seasonIds, roundById]);

  const summary = useMemo(() => {
    const withLength = filtered.filter((c) => c.stats && c.stats.length != null);
    const longest = withLength.reduce(
      (best, c) => (!best || c.stats.length > best.stats.length ? c : best),
      null
    );
    const highest = filtered
      .filter((c) => c.stats && c.stats.altitude != null)
      .reduce((best, c) => (!best || c.stats.altitude > best.stats.altitude ? c : best), null);
    return {
      count: filtered.length,
      longest,
      highest,
    };
  }, [filtered]);

  return (
    <div className="page-shell">
      <DashboardTopBar subtitle="GeoJSON Circuits Directory" />

      <main className="page-main">
        <section className="dir-hero">
          <div>
            <p className="dir-eyebrow">GEOJSON CIRCUIT CATALOG</p>
            <h1 className="dir-title">Every Formula 1™ Track</h1>
            <p className="dir-lead">
              Browse all mapped tracks with true-aspect GeoJSON outlines, elevation, and Grand Prix
              history. Select any circuit to fly directly to it on the satellite globe.
            </p>
          </div>

          <div className="dir-metrics">
            <div className="dir-metric glass">
              <span className="dir-metric-label">
                {season === 'all' ? 'Total' : `${season} Season`}
              </span>
              <strong className="dir-metric-val">{summary.count}</strong>
            </div>
            <div className="dir-metric glass">
              <span className="dir-metric-label">Longest</span>
              <strong className="dir-metric-val">
                {summary.longest ? `${(summary.longest.stats.length / 1000).toFixed(2)} km` : '—'}
              </strong>
              <span className="dir-metric-sub">
                {summary.longest ? summary.longest.location : ''}
              </span>
            </div>
            <div className="dir-metric glass">
              <span className="dir-metric-label">Highest</span>
              <strong className="dir-metric-val">
                {summary.highest ? `${summary.highest.stats.altitude} m` : '—'}
              </strong>
              <span className="dir-metric-sub">
                {summary.highest ? summary.highest.location : ''}
              </span>
            </div>
          </div>
        </section>

        <section className="dir-toolbar glass" aria-label="Filter and sort circuits">
          <div className="search-field dir-search">
            <SearchIcon />
            <input
              type="search"
              placeholder="Filter by circuit, city or country"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Filter circuits"
            />
          </div>

          <div className="dir-seasons" role="group" aria-label="Championship season">
            <button
              type="button"
              className={`pill-btn${season === 'all' ? ' is-active' : ''}`}
              aria-pressed={season === 'all'}
              onClick={() => handleSelectSeason('all')}
            >
              All tracks · {circuits.length || '—'}
            </button>
            {seasons.slice(0, 3).map((s) => {
              const yr = String(s.year);
              const active = season === yr;
              return (
                <button
                  key={yr}
                  type="button"
                  className={`pill-btn${active ? ' is-active' : ''}`}
                  aria-pressed={active}
                  onClick={() => handleSelectSeason(yr)}
                >
                  {yr} · {s.circuitCount}
                </button>
              );
            })}
            {seasons.length > 0 && (
              <select
                className="dir-select"
                value={season}
                onChange={(e) => handleSelectSeason(e.target.value)}
                aria-label="Filter by F1 season year"
              >
                <option value="all">
                  All years ({seasons[seasons.length - 1]?.year}–{seasons[0]?.year})
                </option>
                {seasons.map((s) => (
                  <option key={s.year} value={String(s.year)}>
                    {s.year} Season — {s.circuitCount} circuits
                  </option>
                ))}
              </select>
            )}
          </div>

          <label className="dir-sort-wrap">
            <span className="sr-only">Sort circuits by</span>
            <select
              className="dir-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort circuits by"
            >
              {season !== 'all' && <option value="round">Sort: Calendar Round</option>}
              <option value="city">Sort: City (A–Z)</option>
              <option value="circuit">Sort: Circuit (A–Z)</option>
              <option value="length">Sort: Longest first</option>
              <option value="altitude">Sort: Highest altitude</option>
              <option value="firstgp">Sort: Earliest First GP</option>
            </select>
          </label>
        </section>

        {locationsError ? (
          <div className="dir-state glass">
            <p>Couldn’t load the circuits dataset from the API.</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                retryLocations();
                retrySeasons();
              }}
            >
              Try again
            </button>
          </div>
        ) : seasonError ? (
          <div className="dir-state glass">
            <p>Couldn’t load the {season} season calendar from the API.</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => ensureSeasonLoaded(season, { force: true })}
            >
              Try again
            </button>
          </div>
        ) : loadingLocations || seasonLoading ? (
          <div className="dir-grid">
            {Array.from({ length: 8 }, (_, idx) => (
              <div key={idx} className="dir-card glass dir-card-skel" aria-hidden="true">
                <div className="dir-card-svg sk" />
                <div className="sk sk-1" />
                <div className="sk sk-2" />
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="dir-state glass">
            <SearchEmptyIcon />
            <p className="list-empty-title">No circuits matched “{query.trim()}”</p>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setQuery('');
                handleSelectSeason('all');
              }}
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="dir-grid">
            {filtered.map((circuit) => {
              const s = circuit.stats;
              const round = roundById && roundById.get(circuit.id);
              return (
                <Link
                  key={circuit.id}
                  to={`/?circuit=${encodeURIComponent(circuit.slug)}`}
                  className="dir-card glass"
                >
                  <div className="dir-card-head">
                    <span className="cc cc-on">{circuit.cc}</span>
                    <span className="dir-country">{circuit.country}</span>
                    {round != null && <span className="dir-round">R{round}</span>}
                    <ChevronRightIcon size={16} />
                  </div>

                  <div className="dir-card-track" aria-hidden="true">
                    {circuit.svgPath ? (
                      <svg viewBox="0 0 120 80" className="track-svg">
                        <path d={circuit.svgPath} />
                      </svg>
                    ) : (
                      <span className="dir-no-outline">
                        {outlines ? 'Historic venue · Point on globe' : 'Track preview loading'}
                      </span>
                    )}
                  </div>

                  <div className="dir-card-info">
                    <h2 className="dir-card-city">{circuit.location}</h2>
                    <p className="dir-card-name">{circuit.name}</p>
                  </div>

                  <dl className="dir-card-stats">
                    <div>
                      <dt>Length</dt>
                      <dd>{s && s.length != null ? `${(s.length / 1000).toFixed(3)} km` : '—'}</dd>
                    </div>
                    <div>
                      <dt>Altitude</dt>
                      <dd>
                        {s && s.altitude != null
                          ? `${s.altitude < 0 ? '−' : ''}${Math.abs(s.altitude)} m`
                          : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt>First GP</dt>
                      <dd>{s && s.firstgp != null ? s.firstgp : '—'}</dd>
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
