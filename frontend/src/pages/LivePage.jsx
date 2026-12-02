// ==============================
//  LivePage — Ongoing F1 SignalR Core Live Timing Tower (/dashboard/live)
// ==============================
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import DashboardTopBar from '../components/DashboardTopBar.jsx';
import { GlobeIcon, RetryIcon } from '../components/Icons.jsx';
import { useCircuits } from '../context/CircuitsContext.jsx';
import { useLiveTiming } from '../hooks/useLiveTiming.js';
import {
  asList,
  buildLiveRows,
  isLiveSessionEnded,
  matchLiveCircuit,
  segmentTone,
} from '../utils/live.js';

const TRACK_FLAGS = {
  1: { label: 'Green Flag', color: '#00ffa3' },
  2: { label: 'Yellow Flag', color: '#f2c94c' },
  4: { label: 'Safety Car', color: '#ff9f1a' },
  5: { label: 'Red Flag', color: '#ff4d4f' },
  6: { label: 'Virtual Safety Car', color: '#ff9f1a' },
  7: { label: 'VSC Ending', color: '#ff9f1a' },
};

const COMPOUNDS = {
  SOFT: ['S', '#ff4d4d'],
  MEDIUM: ['M', '#f2c94c'],
  HARD: ['H', '#e8eaf0'],
  INTERMEDIATE: ['I', '#00ffa3'],
  WET: ['W', '#38bdf8'],
};

const WIND_COMPASS = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
];

function windCardinal(deg) {
  const n = Number(deg);
  if (!Number.isFinite(n)) return '';
  return WIND_COMPASS[Math.round((((n % 360) + 360) % 360) / 22.5) % 16];
}

function classifyRaceControl(m) {
  const flag = String(m?.Flag || '').toUpperCase();
  const cat = String(m?.Category || '').toUpperCase();
  const msg = String(m?.Message || '').toUpperCase();
  if (flag.includes('CHEQUERED') || msg.includes('CHEQUERED FLAG')) {
    return { label: 'CHEQUERED', tone: 'cheq' };
  }
  if (flag === 'RED' || msg.includes('RED FLAG') || msg.includes('SUSPENDED')) {
    return { label: 'RED FLAG', tone: 'red' };
  }
  if (cat.includes('SAFETYCAR') || msg.includes('SAFETY CAR') || /\bVSC\b/.test(msg)) {
    return { label: /\bVSC\b|VIRTUAL/.test(msg) ? 'VSC' : 'SAFETY CAR', tone: 'amber' };
  }
  if (flag.includes('YELLOW') || msg.includes('YELLOW FLAG')) {
    return { label: flag.includes('DOUBLE') ? '2× YELLOW' : 'YELLOW', tone: 'yellow' };
  }
  if (flag === 'BLUE' || msg.includes('BLUE FLAG')) {
    return { label: 'BLUE FLAG', tone: 'blue' };
  }
  if (
    flag === 'GREEN' ||
    flag === 'CLEAR' ||
    msg.includes('GREEN LIGHT') ||
    msg.includes('TRACK CLEAR')
  ) {
    return { label: flag === 'CLEAR' ? 'CLEAR' : 'GREEN', tone: 'green' };
  }
  if (msg.includes('TRACK LIMITS') || msg.includes('DELETED')) {
    return { label: 'TRACK LIMITS', tone: 'amber' };
  }
  if (msg.includes('INVESTIGAT') || msg.includes('PENALTY') || msg.includes('NOTED')) {
    return { label: 'STEWARDS', tone: 'red' };
  }
  if (msg.includes('PIT LANE')) {
    return { label: 'PIT LANE', tone: 'green' };
  }
  if (/\bDRS\b/.test(msg)) {
    return { label: 'DRS', tone: 'green' };
  }
  return { label: cat && cat !== 'OTHER' ? cat : 'NOTICE', tone: 'muted' };
}

function LapCell({ cell, dim = false }) {
  if (!cell) return <span className="text-muted">–</span>;
  if (typeof cell === 'string') return <span className={dim ? 'text-muted' : ''}>{cell}</span>;
  const cls = cell.overall ? 'dash-purple' : cell.pb ? 'live-pb' : '';
  return <span className={cls}>{cell.v}</span>;
}

