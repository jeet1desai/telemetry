// ==============================
//  CircuitDetailView — selected circuit stats, stepper & share
// ==============================
import { useEffect, useRef, useState } from 'react';
import { formatLapTime } from '../utils/data.js';
import { isMacPlatform } from '../utils/storage.js';
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, CrosshairIcon, LinkIcon } from './Icons.jsx';

function StatValue({ value, unit }) {
  if (value == null) return '—';
  return (
    <>
      {value}
      {unit && <span className="unit"> {unit}</span>}
    </>
  );
}

export default function CircuitDetailView({
  circuit,
  sorted,
  hidden,
  telemetryState,
  liveInfo,
  focusedDriverNumber,
  onSelectTelemetrySession,
  onFocusDriver,
  onLaunchTelemetry,
  onCloseTelemetry,
  onBack,
  onStep,
  onRecenter,
  onAnnounce,
}) {
  const [copied, setCopied] = useState(false);
  const [fallbackUrl, setFallbackUrl] = useState('');
  const copyTimerRef = useRef(0);
  const fallbackInputRef = useRef(null);

  // Reset share state whenever selected circuit changes
  useEffect(() => {
    clearTimeout(copyTimerRef.current);
    setCopied(false);
    setFallbackUrl('');
  }, [circuit && circuit.id]);

  useEffect(() => () => clearTimeout(copyTimerRef.current), []);

  if (!circuit) {
    return <section id="view-detail" className="view view-detail" hidden />;
  }

  const total = sorted.length;
  const idx = sorted.findIndex((c) => c.id === circuit.id);
  const pos = idx >= 0 ? idx : 0;
  const prevCircuit = total ? sorted[(pos - 1 + total) % total] : null;
  const nextCircuit = total ? sorted[(pos + 1) % total] : null;
  const stats = circuit.stats;

  const handleShare = async () => {
    const url = new URL(window.location.origin + '/');
    url.searchParams.set('circuit', circuit.slug);
    const shareHref = url.href;

    const isCoarse = window.matchMedia('(pointer: coarse)').matches;
    if (navigator.share && isCoarse) {
      try {
        await navigator.share({
          title: `${circuit.location} · Apex`,
          url: shareHref,
        });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }

    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(shareHref);
      clearTimeout(copyTimerRef.current);
      setFallbackUrl('');
      setCopied(true);
      onAnnounce && onAnnounce('Link copied');
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.warn('Copy failed:', err);
      setFallbackUrl(shareHref);
      requestAnimationFrame(() => {
        if (fallbackInputRef.current) {
          fallbackInputRef.current.focus();
          fallbackInputRef.current.select();
        }
      });
    }
  };

  return (
    <section
      id="view-detail"
      className="view view-detail"
      aria-labelledby="d-title"
      hidden={hidden}
    >
      <nav className="detail-nav" aria-label="Circuit navigation">
        <button id="back" className="btn-text" type="button" onClick={onBack}>
          <ChevronLeftIcon />
          All circuits
        </button>

        <div className="stepper">
          <button
            id="prev"
            className="icon-btn"
            type="button"
            aria-label={
              prevCircuit ? `Previous circuit: ${prevCircuit.location}` : 'Previous circuit'
            }
            onClick={() => onStep(-1)}
          >
            <ChevronLeftIcon />
          </button>
          <span id="d-pos" className="stepper-pos">
            {total ? `${pos + 1} / ${total}` : ''}
          </span>
          <button
            id="next"
            className="icon-btn"
            type="button"
            aria-label={nextCircuit ? `Next circuit: ${nextCircuit.location}` : 'Next circuit'}
            onClick={() => onStep(1)}
          >
            <ChevronRightIcon />
          </button>
        </div>
      </nav>

      <div className="d-body">
        <div className="d-head">
          <p className="eyebrow">
            <span id="d-cc" className="cc cc-on">
              {circuit.cc}
            </span>
            <span id="d-country">{circuit.country}</span>
          </p>
          <h2 id="d-title" className="d-title">
            {circuit.location}
          </h2>
          <p id="d-name" className="d-name">
            {circuit.name}
          </p>
        </div>

        <dl id="d-stats" className="stats" hidden={!stats}>
          <div>
            <dt>
              <span className="long">Track length</span>
              <span className="short">Length</span>
            </dt>
            <dd id="s-length">
              <StatValue
                value={stats && stats.length != null ? (stats.length / 1000).toFixed(3) : null}
                unit="km"
              />
            </dd>
          </div>
          <div>
            <dt>Altitude</dt>
            <dd id="s-altitude">
              <StatValue
                value={
                  stats && stats.altitude != null
                    ? `${stats.altitude < 0 ? '−' : ''}${Math.abs(stats.altitude)}`
                    : null
                }
                unit="m"
              />
            </dd>
          </div>
          <div>
            <dt>Opened</dt>
            <dd id="s-opened">
              <StatValue value={stats ? stats.opened : null} />
            </dd>
          </div>
          <div>
            <dt>
              <span className="long">First Grand Prix</span>
              <span className="short">First GP</span>
            </dt>
            <dd id="s-firstgp">
              <StatValue value={stats ? stats.firstgp : null} />
            </dd>
          </div>
        </dl>

        <div className="actions">
          <button
            id="share"
            className={`btn btn-primary${copied ? ' is-copied' : ''}`}
            type="button"
            onClick={handleShare}
          >
            <LinkIcon />
            <CheckIcon />
            <span id="share-label">{copied ? 'Link copied' : 'Share link'}</span>
          </button>
          <button
            id="recenter"
            className="btn btn-ghost"
            type="button"
            aria-label="Recenter on track"
            onClick={onRecenter}
          >
            <CrosshairIcon />
            <span className="recenter-label">Recenter</span>
          </button>
        </div>

        {liveInfo && liveInfo.available && (
          <div className="live-race-card">
            <div className="tc-head">
              <span className="tc-eyebrow live-race-eyebrow">
                <i className="live-dot" aria-hidden="true" />
                <span>LIVE SIGNALR FEED</span>
              </span>
              <span className="tc-sub">{liveInfo.driversCount} CARS</span>
            </div>
            <p className="live-race-title">{liveInfo.sessionLabel}</p>
            <button
              type="button"
              className={`btn tc-btn ${liveInfo.active ? 'btn-ghost' : 'btn-primary'}`}
              onClick={liveInfo.active ? liveInfo.onStopLive : liveInfo.onLaunchLive}
            >
              {liveInfo.active ? 'Stop Live Map' : 'Watch Live on 3D Map'}
            </button>
          </div>
        )}

        {telemetryState &&
          telemetryState.supported &&
          !liveInfo?.active &&
          !(liveInfo?.available && telemetryState.drivers.length === 0) && (
            <div className="telemetry-card">
              <div className="tc-head">
                <span className="tc-eyebrow">OPENF1 ALL-LAP RACE TELEMETRY</span>
                <span className="tc-sub">2023–2026</span>
              </div>

              {telemetryState.sessionsLoading ? (
                <p className="tc-msg">Loading sessions…</p>
              ) : telemetryState.sessions.length ? (
                <>
                  <select
                    className="tc-select"
                    aria-label="Telemetry session"
                    value={telemetryState.sessionKey || ''}
                    onChange={(e) => onSelectTelemetrySession(Number(e.target.value))}
                  >
                    {telemetryState.sessions.map((s) => (
                      <option key={s.sessionKey} value={s.sessionKey}>
                        {s.year} · {s.sessionName}
                      </option>
                    ))}
                  </select>

                  {telemetryState.driversLoading ? (
                    <p className="tc-msg">Loading all drivers…</p>
                  ) : telemetryState.drivers.length > 0 ? (
                    <>
                      <button
                        type="button"
                        className={`btn tc-btn ${telemetryState.active ? 'btn-ghost' : 'btn-primary'}`}
                        disabled={telemetryState.loadingGrid && !telemetryState.active}
                        onClick={telemetryState.active ? onCloseTelemetry : onLaunchTelemetry}
                      >
                        {telemetryState.loadingGrid && !telemetryState.active
                          ? 'Compiling All Laps…'
                          : telemetryState.active
                            ? telemetryState.loadingGrid
                              ? `Loading Full Race (${telemetryState.loadedCount}/${telemetryState.drivers.length}) · Stop`
                              : `Stop Full Race (${telemetryState.loadedCount} Drivers)`
                            : `Watch Full Race (${telemetryState.drivers.length} Drivers)`}
                      </button>

                      {telemetryState.compareError && (
                        <p className="tc-msg">{telemetryState.compareError}</p>
                      )}

                      <div
                        className="tc-grid-list"
                        role="listbox"
                        aria-label="All drivers fastest laps"
                      >
                        {telemetryState.drivers.map((d, i) => {
                          const gap =
                            d.gapLabel !== undefined
                              ? d.gapLabel
                              : i === 0
                                ? null
                                : `+${(d.bestLapDuration - telemetryState.drivers[0].bestLapDuration).toFixed(3)}`;
                          const isFocused = focusedDriverNumber === d.driverNumber;
                          return (
                            <button
                              key={d.driverNumber}
                              type="button"
                              role="option"
                              aria-selected={isFocused}
                              className={`tc-driver-row${isFocused ? ' is-focused' : ''}`}
                              style={{ '--team-color': d.teamColor || '#ccff00' }}
                              onClick={() => onFocusDriver && onFocusDriver(d.driverNumber)}
                            >
                              <span className="tc-pos">{d.position || i + 1}</span>
                              <span className="tc-dot" />
                              <strong className="tc-acronym">{d.acronym}</strong>
                              <span className="tc-team">{d.teamName}</span>
                              <span className="tc-lap">{formatLapTime(d.bestLapDuration)}</span>
                              {gap != null && <span className="tc-gap">{gap}</span>}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    <p className="tc-msg">
                      {telemetryState.error || 'No timed laps recorded for this session.'}
                    </p>
                  )}
                </>
              ) : (
                <p className="tc-msg">
                  {telemetryState.error || 'No OpenF1 sessions recorded yet for this circuit.'}
                </p>
              )}
            </div>
          )}

        <div id="share-fallback" className="share-fallback" hidden={!fallbackUrl}>
          <label htmlFor="share-url" className="sr-only">
            Link to this circuit
          </label>
          <input ref={fallbackInputRef} id="share-url" type="text" readOnly value={fallbackUrl} />
          <p id="share-hint">
            Clipboard blocked. The link is selected, press {isMacPlatform ? '⌘C' : 'Ctrl+C'}.
          </p>
        </div>

        <p className="kbd-hint">
          <kbd>←</kbd> <kbd>→</kbd> step through circuits · <kbd>Esc</kbd> back to the globe
        </p>
      </div>
    </section>
  );
}
