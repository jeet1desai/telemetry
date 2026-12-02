// ==============================
//  RaceResultsPage — Grand Prix Classification & Qualifying Results
// ==============================
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import DashboardTopBar from '../components/DashboardTopBar.jsx';
import { RetryIcon } from '../components/Icons.jsx';
import { useSync } from '../context/SyncContext.jsx';
import {
  formatLocalSession,
  geometryToSvgPath,
  loadDashboardRaceDetail,
  loadDashboardSchedule,
} from '../utils/data.js';

const SEASONS = ['current', '2026', '2025', '2024', '2023', '2022', '2021'];

export default function RaceResultsPage() {
  const { syncRevision } = useSync();
  const { round = 'last' } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const season = searchParams.get('season') || 'current';

  const [tab, setTab] = useState('race'); // 'race' | 'qualifying'
  const [schedule, setSchedule] = useState([]);
  const [race, setRace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = () => {
    setLoading(true);
    setError(null);
    Promise.all([
      loadDashboardSchedule(season).catch(() => null),
      loadDashboardRaceDetail(round, season),
    ])
      .then(([sched, detail]) => {
        if (sched?.races) setSchedule(sched.races.filter((r) => r.done));
        setRace(detail);
        setTab('race');
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    document.title = 'Race Results · Apex';
    load();
  }, [round, season, syncRevision]);

  const svgPath = race?.circuit?.geometry
    ? geometryToSvgPath(race.circuit.geometry, 200, 100, 10)
    : '';
  const seasonQs = season !== 'current' ? `?season=${encodeURIComponent(season)}` : '';

  return (
    <div className="page-shell">
      <DashboardTopBar subtitle="Grand Prix Classification Center" />

      <main className="page-main">
        <section className="dir-hero">
          <div>
            <p className="dir-eyebrow">
              {race ? `${race.season} · ROUND ${race.round}` : 'RACE CLASSIFICATION'}
            </p>
            <h1 className="dir-title">{race ? race.raceName : 'Race Results'}</h1>
            {race && (
              <p className="dir-lead">
                {race.circuit?.name || race.jolpicaCircuit?.circuitName} ·{' '}
                {race.jolpicaCircuit?.Location?.locality}, {race.jolpicaCircuit?.Location?.country}{' '}
                ·{' '}
                {formatLocalSession(
                  race.time ? `${race.date}T${race.time}` : `${race.date}T00:00:00Z`
                )}
              </p>
            )}
          </div>

          {svgPath && (
            <div className="dash-card glass dash-race-svg-card">
              <svg viewBox="0 0 200 100" className="track-svg" aria-hidden="true">
                <path d={svgPath} />
              </svg>
              {race?.circuit?.slug && (
                <Link to={`/circuit/${race.circuit.slug}`} className="btn btn-primary btn-sm">
                  3D Track &amp; Telemetry
                </Link>
              )}
            </div>
          )}
        </section>

        <section className="dir-toolbar glass">
          <div className="dir-seasons" role="tablist" aria-label="Session results view">
            <button
              type="button"
              className={`pill-btn${tab === 'race' ? ' is-active' : ''}`}
              onClick={() => setTab('race')}
            >
              Race Classification
            </button>
            <button
              type="button"
              className={`pill-btn${tab === 'qualifying' ? ' is-active' : ''}`}
              disabled={!race?.qualifying?.length}
              onClick={() => setTab('qualifying')}
            >
              Qualifying ({race?.qualifying?.length || 0})
            </button>
            <Link to={`/dashboard/gp-results${seasonQs}`} className="pill-btn dash-tab-link">
              GP Results Matrix →
            </Link>
          </div>

          <div className="dash-toolbar-selects">
            {schedule.length > 0 && (
              <select
                className="dir-select"
                aria-label="Select Grand Prix round"
                value={race ? String(race.round) : ''}
                onChange={(e) => navigate(`/dashboard/races/${e.target.value}${seasonQs}`)}
              >
                {schedule.map((r) => (
                  <option key={r.round} value={String(r.round)}>
                    R{r.round} · {r.raceName}
                  </option>
                ))}
              </select>
            )}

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

        {loading && !race ? (
          <div className="dash-card glass dash-skel" style={{ height: 420 }} />
        ) : error || !race ? (
          <div className="dir-state glass">
            <p>{error || 'No race classification available for this round.'}</p>
            <button type="button" className="btn btn-primary" onClick={load}>
              <RetryIcon />
              <span>Retry</span>
            </button>
          </div>
        ) : tab === 'qualifying' ? (
          <div className="dash-card glass dash-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th className="w-pos">Pos</th>
                  <th>Driver</th>
                  <th className="hide-sm">Team</th>
                  <th className="num">Q1</th>
                  <th className="num">Q2</th>
                  <th className="num">Q3</th>
                </tr>
              </thead>
              <tbody>
                {race.qualifying.map((q) => (
                  <tr key={q.driver.driverId}>
                    <td className="num-muted">{q.position}</td>
                    <td>
                      <div className="dash-tbl-entity">
                        <span className="dash-st-bar" style={{ background: q.teamColor }} />
                        <div>
                          <span className="text-muted">{q.driver.givenName} </span>
                          <strong>{q.driver.familyName}</strong>
                        </div>
                      </div>
                    </td>
                    <td className="hide-sm text-muted">{q.constructor?.name}</td>
                    <td className="num">{q.q1 || '—'}</td>
                    <td className="num">{q.q2 || '—'}</td>
                    <td className="num dash-pts-cell">{q.q3 || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="dash-card glass dash-table-wrap">
            <table className="dash-table">
              <thead>
                <tr>
                  <th className="w-pos">Pos</th>
                  <th>Driver</th>
                  <th className="num">Grid</th>
                  <th className="num hide-sm">Laps</th>
                  <th className="num">Fastest Lap</th>
                  <th className="num">Time / Status</th>
                  <th className="num">Pts</th>
                </tr>
              </thead>
              <tbody>
                {race.results.map((r) => {
                  const isFastest = r.fastestLap?.rank === '1';
                  return (
                    <tr key={r.driver.driverId}>
                      <td className="num-muted">{r.position}</td>
                      <td>
                        <div className="dash-tbl-entity">
                          <span className="dash-st-bar" style={{ background: r.teamColor }} />
                          <div>
                            <div>
                              <span className="text-muted">{r.driver.givenName} </span>
                              <strong>{r.driver.familyName}</strong>
                            </div>
                            <div className="dash-tbl-sub">{r.constructor?.name}</div>
                          </div>
                        </div>
                      </td>
                      <td className="num">
                        <span>{r.grid || 'PL'}</span>
                        {r.gridDelta != null && r.gridDelta !== 0 && (
                          <span
                            className={`dash-delta-badge ${r.gridDelta > 0 ? 'is-up' : 'is-down'}`}
                          >
                            {r.gridDelta > 0 ? `▲${r.gridDelta}` : `▼${Math.abs(r.gridDelta)}`}
                          </span>
                        )}
                      </td>
                      <td className="num hide-sm text-muted">{r.laps}</td>
                      <td className={`num${isFastest ? ' dash-purple' : ' text-muted'}`}>
                        {r.fastestLap?.Time?.time || '—'}
                      </td>
                      <td className="num">{r.timeText}</td>
                      <td className="num dash-pts-cell">{r.points}</td>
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
