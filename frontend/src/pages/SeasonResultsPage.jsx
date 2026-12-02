// ==============================
//  SeasonResultsPage — Season-Wide Grand Prix Results Summary Matrix
// ==============================
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ConstructorMark, CountryFlag } from '../components/CountryFlag.jsx';
import DashboardTopBar from '../components/DashboardTopBar.jsx';
import { RetryIcon, SearchIcon } from '../components/Icons.jsx';
import { useSync } from '../context/SyncContext.jsx';
import { loadDashboardSeasonMatrix } from '../utils/data.js';

const SEASONS = ['current', '2026', '2025', '2024', '2023', '2022', '2021'];

function DriverMatrixCell({ entry, divider = false }) {
  if (!entry) {
    return (
      <td className={`gp-cell gp-cell-empty${divider ? ' gp-col-divider' : ''}`}>
        <span>—</span>
      </td>
    );
  }
  return (
    <td
      className={`gp-cell gp-cell-filled${divider ? ' gp-col-divider' : ''}`}
      style={{ '--cell-color': entry.teamColor }}
      title={`${entry.givenName} ${entry.familyName} · ${entry.constructorName}`}
    >
      <div className="gp-cell-inner">
        <span className="gp-cell-bar" aria-hidden="true" />
        <ConstructorMark
          constructorId={entry.constructorId}
          constructorName={entry.constructorName}
          teamColor={entry.teamColor}
        />
        <span className="gp-driver-name">{entry.familyName}</span>
      </div>
    </td>
  );
}

export default function SeasonResultsPage() {
  const { syncRevision } = useSync();
  const [searchParams, setSearchParams] = useSearchParams();
  const season = searchParams.get('season') || 'current';

  const [data, setData] = useState(null);
  const [filter, setFilter] = useState('all'); // 'all' | 'sprint' | 'completed'
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    document.title = 'Grand Prix Results · Apex';
    let cancelled = false;
    setLoading(true);
    setError(null);

    loadDashboardSeasonMatrix(season)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [season, reloadTick, syncRevision]);

  const rows = data?.rows || [];
  const summary = data?.summary;
  const seasonQs = season !== 'current' ? `?season=${encodeURIComponent(season)}` : '';

  const visibleRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === 'sprint' && !r.hasSprint) return false;
      if (filter === 'completed' && !r.p1) return false;
      if (!q) return true;
      const hay = [
        `r${r.round}`,
        r.raceName,
        r.countryName,
        r.circuitName,
        r.sprintPole?.familyName,
        r.sprintWinner?.familyName,
        r.polePosition?.familyName,
        r.p1?.familyName,
        r.p2?.familyName,
        r.p3?.familyName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [rows, filter, query]);

  const matchesSeason = Boolean(data && data.requestedSeason === season);

  return (
    <div className="page-shell">
      <DashboardTopBar subtitle={`${data?.season || ''} Grand Prix Results`.trim()} />

      <main className="page-main gp-main">
        <section className="dir-hero">
          <div>
            <p className="dir-eyebrow">
              {data ? `${data.season} FIA FORMULA 1 SEASON MATRIX` : 'SEASON MATRIX'}
            </p>
            <h1 className="dir-title">Grand Prix Results</h1>
            <p className="dir-lead">
              Every Grand Prix weekend in one view: Sprint Pole, Sprint Winner, Qualifying Pole
              Position, and Race Podium — click any Grand Prix for full 22-car classification.
            </p>
          </div>

          {summary && (
            <div className="gp-kpis glass">
              <div className="gp-kpi">
                <strong>
                  {summary.completedRounds}/{summary.totalRounds}
                </strong>
                <span>Completed</span>
              </div>
              <div className="gp-kpi">
                <strong>{summary.sprintRounds}</strong>
                <span>Sprints</span>
              </div>
              <div className="gp-kpi">
                <strong>{summary.distinctWinners}</strong>
                <span>Winners</span>
              </div>
              <div className="gp-kpi">
                <strong>{summary.poleToWinPct}%</strong>
                <span>Pole-to-Win</span>
              </div>
            </div>
          )}
        </section>

        <section className="dir-toolbar glass" aria-label="Grand Prix Results controls">
          <div className="dir-seasons" role="group" aria-label="Round filter">
            <button
              type="button"
              className={`pill-btn${filter === 'all' ? ' is-active' : ''}`}
              onClick={() => setFilter('all')}
            >
              All Rounds ({rows.length})
            </button>
            <button
              type="button"
              className={`pill-btn${filter === 'sprint' ? ' is-active' : ''}`}
              onClick={() => setFilter('sprint')}
            >
              Sprint Weekends ({rows.filter((r) => r.hasSprint).length})
            </button>
            <button
              type="button"
              className={`pill-btn${filter === 'completed' ? ' is-active' : ''}`}
              onClick={() => setFilter('completed')}
            >
              Completed ({rows.filter((r) => r.p1).length})
            </button>
          </div>

          <div className="dash-toolbar-selects">
            <label className="gp-search-box">
              <SearchIcon size={14} />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter GP or driver…"
                aria-label="Filter Grand Prix or driver"
              />
            </label>

            <select
              className="dir-select"
              aria-label="Select season"
              value={season}
              onChange={(e) => {
                const next = new URLSearchParams(searchParams);
                if (e.target.value === 'current') next.delete('season');
                else next.set('season', e.target.value);
                setSearchParams(next);
              }}
            >
              {SEASONS.map((y) => (
                <option key={y} value={y}>
                  {y === 'current' ? 'Current Season' : `${y} Season`}
                </option>
              ))}
            </select>
          </div>
        </section>

        {loading && !matchesSeason ? (
          <div className="dash-card glass dash-skel" style={{ height: 520 }} />
        ) : error ? (
          <div className="dir-state glass">
            <p>Could not load Grand Prix Results: {error}</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setReloadTick((n) => n + 1)}
            >
              <RetryIcon />
              <span>Retry</span>
            </button>
          </div>
        ) : visibleRows.length === 0 ? (
          <div className="dir-state glass">
            <p>No Grand Prix rounds match the selected filters.</p>
          </div>
        ) : (
          <div className="dash-card glass gp-table-wrap">
            <table className="gp-matrix-table">
              <thead>
                <tr>
                  <th className="gp-th-round">Round</th>
                  <th className="gp-th-gp">Grand Prix</th>
                  <th>Sprint Pole</th>
                  <th className="gp-col-divider">Sprint Winner</th>
                  <th>Pole Position</th>
                  <th>1st</th>
                  <th>2nd</th>
                  <th>3rd</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => (
                  <tr key={row.round} className={row.p1 ? '' : 'is-upcoming'}>
                    <td className="gp-round-cell">
                      <span>R{row.round}</span>
                    </td>
                    <td className="gp-name-cell">
                      <Link
                        to={`/dashboard/races/${row.round}${seasonQs}`}
                        className="gp-name-link"
                        title={`Open Round ${row.round} full classification`}
                      >
                        <CountryFlag code={row.countryCode} label={row.countryName} />
                        <span className="gp-name-text">{row.raceName}</span>
                      </Link>
                    </td>
                    <DriverMatrixCell entry={row.sprintPole} />
                    <DriverMatrixCell entry={row.sprintWinner} divider />
                    <DriverMatrixCell entry={row.polePosition} />
                    <DriverMatrixCell entry={row.p1} />
                    <DriverMatrixCell entry={row.p2} />
                    <DriverMatrixCell entry={row.p3} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
