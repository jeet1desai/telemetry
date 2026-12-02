// ==============================
//  SchedulesPage — Interactive F1 Season Calendar & Local Weekend Timetables (?open=round)
// ==============================
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Countdown from '../components/Countdown.jsx';
import DashboardTopBar from '../components/DashboardTopBar.jsx';
import { ChevronRightIcon, RetryIcon } from '../components/Icons.jsx';
import { useSync } from '../context/SyncContext.jsx';
import { formatLocalSession, geometryToSvgPath, loadDashboardSchedule } from '../utils/data.js';

const SEASON_CHOICES = ['current', '2026', '2025', '2024', '2023', '2022', '2021', '2020'];

export default function SchedulesPage() {
  const { syncRevision } = useSync();
  const [searchParams, setSearchParams] = useSearchParams();
  const season = searchParams.get('season') || 'current';
  const openParam = Number(searchParams.get('open'));

  const [data, setData] = useState(null);
  const [filter, setFilter] = useState('all'); // 'all' | 'upcoming' | 'done'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const tz = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local Time';
    } catch {
      return 'Local Time';
    }
  }, []);

  const load = () => {
    setLoading(true);
    setError(null);
    loadDashboardSchedule(season)
      .then((res) => setData(res))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    document.title = 'Schedules · Apex';
    load();
  }, [season, syncRevision]);

  const activeOpenRound = useMemo(() => {
    if (Number.isInteger(openParam) && openParam > 0) return openParam;
    if (data?.next?.race?.round) return data.next.race.round;
    return data?.races?.[0]?.round || null;
  }, [openParam, data]);

  const visibleRaces = useMemo(() => {
    const races = data?.races || [];
    if (filter === 'upcoming') return races.filter((r) => !r.done);
    if (filter === 'done') return races.filter((r) => r.done);
    return races;
  }, [data, filter]);

  const toggleOpen = (round) => {
    const next = new URLSearchParams(searchParams);
    if (Number(searchParams.get('open')) === round) {
      next.delete('open');
    } else {
      next.set('open', String(round));
    }
    setSearchParams(next, { replace: true });
  };

  const handleSeasonChange = (nextSeason) => {
    const next = new URLSearchParams(searchParams);
    if (nextSeason === 'current') next.delete('season');
    else next.set('season', nextSeason);
    next.delete('open');
    setSearchParams(next);
  };

  return (
    <div className="page-shell">
      <DashboardTopBar subtitle={`${data?.season || ''} Grand Prix Schedules`.trim()} />

      <main className="page-main">
        <section className="dir-hero">
          <div>
            <p className="dir-eyebrow">WEEKEND TIMETABLE · {tz}</p>
            <h1 className="dir-title">Race Schedules</h1>
            <p className="dir-lead">
              Every Practice, Sprint, Qualifying, and Grand Prix start time converted automatically
              to your local timezone and paired with satellite track geometry.
            </p>
          </div>

          {data?.next && (
            <div className="dash-card glass sched-next-box">
              <span className="dir-metric-label">
                NEXT: R{data.next.race.round} · {data.next.session.name}
              </span>
              <Countdown target={data.next.session.iso} />
            </div>
          )}
        </section>

        <section className="dir-toolbar glass" aria-label="Schedule filters">
          <div className="dir-seasons" role="group" aria-label="Status filter">
            <button
              type="button"
              className={`pill-btn${filter === 'all' ? ' is-active' : ''}`}
              onClick={() => setFilter('all')}
            >
              All ({data?.races?.length || 0})
            </button>
            <button
              type="button"
              className={`pill-btn${filter === 'upcoming' ? ' is-active' : ''}`}
              onClick={() => setFilter('upcoming')}
            >
              Upcoming ({data?.races?.filter((r) => !r.done).length || 0})
            </button>
            <button
              type="button"
              className={`pill-btn${filter === 'done' ? ' is-active' : ''}`}
              onClick={() => setFilter('done')}
            >
              Completed ({data?.races?.filter((r) => r.done).length || 0})
            </button>
          </div>

          <select
            className="dir-select"
            aria-label="Season"
            value={season}
            onChange={(e) => handleSeasonChange(e.target.value)}
          >
            {SEASON_CHOICES.map((y) => (
              <option key={y} value={y}>
                {y === 'current' ? 'Current Season' : `${y} Season`}
              </option>
            ))}
          </select>
        </section>

        {loading && !data ? (
          <div className="sched-list">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="dash-card glass dash-skel" style={{ height: 84 }} />
            ))}
          </div>
        ) : error ? (
          <div className="dir-state glass">
            <p>Could not load schedules: {error}</p>
            <button type="button" className="btn btn-primary" onClick={load}>
              <RetryIcon />
              <span>Retry</span>
            </button>
          </div>
        ) : (
          <div className="sched-list">
            {visibleRaces.map((r) => {
              const isOpen = activeOpenRound === r.round;
              const isNextRace = data?.next?.race?.round === r.round;
              const svgPath = r.circuit?.geometry
                ? geometryToSvgPath(r.circuit.geometry, 140, 72, 8)
                : '';

              return (
                <article
                  key={r.round}
                  className={`sched-item glass${isOpen ? ' is-open' : ''}${isNextRace ? ' is-next' : ''}`}
                >
                  <button
                    type="button"
                    className="sched-row-btn"
                    aria-expanded={isOpen}
                    onClick={() => toggleOpen(r.round)}
                  >
                    <span className="sched-round">R{String(r.round).padStart(2, '0')}</span>

                    <div className="sched-svg-mini" aria-hidden="true">
                      {svgPath ? (
                        <svg viewBox="0 0 140 72" className="track-svg">
                          <path d={svgPath} />
                        </svg>
                      ) : (
                        <span className="sched-no-svg">—</span>
                      )}
                    </div>

                    <div className="sched-meta">
                      <div className="sched-title-line">
                        <h2>{r.raceName}</h2>
                        {isNextRace ? (
                          <span className="dash-badge-accent">NEXT UP</span>
                        ) : r.done ? (
                          <span className="dash-badge-done">COMPLETED</span>
                        ) : (
                          <span className="dash-badge-upcoming">UPCOMING</span>
                        )}
                      </div>
                      <p>
                        {r.circuit?.name || r.jolpicaCircuit?.circuitName} ·{' '}
                        {r.jolpicaCircuit?.Location?.locality},{' '}
                        {r.jolpicaCircuit?.Location?.country}
                      </p>
                    </div>

                    <div className="sched-date-col">
                      <strong>{formatLocalSession(r.raceIso)}</strong>
                      <span>{r.sessions.length} sessions</span>
                    </div>

                    <ChevronRightIcon size={18} />
                  </button>

                  {isOpen && (
                    <div className="sched-drawer">
                      <div className="sched-drawer-grid">
                        <ul className="dash-session-list">
                          {r.sessions.map((s) => {
                            const isNextSess = isNextRace && data?.next?.session?.name === s.name;
                            const isPastSess = new Date(s.iso).getTime() < Date.now();
                            return (
                              <li
                                key={s.name}
                                className={`dash-session-row${isNextSess ? ' is-next' : ''}${
                                  isPastSess ? ' is-past' : ''
                                }`}
                              >
                                <span className="dash-sess-name">
                                  {isNextSess && <i className="dash-live-dot" aria-hidden="true" />}
                                  {s.name}
                                </span>
                                <span className="dash-sess-time">{formatLocalSession(s.iso)}</span>
                              </li>
                            );
                          })}
                        </ul>

                        <div className="sched-drawer-side">
                          {r.circuit && (
                            <dl className="sched-stats">
                              <div>
                                <dt>Length</dt>
                                <dd>
                                  {r.circuit.length != null
                                    ? `${(r.circuit.length / 1000).toFixed(3)} km`
                                    : '—'}
                                </dd>
                              </div>
                              <div>
                                <dt>Altitude</dt>
                                <dd>
                                  {r.circuit.altitude != null ? `${r.circuit.altitude} m` : '—'}
                                </dd>
                              </div>
                              <div>
                                <dt>Telemetry</dt>
                                <dd>{r.circuit.telemetrySupported ? 'OpenF1 3D' : 'Map Only'}</dd>
                              </div>
                            </dl>
                          )}

                          <div className="dash-actions">
                            {r.circuit?.slug && (
                              <Link to={`/circuit/${r.circuit.slug}`} className="btn btn-primary">
                                Open on 3D Globe
                              </Link>
                            )}
                            {r.done && (
                              <Link
                                to={`/dashboard/races/${r.round}${
                                  season !== 'current' ? `?season=${season}` : ''
                                }`}
                                className="btn btn-ghost"
                              >
                                Race Classification
                              </Link>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
