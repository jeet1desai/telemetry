// ==============================
//  DriverOnboardOverlay — 3D F1 Halo Cockpit Telemetry HUD
// ==============================
import { useEffect } from 'react';
import { teamNameToConstructorId } from '../utils/live.js';
import { ConstructorMark } from './CountryFlag.jsx';
import { PauseIcon, PlayIcon } from './Icons.jsx';

const LED_COUNT = 15;

const COMPOUNDS = {
  SOFT: ['S', '#ff4d4d'],
  MEDIUM: ['M', '#f2c94c'],
  HARD: ['H', '#e8eaf0'],
  INTERMEDIATE: ['I', '#00ffa3'],
  WET: ['W', '#38bdf8'],
};

function computeActiveLeds(speed = 0, gear = 1, rpm = 0) {
  const norm =
    rpm > 1000
      ? Math.min(1, Math.max(0, (rpm - 4500) / 8000))
      : Math.min(1, Math.max(0, (speed / Math.max(1, gear * 43)) * 0.92));
  return Math.round(norm * LED_COUNT);
}

export default function DriverOnboardOverlay({
  driver,
  sample,
  position = 1,
  lapLabel = 'LAP 1',
  clockLabel = '',
  aheadInfo = null,
  behindInfo = null,
  raceAlert = null,
  playing = true,
  playbackRate = 1,
  onTogglePlay,
  onCycleSpeed,
  onJumpLap,
  onSwitchDriver,
  onExit,
}) {
  useEffect(() => {
    document.body.classList.add('is-onboard');
    return () => {
      document.body.classList.remove('is-onboard');
    };
  }, []);

  const speed = Math.round(sample?.speed || 0);
  const rpm = Math.round(sample?.rpm || 0);
  const gear = sample?.retired ? 'OUT' : sample?.inPit ? 'PIT' : sample?.gear || 1;
  const throttle = Math.min(100, Math.max(0, Math.round(sample?.throttle || 0)));
  const brake = Math.min(100, Math.max(0, Math.round(sample?.brake || 0)));
  const drsOpen = (sample?.drs || 0) >= 10;
  const compKey = sample?.compound || driver?.compound;
  const comp = compKey ? COMPOUNDS[compKey] || [compKey[0], '#94a3b8'] : null;

  if (!driver) return null;

  const teamColor = driver.teamColor || driver.color || '#ccff00';
  const cid = driver.constructorId || teamNameToConstructorId(driver.teamName);
  const activeLeds = computeActiveLeds(speed, Number(sample?.gear) || 1, rpm);

  return (
    <div
      className="onboard-stage"
      style={{ '--onboard-team': teamColor }}
      role="region"
      aria-label="Onboard Cockpit Telemetry Experience"
    >
      <div className="onboard-visor-vignette" aria-hidden="true" />

      {/* Top Interactive Onboard Control Bar & Top-Anchored Race Control Callout */}
      <div className="onboard-top-cluster">
        <div className="onboard-topbar glass">
          <div className="onboard-drv-cluster">
            {onSwitchDriver && (
              <button
                type="button"
                className="onboard-step"
                onClick={() => onSwitchDriver(-1)}
                title="Previous driver onboard"
                aria-label="Previous driver onboard"
              >
                ‹
              </button>
            )}
            <span className="onboard-pos">P{position}</span>
            <ConstructorMark
              constructorId={cid}
              constructorName={driver.teamName}
              teamColor={teamColor}
            />
            <strong className="onboard-tla">{driver.acronym || driver.tla}</strong>
            <span className="onboard-fullname hide-sm">
              {driver.lastName || driver.fullName || driver.name}
            </span>
            {onSwitchDriver && (
              <button
                type="button"
                className="onboard-step"
                onClick={() => onSwitchDriver(1)}
                title="Next driver onboard"
                aria-label="Next driver onboard"
              >
                ›
              </button>
            )}
          </div>

          <div className="onboard-session-meta">
            <span className="onboard-lap-pill">{lapLabel}</span>
            {clockLabel && <span className="onboard-clock hide-sm">{clockLabel}</span>}
          </div>

          <div className="onboard-actions">
            {onJumpLap && (
              <>
                <button
                  type="button"
                  className="onboard-btn"
                  onClick={() => onJumpLap(-1)}
                  title="Previous lap"
                >
                  −1L
                </button>
                <button
                  type="button"
                  className="onboard-btn"
                  onClick={() => onJumpLap(1)}
                  title="Next lap"
                >
                  +1L
                </button>
              </>
            )}
            {onCycleSpeed && (
              <button
                type="button"
                className="onboard-btn"
                onClick={onCycleSpeed}
                title="Playback speed multiplier"
              >
                {playbackRate}×
              </button>
            )}
            {onTogglePlay && (
              <button
                type="button"
                className="onboard-btn is-play"
                onClick={onTogglePlay}
                aria-label={playing ? 'Pause' : 'Play'}
                title={playing ? 'Pause' : 'Play'}
              >
                {playing ? <PauseIcon size={12} /> : <PlayIcon size={12} />}
              </button>
            )}
            <button
              type="button"
              className="onboard-btn is-exit"
              onClick={onExit}
              aria-label="Exit Onboard POV"
              title="Exit Onboard POV"
            >
              ×
            </button>
          </div>
        </div>

        {/* Live Overtake / Race Director Event Callout (kept at top away from center car) */}
        {raceAlert && (
          <div className="onboard-alert glass" role="status">
            <span className="onboard-alert-tag">{raceAlert.type}</span>
            <span>{raceAlert.text}</span>
          </div>
        )}
      </div>

      {/* Bottom Carbon F1 Halo Pillar & Digital Steering Cluster */}
      <div className="onboard-halo-wrap" aria-hidden="true">
        <div className="onboard-radar">
          {aheadInfo && (
            <span className="onboard-gap-pill is-ahead">
              ▲ {aheadInfo.tla} {aheadInfo.gap}
            </span>
          )}
          {behindInfo && (
            <span className="onboard-gap-pill is-behind">
              ▼ {behindInfo.tla} {behindInfo.gap}
            </span>
          )}
        </div>

        <div className="onboard-halo-shell">
          <div className="onboard-leds">
            {Array.from({ length: LED_COUNT }).map((_, i) => {
              const lit = i < activeLeds;
              const zone = i < 5 ? 'is-g' : i < 10 ? 'is-r' : 'is-b';
              return <i key={i} className={`${zone}${lit ? ' is-lit' : ''}`} />;
            })}
          </div>

          <div className="onboard-cockpit-grid">
            {/* Throttle Wing */}
            <div className="onboard-pedal is-thr">
              <div className="onboard-pedal-meta">
                <span>THROTTLE</span>
                <strong>{throttle}%</strong>
              </div>
              <div className="onboard-pedal-track">
                <i style={{ width: `${throttle}%` }} />
              </div>
            </div>

            {/* Center Halo Telemetry Core */}
            <div className="onboard-core">
              <span className="onboard-gear">{typeof gear === 'number' ? `G${gear}` : gear}</span>
              <div className="onboard-speed-wrap">
                <strong className="onboard-speed">{speed}</strong>
                <small>KM/H</small>
              </div>
              <div className="onboard-badges">
                {comp && (
                  <span className="onboard-tyre" style={{ borderColor: comp[1], color: comp[1] }}>
                    {comp[0]}
                  </span>
                )}
                <span className={`onboard-drs${drsOpen ? ' is-open' : ''}`}>DRS</span>
              </div>
            </div>

            {/* Brake Wing */}
            <div className="onboard-pedal is-brk">
              <div className="onboard-pedal-meta">
                <strong>{brake}%</strong>
                <span>BRAKE</span>
              </div>
              <div className="onboard-pedal-track">
                <i style={{ width: `${brake}%` }} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
