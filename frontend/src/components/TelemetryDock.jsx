// ==============================
//  TelemetryDock — 60fps All-Driver Multi-Lap 3D Race Telemetry Replay & Speed Scrubber
// ==============================
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  formatLapTime,
  formatRaceClock,
  sampleRaceAtTime,
  sampleTelemetryAtTime,
  timeAtProgress,
} from '../utils/data.js';
import DriverOnboardOverlay from './DriverOnboardOverlay.jsx';
import { PauseIcon, PlayIcon } from './Icons.jsx';

const COMPOUND_META = {
  SOFT: ['S', '#ff4d4d'],
  MEDIUM: ['M', '#f2c94c'],
  HARD: ['H', '#e8eaf0'],
  INTERMEDIATE: ['I', '#00ffa3'],
  WET: ['W', '#38bdf8'],
};

function buildSpeedSvgPath(samples, width, height, padY = 6) {
  if (!samples || samples.length < 2) return '';
  let maxSpd = 320;
  for (const s of samples) {
    if (s.speed > maxSpd) maxSpd = s.speed;
  }
  const minSpd = 40;
  const span = Math.max(maxSpd - minSpd, 100);
  const innerH = height - padY * 2;
  return samples
    .map((s, i) => {
      const x = s.p * width;
      const norm = Math.max(0, Math.min(1, (s.speed - minSpd) / span));
      const y = padY + (1 - norm) * innerH;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

function buildRacePaceSvgPath(driver, maxDuration, width, height, padY = 6) {
  const laps = driver && driver.raceLaps;
  if (!laps || laps.length < 2 || !maxDuration) return '';
  const dts = laps.map((l) => l.dt).filter((dt) => Number.isFinite(dt) && dt > 0);
  if (!dts.length) return '';
  const minDt = Math.min(...dts) * 0.98;
  const maxDt = Math.min(Math.max(...dts), minDt * 1.35);
  const span = Math.max(maxDt - minDt, 2);
  const innerH = height - padY * 2;
  return laps
    .map((l, i) => {
      const x = Math.min(1, Math.max(0, (l.t0 + l.dt * 0.5) / maxDuration)) * width;
      const clamped = Math.max(minDt, Math.min(maxDt, l.dt));
      // Faster lap higher on trace (mirrors race pace cleanly)
      const norm = 1 - (clamped - minDt) / span;
      const y = padY + (1 - norm) * innerH;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

function DriverReadout({ driver, sample, color, labelTag, isRace, align = 'left' }) {
  if (!driver || !sample) return null;
  const drsOpen = sample.drs >= 10;
  const comp = sample.compound
    ? COMPOUND_META[sample.compound] || [sample.compound[0], '#8b93a7']
    : null;
  const shownDur = sample.lapDuration || driver.lapDuration;

  return (
    <div className={`td-driver td-driver-${align}`} style={{ '--team-color': color }}>
      <div className="td-driver-head">
        <span className="td-swatch" />
        <strong className="td-tla">{driver.acronym}</strong>
        {labelTag && <span className="td-tag">{labelTag}</span>}
        {isRace && sample.lapNumber ? (
          <span className="td-lap-tag">L{sample.lapNumber}</span>
        ) : null}
        {comp && (
          <span className="td-tire-badge" style={{ borderColor: comp[1], color: comp[1] }}>
            {comp[0]}
          </span>
        )}
        <span className="td-laptime">{formatLapTime(shownDur)}</span>
        <span className={`td-drs${drsOpen ? ' is-open' : ''}`}>DRS</span>
      </div>
      <div className="td-metrics">
        <span className="td-speed">
          <strong>{sample.speed}</strong>
          <small>km/h</small>
        </span>
        <span className="td-gear">
          {sample.retired ? 'OUT' : sample.inPit ? 'PIT' : `G${sample.gear || 'N'}`}
        </span>
        <span
          className="td-bars"
          aria-label={`Throttle ${sample.throttle}%, Brake ${sample.brake}%`}
        >
          <span className="td-bar td-bar-thr">
            <i style={{ width: `${Math.min(100, Math.max(0, sample.throttle))}%` }} />
          </span>
          <span className="td-bar td-bar-brk">
            <i style={{ width: `${Math.min(100, Math.max(0, sample.brake))}%` }} />
          </span>
        </span>
      </div>
    </div>
  );
}

export default function TelemetryDock({
  telemetry,
  sessionMeta,
  circuitSlug,
  focusedDriverNumber,
  onFocusDriver,
  mapRef,
  collapsed = false,
  onToggleCollapsed,
  onClose,
}) {
  const {
    mode = 'lap',
    drivers = [],
    totalDrivers = drivers.length,
    totalLaps = 1,
    trackSamples = null,
    refLapDuration = 95,
    complete = true,
    warning = null,
    maxDuration = 0,
    sessionKey,
  } = telemetry;

  const isRace = mode === 'race' && Array.isArray(trackSamples) && trackSamples.length > 1;

  const [playing, setPlaying] = useState(true);
  const [followCam, setFollowCam] = useState(true);
  const [onboardPov, setOnboardPov] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [raceAlert, setRaceAlert] = useState(null);
  const [currentTime, setCurrentTime] = useState(0);

  const timeRef = useRef(0);
  const lastFrameRef = useRef(0);
  const svgRef = useRef(null);
  const draggingRef = useRef(false);
  const followRef = useRef(followCam);
  followRef.current = followCam;
  const onboardRef = useRef(onboardPov);
  onboardRef.current = onboardPov;
  const collapsedRef = useRef(collapsed);
  collapsedRef.current = collapsed;
  const rateRef = useRef(playbackRate);
  rateRef.current = playbackRate;
  const prevLeaderNumRef = useRef(null);
  const prevPitRef = useRef(false);

  const safetyCarWindows = useMemo(() => {
    if (!isRace) return [];
    if (Array.isArray(telemetry?.safetyCarWindows)) return telemetry.safetyCarWindows;
    const windows = [];
    const step = 15;
    let activeStart = null;
    for (let t = Math.max(60, refLapDuration); t < maxDuration - 20; t += step) {
      let slow = 0;
      let total = 0;
      for (const d of drivers) {
        const laps = d.raceLaps;
        if (!laps?.length) continue;
        const lap = laps.find((l) => t >= l.t0 && t < l.t0 + l.dt);
        if (!lap || lap.pit) continue;
        total += 1;
        if (lap.dt >= refLapDuration * 1.28) slow += 1;
      }
      const isSc = total >= 6 && slow / total >= 0.5;
      if (isSc && activeStart === null) activeStart = t;
      else if (!isSc && activeStart !== null) {
        windows.push({ startSec: activeStart, endSec: t });
        activeStart = null;
      }
    }
    if (activeStart !== null) windows.push({ startSec: activeStart, endSec: maxDuration });
    return windows;
  }, [isRace, telemetry?.safetyCarWindows, drivers, refLapDuration, maxDuration]);

  const safetyCarRef = useRef(safetyCarWindows);
  safetyCarRef.current = safetyCarWindows;

  const sampleDriverAt = useCallback(
    (d, tSec) =>
      isRace
        ? sampleRaceAtTime(d, tSec, trackSamples, refLapDuration, totalLaps)
        : sampleTelemetryAtTime(d, tSec),
    [isRace, trackSamples, refLapDuration, totalLaps]
  );

  useEffect(() => {
    timeRef.current = 0;
    lastFrameRef.current = 0;
    setCurrentTime(0);
    setPlaying(true);
    setFollowCam(true);
    setOnboardPov(false);
    setPlaybackRate(1);
    setRaceAlert(null);
  }, [sessionKey, isRace]);

  const focusedDriver = useMemo(
    () =>
      drivers.find((d) => d.driverNumber === focusedDriverNumber) ||
      drivers[1] ||
      drivers[0] ||
      null,
    [drivers, focusedDriverNumber]
  );

  // Live running order across all active drivers at `currentTime`
  const liveOrder = useMemo(() => {
    return drivers
      .map((d) => {
        const s = sampleDriverAt(d, currentTime);
        return {
          driver: d,
          driverNumber: d.driverNumber,
          acronym: d.acronym,
          color: d.teamColor || '#ccff00',
          progress: s ? (isRace ? s.totalProgress : s.p) : 0,
          lapNumber: s?.lapNumber || 1,
          speed: s?.speed || 0,
          retired: Boolean(s?.retired),
        };
      })
      .sort((a, b) => b.progress - a.progress);
  }, [drivers, currentTime, sampleDriverAt, isRace]);

  const leaderDriver = liveOrder[0]?.driver || drivers[0] || null;
  const leaderColor = leaderDriver?.teamColor || '#ccff00';
  const focusedColorRaw = focusedDriver?.teamColor || '#38bdf8';
  const focusedColor =
    focusedDriver &&
    leaderDriver &&
    focusedDriver.driverNumber !== leaderDriver.driverNumber &&
    focusedColorRaw.toLowerCase() === leaderColor.toLowerCase()
      ? '#ffffff'
      : focusedColorRaw;

  const pushCarsToMap = useCallback(
    (tSec) => {
      if (!drivers.length) return;
      const focusedNum = focusedDriver ? focusedDriver.driverNumber : null;
      const features = [];
      let followTarget = null;
      let leaderSample = null;
      let leaderDriverRef = null;

      for (let idx = 0; idx < drivers.length; idx += 1) {
        const d = drivers[idx];
        const s = sampleDriverAt(d, tSec);
        if (!s || s.retired) continue;
        if (!leaderSample) {
          leaderSample = s;
          leaderDriverRef = d;
        }
        const isFocused = d.driverNumber === focusedNum;
        const color = isFocused ? focusedColor : d.teamColor || '#ccff00';
        if (isFocused) {
          followTarget = onboardRef.current
            ? { lngLat: [s.lon, s.lat], heading: s.heading, onboard: true }
            : [s.lon, s.lat];
        }
        features.push({
          type: 'Feature',
          id: d.driverNumber,
          geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
          properties: {
            id: d.driverNumber,
            rank: isFocused ? 0 : idx + 1,
            focused: isFocused ? 1 : 0,
            inPit: s.inPit ? 1 : 0,
            pitBlend: s.pitBlend ?? (s.inPit ? 1 : 0),
            bearing: Number(s.heading) || 0,
            color,
            label: isFocused
              ? `${d.acronym} · ${s.inPit ? 'PIT' : s.speed}`
              : s.inPit
                ? `${d.acronym} PIT`
                : d.acronym,
          },
        });
      }

      const scActive = safetyCarRef.current.some((w) => tSec >= w.startSec && tSec <= w.endSec);
      if (scActive && leaderDriverRef) {
        const scSample = sampleDriverAt(leaderDriverRef, tSec + 1.4);
        if (scSample) {
          features.push({
            type: 'Feature',
            id: 'SC',
            geometry: { type: 'Point', coordinates: [scSample.lon, scSample.lat] },
            properties: {
              id: 'SC',
              rank: 0.5,
              focused: 0,
              isSafetyCar: 1,
              bearing: Number(scSample.heading) || 0,
              color: '#ff9f1a',
              label: 'SC',
            },
          });
        }
      }

      if (mapRef.current && mapRef.current.updateTelemetryCars) {
        mapRef.current.updateTelemetryCars(
          features,
          (followRef.current || onboardRef.current) && !collapsedRef.current ? followTarget : null
        );
      }
    },
    [drivers, focusedDriver, focusedColor, mapRef, sampleDriverAt]
  );

  useEffect(() => {
    pushCarsToMap(timeRef.current);
  }, [pushCarsToMap]);

  useEffect(() => {
    return () => {
      if (mapRef.current && mapRef.current.updateTelemetryCars) {
        mapRef.current.updateTelemetryCars([], null);
      }
    };
  }, [mapRef]);

  // 60fps playback loop
  useEffect(() => {
    if (!playing || !drivers.length || !maxDuration) {
      pushCarsToMap(timeRef.current);
      return undefined;
    }

    let rafId = 0;
    let lastHudUpdate = 0;
    lastFrameRef.current = performance.now();

    const tick = (now) => {
      const dt = Math.min((now - lastFrameRef.current) / 1000, 0.1) * rateRef.current;
      lastFrameRef.current = now;
      let nextT = timeRef.current + dt;
      if (nextT >= maxDuration) {
        nextT = 0;
      }
      timeRef.current = nextT;
      pushCarsToMap(nextT);

      if (now - lastHudUpdate >= 40) {
        lastHudUpdate = now;
        setCurrentTime(nextT);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, maxDuration, drivers.length, pushCarsToMap]);

  const handleToggleFollow = () => {
    const next = !followCam;
    setFollowCam(next);
    if (!next) setOnboardPov(false);
    const target = focusedDriver || leaderDriver;
    const s = target ? sampleDriverAt(target, timeRef.current) : null;
    if (mapRef.current && mapRef.current.setFollowCam) {
      mapRef.current.setFollowCam(next, s ? [s.lon, s.lat] : null);
    }
  };

  const handleToggleOnboard = () => {
    const next = !onboardPov;
    setOnboardPov(next);
    const target = focusedDriver || leaderDriver;
    const s = target ? sampleDriverAt(target, timeRef.current) : null;
    if (next) {
      setFollowCam(true);
      if (mapRef.current && mapRef.current.setFollowCam) {
        mapRef.current.setFollowCam(
          true,
          s ? { lngLat: [s.lon, s.lat], heading: s.heading, onboard: true } : null
        );
      }
    } else if (mapRef.current && mapRef.current.setFollowCam) {
      mapRef.current.setFollowCam(followCam, s ? [s.lon, s.lat] : null);
    }
  };

  const handleSwitchDriver = (delta) => {
    if (!liveOrder.length || !onFocusDriver) return;
    const curIdx = liveOrder.findIndex((x) => x.driverNumber === focusedDriver?.driverNumber);
    const baseIdx = curIdx >= 0 ? curIdx : 0;
    const next = liveOrder[(baseIdx + delta + liveOrder.length) % liveOrder.length];
    if (next) onFocusDriver(next.driverNumber);
  };

  // Release Follow 3D & Onboard POV framing cleanly when HUD is collapsed
  useEffect(() => {
    if (!collapsed) return;
    const wasTracking = followRef.current || onboardRef.current;
    setFollowCam(false);
    setOnboardPov(false);
    if (wasTracking && mapRef.current && mapRef.current.setFollowCam) {
      mapRef.current.setFollowCam(false, null);
    }
  }, [collapsed, mapRef]);

  useEffect(() => {
    const onKey = (e) => {
      const el = e.target;
      if (el && el.closest && el.closest('input, textarea, select')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const SVG_W = 640;
  const SVG_H = 54;
  const pathLeader = useMemo(
    () =>
      isRace
        ? buildRacePaceSvgPath(leaderDriver, maxDuration, SVG_W, SVG_H)
        : buildSpeedSvgPath(leaderDriver?.samples, SVG_W, SVG_H),
    [isRace, leaderDriver, maxDuration]
  );
  const pathFocused = useMemo(() => {
    if (!focusedDriver || focusedDriver.driverNumber === leaderDriver?.driverNumber) return '';
    return isRace
      ? buildRacePaceSvgPath(focusedDriver, maxDuration, SVG_W, SVG_H)
      : buildSpeedSvgPath(focusedDriver.samples, SVG_W, SVG_H);
  }, [isRace, focusedDriver, leaderDriver, maxDuration]);

  const sLeader = leaderDriver ? sampleDriverAt(leaderDriver, currentTime) : null;
  const sFocused = focusedDriver ? sampleDriverAt(focusedDriver, currentTime) : null;
  const leaderLap = sLeader?.lapNumber || 1;
  const progress = isRace
    ? maxDuration > 0
      ? Math.max(0, Math.min(1, currentTime / maxDuration))
      : 0
    : sFocused
      ? sFocused.p
      : sLeader
        ? sLeader.p
        : 0;

  let deltaText = 'LEADER';
  let deltaClass = 'is-ahead';
  if (
    focusedDriver &&
    leaderDriver &&
    focusedDriver.driverNumber !== leaderDriver.driverNumber &&
    sFocused
  ) {
    if (isRace) {
      if (sFocused.retired) {
        deltaText = `OUT · L${sFocused.lapNumber}`;
        deltaClass = 'is-behind';
      } else if (sFocused.finished) {
        const diff =
          (sFocused.totalProgress - (sLeader?.totalProgress || 0)) * (refLapDuration || 90);
        deltaText = diff <= -refLapDuration ? `+1 LAP` : `+${Math.abs(diff).toFixed(1)}s`;
        deltaClass = 'is-behind';
      } else if (sLeader) {
        const lapGap = sLeader.totalProgress - sFocused.totalProgress;
        if (lapGap >= 1) {
          deltaText = `+${Math.floor(lapGap)} LAP`;
          deltaClass = 'is-behind';
        } else {
          const secGap = lapGap * (sFocused.lapDuration || refLapDuration || 90);
          deltaText = `+${Math.max(0, secGap).toFixed(2)}s`;
          deltaClass = secGap > 0.05 ? 'is-behind' : '';
        }
      }
    } else {
      const leaderT = timeAtProgress(leaderDriver, sFocused.p);
      const delta = sFocused.t - leaderT;
      const sign = delta > 0 ? '+' : '';
      deltaText = `${sign}${delta.toFixed(3)}s`;
      deltaClass = delta < -0.005 ? 'is-ahead' : delta > 0.005 ? 'is-behind' : '';
    }
  }

  const jumpLap = (delta) => {
    if (!isRace || !maxDuration) return;
    const nextLap = Math.max(1, Math.min(totalLaps, leaderLap + delta));
    const refLaps = leaderDriver?.raceLaps || drivers[0]?.raceLaps || [];
    const targetObj = refLaps.find((l) => l.l === nextLap) || refLaps[nextLap - 1];
    const nextT = targetObj ? targetObj.t0 + 0.1 : ((nextLap - 1) / totalLaps) * maxDuration;
    timeRef.current = nextT;
    setCurrentTime(nextT);
    pushCarsToMap(nextT);
  };

  const scrubFromClientX = (clientX) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(rect.width, 1)));
    const nextT = frac * (isRace ? maxDuration : leaderDriver?.lapDuration || maxDuration);
    timeRef.current = nextT;
    setCurrentTime(nextT);
    pushCarsToMap(nextT);
  };

  // Emit subtle broadcast race alerts on lead swaps or focused driver pit entry
  useEffect(() => {
    const leaderNum = leaderDriver?.driverNumber;
    if (prevLeaderNumRef.current && leaderNum && prevLeaderNumRef.current !== leaderNum) {
      setRaceAlert({
        type: 'LEAD CHANGE',
        text: `${leaderDriver.acronym} takes P1 (Lap ${leaderLap})`,
      });
    }
    prevLeaderNumRef.current = leaderNum || null;
  }, [leaderDriver?.driverNumber, leaderDriver?.acronym, leaderLap]);

  useEffect(() => {
    const inPit = Boolean(sFocused?.inPit);
    if (!prevPitRef.current && inPit && focusedDriver) {
      setRaceAlert({
        type: 'PIT ENTRY',
        text: `${focusedDriver.acronym} pits on Lap ${sFocused?.lapNumber || 1}`,
      });
    }
    prevPitRef.current = inPit;
  }, [sFocused?.inPit, sFocused?.lapNumber, focusedDriver]);

  useEffect(() => {
    if (!raceAlert) return undefined;
    const t = setTimeout(() => setRaceAlert(null), 4000);
    return () => clearTimeout(t);
  }, [raceAlert]);

  const focusedLiveIdx = liveOrder.findIndex((x) => x.driverNumber === focusedDriver?.driverNumber);
  const focusedPos = focusedLiveIdx >= 0 ? focusedLiveIdx + 1 : 1;

  const formatGapRel = (entry, isAhead) => {
    if (!entry || !sFocused) return null;
    const dProg = isAhead
      ? entry.progress - sFocused.totalProgress
      : sFocused.totalProgress - entry.progress;
    const sec = Math.max(0, dProg * (sFocused.lapDuration || refLapDuration || 90));
    const str =
      sec >= refLapDuration ? `${Math.floor(sec / refLapDuration)}L` : `${sec.toFixed(2)}s`;
    return { tla: entry.acronym, gap: isAhead ? `-${str}` : `+${str}` };
  };

  if (!collapsed && onboardPov && focusedDriver) {
    return (
      <DriverOnboardOverlay
        driver={focusedDriver}
        sample={sFocused}
        position={focusedPos}
        lapLabel={
          isRace
            ? `LAP ${sFocused?.lapNumber || leaderLap} / ${totalLaps}`
            : sessionMeta?.sessionName || 'FASTEST LAP'
        }
        clockLabel={
          isRace
            ? `${formatRaceClock(currentTime)} / ${formatRaceClock(maxDuration)}`
            : `${currentTime.toFixed(1)}s`
        }
        aheadInfo={focusedLiveIdx > 0 ? formatGapRel(liveOrder[focusedLiveIdx - 1], true) : null}
        behindInfo={
          focusedLiveIdx >= 0 && focusedLiveIdx + 1 < liveOrder.length
            ? formatGapRel(liveOrder[focusedLiveIdx + 1], false)
            : null
        }
        raceAlert={raceAlert}
        playing={playing}
        playbackRate={playbackRate}
        onCycleSpeed={() => setPlaybackRate((r) => (r === 1 ? 2 : r === 2 ? 4 : 1))}
        onTogglePlay={() => setPlaying((p) => !p)}
        onJumpLap={isRace ? jumpLap : null}
        onSwitchDriver={handleSwitchDriver}
        onExit={handleToggleOnboard}
      />
    );
  }

  if (collapsed) {
    return (
      <div
        className="live-hud-pill is-replay glass"
        role="region"
        aria-label="Race replay minimal controls"
      >
        <div className="live-hud-status">
          <span>
            {isRace
              ? `LAP ${leaderLap} / ${totalLaps} · ${formatRaceClock(currentTime)}`
              : `${currentTime.toFixed(1)}s`}
          </span>
        </div>

        <span className="live-hud-sep" aria-hidden="true" />

        <button
          type="button"
          className="live-hud-close"
          onClick={() => setPlaying((p) => !p)}
          aria-label={playing ? 'Pause replay' : 'Play replay'}
          title={playing ? 'Pause replay' : 'Play replay'}
        >
          {playing ? <PauseIcon size={12} /> : <PlayIcon size={12} />}
        </button>

        <button
          type="button"
          className="live-hud-close"
          onClick={onToggleCollapsed || onClose}
          aria-label={onToggleCollapsed ? 'Show HUD' : 'Close telemetry overlay'}
          title={onToggleCollapsed ? 'Show HUD' : 'Close telemetry overlay'}
        >
          ×
        </button>
      </div>
    );
  }

  return (
    <section className="telemetry-dock glass" aria-label="All-driver race telemetry replay">
      <div className="td-top">
        <div className="td-title-wrap">
          <span className="td-badge">
            {isRace
              ? `LAP ${leaderLap} / ${totalLaps} · ${drivers.length} CARS`
              : warning
                ? `${drivers.length}/${totalDrivers} CACHED`
                : complete
                  ? `ALL ${drivers.length} DRIVERS`
                  : `LOADING GRID · ${drivers.length}/${totalDrivers}`}
          </span>
          <span className="td-session-label">
            {sessionMeta
              ? `${sessionMeta.year} · ${sessionMeta.sessionName}`
              : `Session ${sessionKey}`}
          </span>
          {!isRace && (
            <span className="td-legend" aria-hidden="true">
              <span>Slow</span>
              <i />
              <span>320+ km/h</span>
            </span>
          )}
        </div>

        <div className="td-controls">
          {isRace && (
            <>
              <button
                type="button"
                className="td-btn"
                onClick={() => jumpLap(-1)}
                disabled={leaderLap <= 1}
                title="Previous lap"
              >
                −1L
              </button>
              <button
                type="button"
                className="td-btn"
                onClick={() => jumpLap(1)}
                disabled={leaderLap >= totalLaps}
                title="Next lap"
              >
                +1L
              </button>
            </>
          )}

          <button
            type="button"
            className="td-btn td-play"
            onClick={() => setPlaying((p) => !p)}
            aria-label={playing ? 'Pause replay' : 'Play replay'}
            title={playing ? 'Pause replay' : 'Play replay'}
          >
            {playing ? <PauseIcon /> : <PlayIcon />}
          </button>

          <button
            type="button"
            className={`td-btn${onboardPov ? ' is-active' : ''}`}
            onClick={handleToggleOnboard}
            aria-pressed={onboardPov}
            title="Switch to driver's-eye 3D Onboard Halo Cockpit camera"
          >
            Onboard POV
          </button>

          <button
            type="button"
            className={`td-btn${followCam ? ' is-active' : ''}`}
            onClick={handleToggleFollow}
            aria-pressed={followCam}
          >
            Follow 3D
          </button>

          <button
            type="button"
            className="td-close"
            onClick={onToggleCollapsed || onClose}
            aria-label={onToggleCollapsed ? 'Hide HUD' : 'Close telemetry overlay'}
            title={
              onToggleCollapsed
                ? 'Hide HUD to view unobstructed 3D track'
                : 'Close telemetry overlay'
            }
          >
            ×
          </button>
        </div>
      </div>

      {/* Live running order across all active cars */}
      <div className="td-grid-strip" role="group" aria-label="Live race positions">
        {liveOrder.map((d, idx) => {
          const isFocus = focusedDriver && d.driverNumber === focusedDriver.driverNumber;
          return (
            <button
              key={d.driverNumber}
              type="button"
              className={`td-chip${isFocus ? ' is-focused' : ''}${d.retired ? ' is-out' : ''}`}
              style={{ '--chip-color': d.color }}
              onClick={() => onFocusDriver && onFocusDriver(d.driverNumber)}
              title={`Focus ${d.acronym} · Lap ${d.lapNumber} (${d.speed} km/h)`}
            >
              <span className="td-chip-pos">{idx + 1}</span>
              <span className="td-chip-dot" />
              <span className="td-chip-tla">{d.acronym}</span>
            </button>
          );
        })}
      </div>

      <div className="td-duel">
        <DriverReadout
          driver={leaderDriver}
          sample={sLeader}
          color={leaderColor}
          labelTag="P1"
          isRace={isRace}
          align="left"
        />

        <div className="td-center">
          <span className="td-clock">
            {isRace
              ? `${formatRaceClock(currentTime)} / ${formatRaceClock(maxDuration)}`
              : `${currentTime.toFixed(2)}s / ${maxDuration.toFixed(2)}s`}
          </span>
          <strong className={`td-delta ${deltaClass}`}>{deltaText}</strong>
        </div>

        <DriverReadout
          driver={focusedDriver}
          sample={sFocused}
          color={focusedColor}
          labelTag={focusedDriver?.driverNumber === leaderDriver?.driverNumber ? 'FOCUS' : 'VS P1'}
          isRace={isRace}
          align="right"
        />
      </div>

      <div
        className="td-chart-wrap"
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          scrubFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) scrubFromClientX(e.clientX);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          preserveAspectRatio="none"
          className="td-chart"
          aria-label="Interactive race timeline scrubber"
        >
          {pathLeader && <path d={pathLeader} fill="none" stroke={leaderColor} strokeWidth="2.2" />}
          {pathFocused && (
            <path
              d={pathFocused}
              fill="none"
              stroke={focusedColor}
              strokeWidth="1.9"
              strokeDasharray="5 3"
              strokeOpacity="0.95"
            />
          )}
          <line
            x1={(progress * SVG_W).toFixed(1)}
            y1="0"
            x2={(progress * SVG_W).toFixed(1)}
            y2={SVG_H}
            stroke="#ccff00"
            strokeWidth="2"
          />
        </svg>
      </div>
    </section>
  );
}