function LastStatusCell({ r }) {
  if (r.ko) return <span className="live-state-pill is-ko">KO</span>;
  if (r.retired) return <span className="live-state-pill is-out">OUT</span>;
  if (r.stopped) return <span className="live-state-pill is-out">STOP</span>;
  if (r.inPit) return <span className="live-state-pill is-pit">IN PIT</span>;
  if (r.pitOut) return <span className="live-state-pill is-pitout">PIT OUT</span>;
  return <LapCell cell={r.last} />;
}

function MiniSectors({ sectors }) {
  return (
    <div className="live-minisec-row">
      {sectors.map((sec, idx) => {
        const segs = sec.segments.length ? sec.segments : Array(8).fill(0);
        return (
          <div key={idx} className="live-minisec-group">
            <div className="live-minisec-bars" aria-hidden="true">
              {segs.map((code, sIdx) => (
                <i key={sIdx} className={`live-seg is-${segmentTone(code)}`} />
              ))}
            </div>
            <span className="live-minisec-val">
              <LapCell cell={sec.cell} dim />
            </span>
          </div>
        );
      })}
    </div>
  );
}

function TyreRing({ compound }) {
  if (!compound) return null;
  const [letter, color] = COMPOUNDS[compound] || [compound[0], '#8b93a7'];
  return (
    <span
      className="live-tyre-ring"
      style={{ borderColor: color, color }}
      title={`${compound.toLowerCase()} compound`}
    >
      {letter}
    </span>
  );
}

function TireCell({ r }) {
  if (!r.compound) return <span className="text-muted">–</span>;
  return (
    <div className="live-tire-cell">
      <TyreRing compound={r.compound} />
      <div className="live-tire-meta">
        <span>{r.pitStops} PIT</span>
        <small>{r.stintLaps} LAP</small>
      </div>
    </div>
  );
}

