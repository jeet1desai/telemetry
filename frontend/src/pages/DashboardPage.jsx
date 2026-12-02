// ==============================
//  DashboardPage — Pitwall Telemetry Bento Command Center (/dashboard)
// ==============================
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Countdown from '../components/Countdown.jsx';
import DashboardTopBar from '../components/DashboardTopBar.jsx';
import { ChevronRightIcon, RetryIcon } from '../components/Icons.jsx';
import { useSync } from '../context/SyncContext.jsx';
import { formatLocalSession, geometryToSvgPath, loadDashboardOverview } from '../utils/data.js';

export default function DashboardPage() {
  const { syncRevision } = useSync();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = () => {
    setLoading(true);
    setError(null);
    loadDashboardOverview()
      .then((res) => setData(res))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    document.title = 'Dashboard · Apex';
    load();
  }, [syncRevision]);

  const next = data?.next || null;
  const nextCircuit = next?.race?.circuit || null;
  const nextSvg = nextCircuit?.geometry
    ? geometryToSvgPath(nextCircuit.geometry, 320, 170, 16)
    : '';

  const totalRounds = data?.totalRounds || 0;
  const completedRounds = data?.completedRounds || 0;
  const seasonPct = totalRounds ? Math.round((completedRounds / totalRounds) * 100) : 0;

  const leaderDriver = data?.driverStandings?.[0] || null;

  return (
    <div className="page-shell dash-shell">
      <DashboardTopBar subtitle={data ? `${data.season} Pitwall Command` : 'Pitwall Command'} />

      <main className="page-main dash-main dash-overview-main">
        {loading && !data ? (
          <div className="dash-bento-top">
            <div className="dash-card glass dash-skel" style={{ height: 420 }} />
          </div>
        ) : error && !data ? (
          <div className="dir-state glass">
            <p>Could not load dashboard: {error}</p>
            <button type="button" className="btn btn-primary" onClick={load}>
              <RetryIcon />
              <span>Retry</span>
            </button>
          </div>
        ) : (
          <>
            {/* Top Pitwall KPI Ribbon */}
            <section className="dash-telemetry-strip" aria-label="Season telemetry metrics">
              <Link to="/dashboard/schedules" className="dash-stat-tile glass">
                <div className="dash-stat-top">
                  <span className="dir-metric-label">CHAMPIONSHIP SEASON</span>
                  <span className="dash-stat-tag">{seasonPct}% COMPLETE</span>
                </div>
                <div className="dash-stat-val">
                  <strong>
                    {completedRounds} / {totalRounds}
                  </strong>
                  <span>Rounds finished</span>
                </div>
                <div className="dash-prog">
                  <i
                    style={{
                      width: `${seasonPct}%`,
                      background: 'var(--accent)',
                    }}
                  />
                </div>
              </Link>

              <Link to="/dashboard/standings/drivers" className="dash-stat-tile glass">
                <div className="dash-stat-top">
                  <span className="dir-metric-label">CHAMPIONSHIP LEADER</span>
                  {leaderDriver?.driver?.code && (
                    <span className="dash-code-pill">{leaderDriver.driver.code}</span>
                  )}
                </div>
                <div className="dash-stat-val">
                  <strong>{leaderDriver ? `${leaderDriver.points} PTS` : '—'}</strong>
                  <span>
                    {leaderDriver
                      ? `${leaderDriver.driver.givenName} ${leaderDriver.driver.familyName} · ${leaderDriver.wins} wins`
                      : 'Season opening'}
                  </span>
                </div>
                <div className="dash-prog">
                  <i
                    style={{
                      width: '100%',
                      background: leaderDriver?.teamColor || 'var(--accent)',
                    }}
                  />
                </div>
              </Link>

              <Link to="/dashboard/telemetry" className="dash-stat-tile glass">
                <div className="dash-stat-top">
                  <span className="dir-metric-label">3D CAR TELEMETRY</span>
                  <span className="dash-stat-tag is-live">OPENF1 2023–26</span>
                </div>
                <div className="dash-stat-val">
                  <strong>{data.telemetryTracksCount} TRACKS</strong>
                  <span>{data.cachedTelemetryCount} tracks cached for instant replay</span>
                </div>
                <div className="dash-prog">
                  <i
                    style={{
                      width: `${
                        data.telemetryTracksCount
                          ? Math.max(
                              12,
                              Math.round(
                                (data.cachedTelemetryCount / data.telemetryTracksCount) * 100
                              )
                            )
                          : 0
                      }%`,
                      background: '#00ffa3',
                    }}
                  />
                </div>
              </Link>
            </section>

            {/* Primary Next GP Blueprint Stage */}
            <section className="dash-bento-top">
              <article className="dash-hero-stage glass">
                {next ? (
                  <>
                    <div className="dash-hero-split">
                      <div className="dash-hero-copy">
                        <div className="dash-stage-meta">
                          <span className="dash-countdown-live">
                            <i className="dash-live-dot" aria-hidden="true" />
                            <span>{next.session.name.toUpperCase()}</span>
                          </span>
                          <span className="dash-pill">
                            ROUND {next.race.round} OF {data.totalRounds}
                          </span>
                          {nextCircuit?.cc && <span className="badge">{nextCircuit.cc}</span>}
                        </div>

                        <h1 className="dash-stage-title">{next.race.raceName}</h1>
                        <p className="dash-stage-loc">
                          {nextCircuit?.name || next.race.jolpicaCircuit?.circuitName} ·{' '}
                          {next.race.jolpicaCircuit?.Location?.locality},{' '}
                          {next.race.jolpicaCircuit?.Location?.country}
                        </p>

                        <div className="dash-cd-wrap">
                          <Countdown target={next.session.iso} />
                        </div>

                        {nextCircuit && (
                          <dl className="dash-spec-chips">
                            <div>
                              <dt>Length</dt>
                              <dd>
                                {nextCircuit.length != null
                                  ? `${(nextCircuit.length / 1000).toFixed(3)} km`
                                  : '—'}
                              </dd>
                            </div>
                            <div>
                              <dt>Altitude</dt>
                              <dd>
                                {nextCircuit.altitude != null ? `${nextCircuit.altitude} m` : '—'}
                              </dd>
                            </div>
                            <div>
                              <dt>Starts (Local)</dt>
                              <dd>{formatLocalSession(next.session.iso)}</dd>
                            </div>
                          </dl>
                        )}
                      </div>

                      {nextSvg && (
                        <div className="dash-blueprint-visor">
                          <span className="dash-visor-tag">TRACK BLUEPRINT</span>
                          <svg
                            viewBox="0 0 320 170"
                            className="track-svg dash-blueprint-svg"
                            aria-hidden="true"
                          >
                            <path d={nextSvg} />
                          </svg>
                          <span className="dash-visor-foot">{nextCircuit?.location}</span>
                        </div>
                      )}
                    </div>

                    {/* Horizontal Pitwall Session Matrix */}
                    <div className="dash-slot-grid" role="list" aria-label="Weekend sessions">
                      {next.race.sessions.map((s) => {
                        const isNext = s.name === next.session.name;
                        const isPast = new Date(s.iso).getTime() < Date.now();
                        return (
                          <div
                            key={s.name}
                            role="listitem"
                            className={`dash-slot${isNext ? ' is-next' : ''}${isPast ? ' is-past' : ''}`}
                          >
                            <div className="dash-slot-head">
                              <span>{s.name}</span>
                              {isNext ? (
                                <b>NEXT</b>
                              ) : isPast ? (
                                <small>DONE</small>
                              ) : (
                                <small>SOON</small>
                              )}
                            </div>
                            <time dateTime={s.iso}>{formatLocalSession(s.iso)}</time>
                          </div>
                        );
                      })}
                    </div>

                    <div className="dash-actions">
                      {nextCircuit?.slug && (
                        <Link to={`/circuit/${nextCircuit.slug}`} className="btn btn-primary">
                          <span>Open 3D Track &amp; Telemetry</span>
                          <ChevronRightIcon size={16} />
                        </Link>
                      )}
                      <Link
                        to={`/dashboard/schedules?open=${next.race.round}`}
                        className="btn btn-ghost"
                      >
                        Full Weekend Timetable
                      </Link>
                      <Link to="/dashboard/live" className="btn btn-ghost">
                        Live Timing Tower
                      </Link>
                    </div>
                  </>
                ) : (
                  <div className="dash-empty-box">
                    <h1 className="dash-stage-title">{data.season} Season Complete</h1>
                    <p className="dash-subline">
                      All {data.totalRounds} championship rounds have finished.
                    </p>
                    <div className="dash-actions">
                      <Link to="/dashboard/standings" className="btn btn-primary">
                        Final Championship Standings
                      </Link>
                      <Link to="/dashboard/schedules" className="btn btn-ghost">
                        Review Season Calendar
                      </Link>
                    </div>
                  </div>
                )}
              </article>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
