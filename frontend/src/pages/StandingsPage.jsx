// ==============================
//  StandingsPage — Drivers & Constructors Championship Tables
// ==============================
import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import DashboardTopBar from '../components/DashboardTopBar.jsx';
import { RetryIcon } from '../components/Icons.jsx';
import { useSync } from '../context/SyncContext.jsx';
import { loadDashboardStandings } from '../utils/data.js';

const SEASONS = ['current', '2026', '2025', '2024', '2023', '2022', '2021', '2020', '2019', '2018'];

export default function StandingsPage() {
  const { syncRevision } = useSync();
  const { pathname } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const type = pathname.includes('constructors') ? 'constructors' : 'drivers';
  const season = searchParams.get('season') || 'current';

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    document.title = `${type === 'drivers' ? 'Driver' : 'Constructor'} Standings · Apex`;
    let cancelled = false;
    setLoading(true);
    setError(null);

    loadDashboardStandings(type, season)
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
  }, [type, season, reloadTick, syncRevision]);

  const matchesCurrent = Boolean(data && data.type === type && data.season === season);
  const items = matchesCurrent ? data.items || [] : [];
  const load = () => setReloadTick((n) => n + 1);
  const seasonSuffix = season !== 'current' ? `?season=${encodeURIComponent(season)}` : '';

  return (
    <div className="page-shell">
      <DashboardTopBar subtitle="World Championship Standings" />

      <main className="page-main">
        <section className="dir-hero">
          <div>
            <p className="dir-eyebrow">FIA WORLD CHAMPIONSHIP</p>
            <h1 className="dir-title">
              {type === 'drivers' ? "Drivers' Championship" : "Constructors' Championship"}
            </h1>
            <p className="dir-lead">
              Official points progression, race wins, and championship gaps stored and cached in
              PostgreSQL via the Apex REST API.
            </p>
          </div>
        </section>

        <section className="dir-toolbar glass">
          <div className="dir-seasons" role="tablist" aria-label="Championship classification">
            <Link
              to={`/dashboard/standings/drivers${seasonSuffix}`}
              className={`pill-btn dash-tab-link${type === 'drivers' ? ' is-active' : ''}`}
            >
              Drivers
            </Link>
            <Link
              to={`/dashboard/standings/constructors${seasonSuffix}`}
              className={`pill-btn dash-tab-link${type === 'constructors' ? ' is-active' : ''}`}
            >
              Constructors
            </Link>
          </div>

          <select
            className="dir-select"
            aria-label="Championship season"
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
        </section>

        {loading && !matchesCurrent ? (
          <div className="dash-card glass dash-skel" style={{ height: 420 }} />
        ) : error ? (
          <div className="dir-state glass">
            <p>Could not load standings: {error}</p>
            <button type="button" className="btn btn-primary" onClick={load}>
              <RetryIcon />
              <span>Retry</span>
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="dir-state glass">
            <p>No standings recorded for this season yet.</p>
          </div>
        ) : (
          <div className="dash-card glass dash-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th className="w-pos">Pos</th>
                  <th>{type === 'drivers' ? 'Driver' : 'Constructor'}</th>
                  {type === 'drivers' && <th className="hide-sm">Team</th>}
                  <th className="num">Wins</th>
                  <th className="num">Gap</th>
                  <th className="num">Points</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, idx) => {
                  const key =
                    type === 'drivers'
                      ? item.driver?.driverId || idx
                      : item.constructor?.constructorId || idx;
                  return (
                    <tr key={key}>
                      <td className="num-muted">{item.position}</td>
                      <td>
                        <div className="dash-tbl-entity">
                          <span className="dash-st-bar" style={{ background: item.teamColor }} />
                          <div className="dash-st-info">
                            <div className="dash-st-name">
                              {type === 'drivers' ? (
                                <>
                                  <span>{item.driver?.givenName} </span>
                                  <strong>{item.driver?.familyName}</strong>
                                  {item.driver?.code && (
                                    <span className="dash-code-pill">{item.driver.code}</span>
                                  )}
                                </>
                              ) : (
                                <strong>{item.constructor?.name}</strong>
                              )}
                            </div>
                            <div className="dash-prog">
                              <i
                                style={{ width: `${item.leaderPct}%`, background: item.teamColor }}
                              />
                            </div>
                          </div>
                        </div>
                      </td>
                      {type === 'drivers' && (
                        <td className="hide-sm text-muted">{item.constructor?.name || '—'}</td>
                      )}
                      <td className="num">{item.wins}</td>
                      <td className="num text-muted">
                        {item.gapToLeader > 0 ? `-${item.gapToLeader}` : 'LEADER'}
                      </td>
                      <td className="num dash-pts-cell">{item.points}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