export default function LivePage() {
  const { circuits } = useCircuits();
  const { state, conn, feedStatus, url, reconnect } = useLiveTiming();
  const [tab, setTab] = useState('lap');
  const [reconnecting, setReconnecting] = useState(false);

  useEffect(() => {
    document.title = 'Live Timing · Apex';
  }, []);

  const rows = useMemo(() => buildLiveRows(state), [state]);
  const info = state.SessionInfo;
  const liveCircuit = useMemo(() => matchLiveCircuit(info, circuits), [info, circuits]);
  const liveMapTo = liveCircuit ? `/circuit/${liveCircuit.slug}?live=1` : '/?live=1';
  const lap = state.LapCount;
  const clock = state.ExtrapolatedClock;
  const track = TRACK_FLAGS[String(state.TrackStatus?.Status)] || null;
  const w = state.WeatherData;
  const sessionPart = Number(state.TimingData?.SessionPart) || 0;
  const sessionType = String(info?.Type || info?.Name || '');
  const isQuali = sessionType.toLowerCase().includes('qualifying') || sessionPart > 0;
  const sessState = state.SessionStatus?.Status || info?.SessionStatus || '';
  const isEnded = isLiveSessionEnded(state);
  const messages = asList(state.RaceControlMessages?.Messages).slice().reverse().slice(0, 14);

  const tabs = isQuali
    ? [
        { id: 'lap', label: 'Lap' },
        { id: 'sector', label: 'Sector' },
        { id: 'tire', label: 'Tire' },
        { id: 'quali', label: 'Quali' },
      ]
    : [
        { id: 'lap', label: 'Lap' },
        { id: 'sector', label: 'Sector' },
        { id: 'tire', label: 'Tire' },
      ];

  const activeTab = !isQuali && tab === 'quali' ? 'lap' : tab;

  const isStreamLive = sessState === 'Started' || sessState === 'Resumed';
  const connLabel =
    conn === 'open'
      ? feedStatus === 'connected'
        ? isStreamLive
          ? 'F1 SignalR · Live'
          : `F1 SignalR · ${sessState || 'Connected'}`
        : `F1 SignalR · ${feedStatus}`
      : conn === 'connecting'
        ? 'Connecting'
        : 'Reconnecting';

  const connColor =
    conn === 'open' && !feedStatus.startsWith('error') && feedStatus !== 'reconnecting'
      ? '#00ffa3'
      : '#f2c94c';

  const handleReconnect = async () => {
    setReconnecting(true);
    try {
      await reconnect();
    } finally {
      setReconnecting(false);
    }
  };

  return (
    <div className="page-shell dash-shell">
      <DashboardTopBar subtitle="Live Timing Tower" />

      <main className="page-main dash-main">
        <section className="dir-hero live-hero">
          <div>
            <p className="dir-eyebrow">
              {info?.Meeting?.Location || 'F1 LIVE TIMING FEED'}
              {info?.Meeting?.Country?.Name ? ` · ${info.Meeting.Country.Name}` : ''}
            </p>
            <h1 className="dir-title">
              {info?.Meeting?.Name || 'Live Timing'}
              {info?.Name ? <span className="live-sess-tag"> · {info.Name}</span> : null}
            </h1>
          </div>

          <div className="live-status-strip">
            {lap?.CurrentLap != null ? (
              <div className="live-lap-pill glass">
                <strong>
                  LAP {lap.CurrentLap}
                  <span> / {lap.TotalLaps ?? '–'}</span>
                </strong>
              </div>
            ) : (
              isQuali && (
                <div className="live-lap-pill glass">
                  <strong>
                    {sessionPart > 0 ? `Q${sessionPart}` : 'QUALI'}
                    {clock?.Remaining && clock.Remaining !== '00:00:00' ? (
                      <span> · {clock.Remaining}</span>
                    ) : (
                      <span> · LIVE FEED</span>
                    )}
                  </strong>
                </div>
              )
            )}

            {track && (
              <div className="live-flag-pill glass">
                <i
                  className="live-dot"
                  style={{ background: track.color, boxShadow: `0 0 8px ${track.color}` }}
                />
                <span>{track.label}</span>
              </div>
            )}

            <div className="live-conn-pill glass" role="status">
              <i
                className="live-dot"
                style={{ background: connColor, boxShadow: `0 0 8px ${connColor}` }}
              />
              <span>{connLabel}</span>
            </div>
          </div>
        </section>

        {/* View Tabs: LAP | SECTOR | TIRE | QUALI */}
        <section className="live-tabs-bar" aria-label="Timing view switcher">
          <div className="live-tabs glass" role="tablist">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={activeTab === t.id}
                className={`live-tab${activeTab === t.id ? ' is-active' : ''}`}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="live-tabs-actions">
            <Link to={liveMapTo} className="btn btn-primary btn-sm live-3d-btn">
              <GlobeIcon size={14} />
              <span>{isEnded ? 'View 3D Circuit Map' : 'Watch Live on 3D Map'}</span>
            </Link>
            <button
              type="button"
              className="pill-btn live-reconnect-btn"
              disabled={reconnecting}
              onClick={handleReconnect}
            >
              <RetryIcon size={14} />
              <span>Refresh Feed</span>
            </button>
          </div>
        </section>

        {rows.length === 0 ? (
          <div className="dir-state glass">
            {conn === 'open' ? (
              <>
                <p>
                  <strong>Waiting for F1 SignalR session data…</strong>
                </p>
                <p className="dash-subline">
                  Connected directly to Formula 1 SignalR Core ({connLabel}). Ongoing Qualifying and
                  Race sessions stream automatically here as soon as cars hit the track.
                </p>
              </>
            ) : (
              <p>Connecting to Apex live stream ({url || '/ws/live'})…</p>
            )}
          </div>
        ) : (
          <div className="live-layout">
            <article className="dash-card glass dash-table-wrap">
              {activeTab === 'lap' && (
                <table className="dash-table live-table">
                  <thead>
                    <tr>
                      <th className="w-pos">Pos</th>
                      <th>Driver</th>
                      <th className="num">Best</th>
                      <th className="num">Interval</th>
                      <th className="num">Last</th>
                      <th className="num hide-md">Mini Sector</th>
                      <th className="num">Tire</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.num} className={r.ko || r.retired ? 'live-ko' : ''}>
                        <td className="num-muted">{r.pos}</td>
                        <td>
                          <div className="dash-tbl-entity">
                            <span className="dash-st-bar" style={{ background: r.color }} />
                            <strong className="live-tla">{r.tla}</strong>
                            <span className="live-num">{r.num}</span>
                          </div>
                        </td>
                        <td className="num">
                          <LapCell cell={r.best} />
                        </td>
                        <td className="num">
                          {r.gap || r.interval ? (
                            <div className="live-gap-stack">
                              <strong>{r.gap || '–'}</strong>
                              {r.interval ? <small>{r.interval}</small> : null}
                            </div>
                          ) : (
                            <span className="text-muted">–</span>
                          )}
                        </td>
                        <td className="num">
                          <LastStatusCell r={r} />
                        </td>
                        <td className="num hide-md">
                          <MiniSectors sectors={r.sectors} />
                        </td>
                        <td className="num">
                          <TireCell r={r} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {activeTab === 'sector' && (
                <table className="dash-table live-table">
                  <thead>
                    <tr>
                      <th className="w-pos">Pos</th>
                      <th>Driver</th>
                      <th className="num">Sector 1</th>
                      <th className="num">Sector 2</th>
                      <th className="num">Sector 3</th>
                      <th className="num hide-sm">Speed Trap</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.num} className={r.ko || r.retired ? 'live-ko' : ''}>
                        <td className="num-muted">{r.pos}</td>
                        <td>
                          <div className="dash-tbl-entity">
                            <span className="dash-st-bar" style={{ background: r.color }} />
                            <strong className="live-tla">{r.tla}</strong>
                            <span className="live-num">{r.num}</span>
                          </div>
                        </td>
                        {[0, 1, 2].map((i) => (
                          <td key={i} className="num">
                            <div className="live-sec-detail">
                              <LapCell cell={r.bestSectors[i] || r.sectors[i].cell} />
                              {r.sectors[i].cell &&
                              r.bestSectors[i] &&
                              r.sectors[i].cell.v !== r.bestSectors[i].v ? (
                                <small>Last {r.sectors[i].cell.v}</small>
                              ) : null}
                            </div>
                          </td>
                        ))}
                        <td className="num hide-sm">
                          {r.speeds.st?.v ? `${r.speeds.st.v} km/h` : '–'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {activeTab === 'tire' && (
                <table className="dash-table live-table">
                  <thead>
                    <tr>
                      <th className="w-pos">Pos</th>
                      <th>Driver</th>
                      <th className="num">Pits</th>
                      <th className="num">Laps</th>
                      <th className="num">Stints History</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.num} className={r.ko || r.retired ? 'live-ko' : ''}>
                        <td className="num-muted">{r.pos}</td>
                        <td>
                          <div className="dash-tbl-entity">
                            <span className="dash-st-bar" style={{ background: r.color }} />
                            <strong className="live-tla">{r.tla}</strong>
                            <span className="live-num">{r.num}</span>
                          </div>
                        </td>
                        <td className="num">{r.pitStops}</td>
                        <td className="num text-muted">{r.laps}</td>
                        <td className="num">
                          <div className="live-stint-list">
                            {r.stints.length === 0 ? (
                              <span className="text-muted">–</span>
                            ) : (
                              r.stints.map((st, idx) => (
                                <span key={idx} className="live-stint-chip">
                                  <TyreRing compound={st.compound} />
                                  <span>{st.laps}L</span>
                                </span>
                              ))
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {activeTab === 'quali' && (
                <table className="dash-table live-table">
                  <thead>
                    <tr>
                      <th className="w-pos">Pos</th>
                      <th>Driver</th>
                      <th className="num">Q1</th>
                      <th className="num">Q2</th>
                      <th className="num">Q3</th>
                      <th className="num">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.num} className={r.ko || r.retired ? 'live-ko' : ''}>
                        <td className="num-muted">{r.pos}</td>
                        <td>
                          <div className="dash-tbl-entity">
                            <span className="dash-st-bar" style={{ background: r.color }} />
                            <strong className="live-tla">{r.tla}</strong>
                            <span className="live-num">{r.num}</span>
                          </div>
                        </td>
                        {[0, 1, 2].map((qIdx) => (
                          <td key={qIdx} className="num">
                            {r.qualiSplits[qIdx] || <span className="text-muted">–</span>}
                          </td>
                        ))}
                        <td className="num">
                          <LastStatusCell r={r} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              <p className="live-legend">
                <span className="dash-purple">Purple</span> = overall fastest ·{' '}
                <span className="live-pb">Green</span> = personal best · Yellow = sector set · Red
                segments = pit lane
              </p>
            </article>

            <aside className="live-aside">
              {w &&
                (() => {
                  const trackDelta = Number(w.TrackTemp) - Number(w.AirTemp);
                  const humidityPct = Math.min(100, Math.max(0, Number(w.Humidity) || 0));
                  const isWet = w.Rainfall === '1';
                  const windDir = Number(w.WindDirection);
                  const cardinal = windCardinal(w.WindDirection);
                  return (
                    <article className="dash-card glass live-wx-card">
                      <div className="dash-card-head">
                        <div>
                          <span className="dir-eyebrow">CIRCUIT CONDITIONS</span>
                          <h2>Track Weather</h2>
                        </div>
                        <span className={`live-wx-pill${isWet ? ' is-wet' : ' is-dry'}`}>
                          <i aria-hidden="true" />
                          <span>{isWet ? 'WET TRACK' : 'DRY TRACK'}</span>
                        </span>
                      </div>

                      <div className="live-wx-grid">
                        <div className="live-wx-tile">
                          <span className="live-wx-lbl">Air Temp</span>
                          <strong className="live-wx-val">{w.AirTemp}°C</strong>
                          <span className="live-wx-sub">Ambient circuit air</span>
                        </div>

                        <div className="live-wx-tile is-track">
                          <span className="live-wx-lbl">Track Temp</span>
                          <strong className="live-wx-val">{w.TrackTemp}°C</strong>
                          <span className="live-wx-sub">
                            {Number.isFinite(trackDelta)
                              ? `${trackDelta >= 0 ? '+' : ''}${trackDelta.toFixed(1)}° vs air`
                              : 'Asphalt surface'}
                          </span>
                        </div>

                        <div className="live-wx-tile">
                          <span className="live-wx-lbl">Humidity</span>
                          <strong className="live-wx-val">{w.Humidity}%</strong>
                          <div className="live-wx-bar" aria-hidden="true">
                            <i style={{ width: `${humidityPct}%` }} />
                          </div>
                        </div>

                        <div className="live-wx-tile">
                          <span className="live-wx-lbl">Wind</span>
                          <strong className="live-wx-val">
                            {w.WindSpeed} <small>m/s</small>
                          </strong>
                          <span className="live-wx-sub live-wx-wind">
                            {Number.isFinite(windDir) && (
                              <svg
                                width="11"
                                height="11"
                                viewBox="0 0 12 12"
                                fill="none"
                                style={{ transform: `rotate(${windDir}deg)` }}
                                aria-hidden="true"
                              >
                                <path d="M6 1.5L9.5 9.5L6 7.8L2.5 9.5L6 1.5Z" fill="currentColor" />
                              </svg>
                            )}
                            <span>
                              {cardinal ? `${cardinal} ${Math.round(windDir)}°` : 'Surface breeze'}
                            </span>
                          </span>
                        </div>
                      </div>

                      {w.Pressure && (
                        <div className="live-wx-foot">
                          <span>Air Pressure</span>
                          <strong>{w.Pressure} hPa</strong>
                        </div>
                      )}
                    </article>
                  );
                })()}

              <article className="dash-card glass live-rc-card">
                <div className="dash-card-head">
                  <div>
                    <span className="dir-eyebrow">FIA STEWARDS &amp; MARSHALS</span>
                    <h2>Race Control</h2>
                  </div>
                  {messages.length > 0 && <span className="live-rc-count">{messages.length}</span>}
                </div>
                {messages.length === 0 ? (
                  <p className="dash-subline">No messages yet.</p>
                ) : (
                  <ul className="live-rc-feed">
                    {messages.map((m, i) => {
                      const badge = classifyRaceControl(m);
                      return (
                        <li key={i} className={`live-rc-item is-${badge.tone}`}>
                          <div className="live-rc-meta">
                            <div className="live-rc-badges">
                              <span className="live-rc-tag">{badge.label}</span>
                              {m.RacingNumber && (
                                <span className="live-rc-car">#{m.RacingNumber}</span>
                              )}
                            </div>
                            <span className="live-rc-time">
                              {m.Lap ? `L${m.Lap} · ` : ''}
                              {m.Utc
                                ? new Date(m.Utc).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    second: '2-digit',
                                  })
                                : ''}
                            </span>
                          </div>
                          <p className="live-rc-msg">{m.Message}</p>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </article>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
