// ==============================
//  LiveTelemetryDock — Real-Time F1 SignalR 3D Map Projection & Telemetry HUD
// ==============================
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { sampleTelemetryAtProgress } from '../utils/data.js';
import DriverOnboardOverlay from './DriverOnboardOverlay.jsx';
import LiveBroadcastBanner from './LiveBroadcastBanner.jsx';
import LiveBroadcastTower from './LiveBroadcastTower.jsx';
import {
  asList,
  buildLiveRows,
  isLiveSessionEnded,
  parseGapSeconds,
  parseLapTimeSeconds,
  segmentTone,
} from '../utils/live.js';

const TRACK_FLAGS = {
  1: { label: 'Green Flag', color: '#00ffa3' },
  2: { label: 'Yellow Flag', color: '#f2c94c' },
  4: { label: 'Safety Car', color: '#ff9f1a' },
  5: { label: 'Red Flag', color: '#ff4d4f' },
  6: { label: 'VSC', color: '#ff9f1a' },
  7: { label: 'VSC Ending', color: '#ff9f1a' },
};

const COMPOUND_META = {
  SOFT: ['S', '#ff4d4d'],
  MEDIUM: ['M', '#f2c94c'],
  HARD: ['H', '#e8eaf0'],
  INTERMEDIATE: ['I', '#00ffa3'],
  WET: ['W', '#38bdf8'],
};

function wrap01(v) {
  return ((v % 1) + 1) % 1;
}

function shortestArcDelta(from, to) {
  let d = to - from;
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return d;
}

function extractSegmentProgress(row) {
  const sectors = row.sectors || [];
  let totalSegs = 0;
  let lastGlobal = -1;
  let activeSecIdx = -1;
  let activeSegIdx = -1;
  let activeSecLen = 1;
  let pitActive = false;

  for (let sIdx = 0; sIdx < sectors.length; sIdx += 1) {
    const segs = sectors[sIdx]?.segments || [];
    const len = segs.length || 0;
    let lastInThisSec = -1;
    for (let i = 0; i < len; i += 1) {
      const code = Number(segs[i]) || 0;
      if (code === 2064) pitActive = true;
      else if (code > 0) lastInThisSec = i;
    }
    if (lastInThisSec >= 0) {
      activeSecIdx = sIdx;
      activeSegIdx = lastInThisSec;
      activeSecLen = Math.max(1, len);
      lastGlobal = totalSegs + lastInThisSec;
      if (lastInThisSec < len - 1) {
        for (let rem = sIdx; rem < sectors.length; rem += 1) {
          totalSegs += (sectors[rem]?.segments || []).length;
        }
        break;
      }
    }
    totalSegs += len;
  }

  const total = totalSegs || 26;
  const allActive =
    activeSecIdx === Math.max(0, sectors.length - 1) && activeSegIdx === activeSecLen - 1;

  let segStart = 0;
  let segEnd = 0.04;
  let frac = null;
  if (activeSecIdx >= 0) {
    const secCount = Math.max(1, sectors.length || 3);
    const secBase = activeSecIdx / secCount;
    const secSpan = 1 / secCount;
    segStart = secBase + (activeSegIdx / activeSecLen) * secSpan;
    segEnd = secBase + (Math.min(activeSecLen, activeSegIdx + 0.96) / activeSecLen) * secSpan;
    frac = secBase + ((activeSegIdx + 0.35) / activeSecLen) * secSpan;
  }

  return {
    total,
    lastActive: lastGlobal,
    pitActive,
    allActive,
    segStart,
    segEnd,
    frac,
  };
}

function LiveDriverCard({ row, sample, labelTag, align = 'left', ended = false }) {
  if (!row) return null;
  const comp = row.compound ? COMPOUND_META[row.compound] || [row.compound[0], '#8b93a7'] : null;
  const speed = ended
    ? 0
    : Number(row.speeds?.st?.v) || Number(row.speeds?.fl?.v) || sample?.speed || 0;
  const drsOpen = !ended && (sample?.drs || 0) >= 10;
  const gearLabel = row.retired
    ? 'OUT'
    : ended
      ? 'FIN'
      : row.inPit
        ? 'PIT'
        : sample?.gear
          ? `G${sample.gear}`
          : '—';

  return (
    <div className={`td-driver td-driver-${align}`} style={{ '--team-color': row.color }}>
      <div className="td-driver-head">
        <span className="td-swatch" />
        <strong className="td-tla">{row.tla}</strong>
        {labelTag && <span className="td-tag">{labelTag}</span>}
        {comp && (
          <span className="td-tire-badge" style={{ borderColor: comp[1], color: comp[1] }}>
            {comp[0]}
          </span>
        )}
        <span className="td-laptime">{row.last?.v || row.best?.v || `L${row.laps || 1}`}</span>
        <span className={`td-drs${drsOpen ? ' is-open' : ''}`}>DRS</span>
      </div>

      <div className="td-metrics">
        <span className="td-speed">
          <strong>{speed}</strong>
          <small>km/h</small>
        </span>
        <span className="td-gear">{gearLabel}</span>
        <div className="live-dock-secs" aria-label="Live mini-sectors">
          {(row.sectors || []).map((sec, idx) => (
            <div key={idx} className="live-dock-sec">
              {(sec.segments?.length ? sec.segments.slice(0, 8) : Array(8).fill(0)).map(
                (code, i) => (
                  <i key={i} className={`live-seg is-${segmentTone(code)}`} />
                )
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function LiveTelemetryDock({
  liveState,
  conn,
  feedStatus,
  trackProfile,
  circuit,
  focusedNum,
  onFocusDriver,
  mapRef,
  fullscreen = false,
  embed = false,
  initialFollow,
  collapsed = false,
  onToggleCollapsed,
  onClose,
}) {
  const [followCam, setFollowCam] = useState(() =>
    embed ? Boolean(initialFollow) : !isLiveSessionEnded(liveState) && !collapsed
  );
  const [onboardPov, setOnboardPov] = useState(false);
  const [sampleByNum, setSampleByNum] = useState({});

  const followRef = useRef(followCam);
  followRef.current = followCam;

  const onboardRef = useRef(onboardPov);
  onboardRef.current = onboardPov;

  const focusRef = useRef(focusedNum);
  focusRef.current = focusedNum;

  const collapsedRef = useRef(collapsed);
  collapsedRef.current = collapsed;

  const trackStatusRef = useRef('');
  trackStatusRef.current = String(liveState?.TrackStatus?.Status || '');

  const samples = trackProfile?.samples || [];
  const rows = useMemo(() => buildLiveRows(liveState), [liveState]);
  const info = liveState?.SessionInfo;
  const lap = liveState?.LapCount;
  const weather = liveState?.WeatherData;
  const trackFlag = TRACK_FLAGS[String(liveState?.TrackStatus?.Status)] || null;
  const sessState = liveState?.SessionStatus?.Status || info?.SessionStatus || '';
  const latestRc = useMemo(() => {
    const msgs = asList(liveState?.RaceControlMessages?.Messages);
    return msgs.length ? msgs[msgs.length - 1] : null;
  }, [liveState]);

  const isSessionEnded = isLiveSessionEnded(liveState);
  const isSessionLive = !isSessionEnded && (sessState === 'Started' || sessState === 'Resumed');

  // Release Follow 3D & Onboard POV framing cleanly when session ends or HUD is hidden
  useEffect(() => {
    if (!isSessionEnded && !collapsed) return;
    const wasTracking = followRef.current || onboardRef.current;
    setFollowCam(false);
    setOnboardPov(false);
    if (wasTracking && mapRef.current && mapRef.current.setFollowCam) {
      mapRef.current.setFollowCam(false, null);
    }
  }, [isSessionEnded, collapsed, mapRef]);

  // Sync Follow 3D & Focused Driver from parent mobile WebView / iframe without reload
  useEffect(() => {
    if (!embed) return undefined;
    const applyControl = (ctrl) => {
      if (!ctrl || typeof ctrl !== 'object') return;
      if (typeof ctrl.follow === 'boolean') {
        setFollowCam(ctrl.follow);
        if (!ctrl.follow && mapRef.current && mapRef.current.setFollowCam) {
          mapRef.current.setFollowCam(false, null);
        }
      }
      if (ctrl.focus != null && ctrl.focus !== '' && onFocusDriver) {
        onFocusDriver(String(ctrl.focus));
      }
    };
    const onMessage = (ev) => {
      let data = ev?.data;
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      if (data?.type === 'apex-embed-control') applyControl(data);
    };
    const onCustom = (ev) => applyControl(ev?.detail);
    window.addEventListener('message', onMessage);
    window.addEventListener('apex-embed-control', onCustom);
    return () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('apex-embed-control', onCustom);
    };
  }, [embed, mapRef, onFocusDriver]);

  // Derive estimated lap time in seconds from live TimingData or cached reference lap
  const estLapSec = useMemo(() => {
    const candidates = [];
    for (const r of rows) {
      const b = parseLapTimeSeconds(r.best?.v);
      const l = parseLapTimeSeconds(r.last?.v);
      if (b) candidates.push(b);
      else if (l) candidates.push(l);
    }
    if (candidates.length) {
      candidates.sort((a, b) => a - b);
      return Math.max(45, Math.min(160, candidates[Math.floor(candidates.length / 2)] * 1.03));
    }
    return trackProfile?.lapDuration || 90;
  }, [rows, trackProfile]);

  const liveEngineRef = useRef({
    estLapSec: 90,
    isLive: false,
    ended: false,
    rows: [],
    samples: [],
    cars: new Map(), // num -> { renderP, targetP, lastSeg, anchorT, anchorP }
  });

  liveEngineRef.current.estLapSec = estLapSec;
  liveEngineRef.current.rows = rows;
  liveEngineRef.current.samples = samples;
  liveEngineRef.current.ended = isSessionEnded;

  // Determine whether cars are actively running (never keep moving after session ends)
  const hasCarsMoving = useMemo(() => {
    if (isSessionEnded) return false;
    if (isSessionLive) return true;
    return rows.some((r) => r.laps > 0 || Boolean(r.best?.v) || Boolean(r.last?.v));
  }, [isSessionEnded, isSessionLive, rows]);
  liveEngineRef.current.isLive = hasCarsMoving;

  // Update target progress smoothly without snapping cars backward on SignalR deltas
  useEffect(() => {
    if (!rows.length || isSessionEnded) return;
    const now = performance.now();
    const eng = liveEngineRef.current;
    const cars = eng.cars;
    const leader = rows[0];
    const leaderSec = leader ? extractSegmentProgress(leader) : null;

    if (
      leader &&
      hasCarsMoving &&
      leaderSec &&
      !leader.inPit &&
      !leader.retired &&
      !leader.stopped
    ) {
      let lc = cars.get(leader.num);
      if (!lc) {
        lc = {
          renderP: leaderSec.frac ?? 0.02,
          targetP: leaderSec.frac ?? 0.02,
          lastSeg: leaderSec.lastActive,
          segWindow: leaderSec,
          anchorT: now,
          anchorP: leaderSec.frac ?? 0.02,
        };
        cars.set(leader.num, lc);
      } else {
        lc.segWindow = leaderSec;
        if (leaderSec.lastActive !== lc.lastSeg && leaderSec.lastActive >= 0) {
          lc.lastSeg = leaderSec.lastActive;
          lc.anchorT = now;
          lc.anchorP = leaderSec.frac ?? (leaderSec.lastActive + 0.35) / leaderSec.total;
          const dAhead = shortestArcDelta(lc.targetP, leaderSec.segStart);
          if (dAhead > 0.015 && dAhead < 0.35) {
            lc.targetP = wrap01(lc.targetP + dAhead * 0.65);
          } else if (Math.abs(dAhead) >= 0.35 && leaderSec.frac != null) {
            lc.targetP = leaderSec.frac;
          }
        }
      }
    }

    const leaderP = (leader && cars.get(leader.num)?.targetP) || 0.02;

    rows.forEach((r, idx) => {
      let c = cars.get(r.num);
      const seg = extractSegmentProgress(r);

      if (!c) {
        let initialP;
        if (!hasCarsMoving) {
          initialP = wrap01(0.996 - idx * 0.0034);
        } else if (r.inPit) {
          initialP = 0.992;
        } else if (r.retired || r.stopped) {
          initialP = wrap01(0.994 - idx * 0.003);
        } else if (idx === 0) {
          initialP = leaderP;
        } else {
          const gapSec = parseGapSeconds(r.gap);
          if (gapSec != null) {
            initialP = wrap01(leaderP - gapSec / estLapSec);
            if (seg.lastActive >= 0 && !seg.allActive && seg.frac != null) {
              if (Math.abs(shortestArcDelta(initialP, seg.frac)) > 0.14) initialP = seg.frac;
            }
          } else if (seg.frac != null && !seg.allActive) {
            initialP = wrap01(seg.frac - idx * 0.004);
          } else {
            initialP = wrap01(leaderP - idx * 0.032);
          }
        }
        cars.set(r.num, {
          renderP: initialP,
          targetP: initialP,
          lastSeg: seg.lastActive,
          segWindow: seg,
          anchorT: now,
          anchorP: initialP,
        });
        return;
      }

      c.segWindow = seg;
      if (!hasCarsMoving) {
        c.targetP = wrap01(0.996 - idx * 0.0034);
      } else if (r.inPit) {
        c.targetP = 0.992;
      } else if (r.retired || r.stopped) {
        c.targetP = c.renderP;
      } else if (idx === 0) {
        if (seg.lastActive !== c.lastSeg && seg.lastActive >= 0) {
          c.lastSeg = seg.lastActive;
          const dAhead = shortestArcDelta(c.targetP, seg.segStart);
          if (dAhead > 0.015 && dAhead < 0.35) {
            c.targetP = wrap01(c.targetP + dAhead * 0.65);
          } else if (Math.abs(dAhead) >= 0.35 && seg.frac != null) {
            c.targetP = seg.frac;
          }
        }
      } else {
        c.lastSeg = seg.lastActive;
        const gapSec = parseGapSeconds(r.gap);
        let desiredP;
        if (gapSec != null) {
          desiredP = wrap01(leaderP - gapSec / estLapSec);
          if (seg.lastActive >= 0 && !seg.allActive && seg.frac != null) {
            if (Math.abs(shortestArcDelta(desiredP, seg.frac)) > 0.14) desiredP = seg.frac;
          }
        } else if (seg.frac != null && !seg.allActive) {
          desiredP = wrap01(seg.frac - idx * 0.004);
        } else {
          desiredP = wrap01(leaderP - idx * 0.032);
        }
        const delta = shortestArcDelta(c.targetP, desiredP);
        if (delta > 0.02 || Math.abs(delta) > 0.25) {
          c.targetP = wrap01(c.targetP + delta * 0.5);
        }
      }
    });
  }, [rows, hasCarsMoving, isSessionEnded, estLapSec]);

  // 60fps smooth interpolation + dead-reckoning push to 3D satellite map
  useEffect(() => {
    if (!samples.length) return undefined;
    let rafId = 0;
    let lastFrame = performance.now();
    let lastHud = 0;

    const tick = (now) => {
      const dt = Math.min((now - lastFrame) / 1000, 0.1);
      lastFrame = now;

      const eng = liveEngineRef.current;
      const curRows = eng.rows;
      if (eng.ended) {
        if (mapRef.current && mapRef.current.updateTelemetryCars) {
          mapRef.current.updateTelemetryCars([], null);
        }
        return;
      }
      const features = [];
      let followTarget = null;
      const hudSamples = {};
      let leaderRenderP = null;

      // When HUD is hidden, show full-track overview without highlighting or following any driver
      const activeFocus = collapsedRef.current
        ? null
        : focusRef.current && curRows.some((r) => r.num === focusRef.current)
          ? focusRef.current
          : curRows[1]?.num || curRows[0]?.num;

      for (let idx = 0; idx < curRows.length; idx += 1) {
        const r = curRows[idx];
        // Omit retired / DNF cars from the live track circuit surface
        if (r.retired || r.stopped) continue;
        const car = eng.cars.get(r.num);
        if (!car) continue;

        const onTrack = eng.isLive && !r.inPit;
        if (onTrack) {
          let speedScale = 1;
          const sw = car.segWindow;
          if (sw && sw.lastActive >= 0 && !sw.allActive) {
            const ahead = shortestArcDelta(sw.segEnd, car.targetP);
            const behind = shortestArcDelta(car.targetP, sw.segStart);
            if (ahead > 0 && ahead < 0.35) {
              const fade = Math.min(1, ahead / 0.04);
              speedScale = Math.max(0.08, 1 - fade * 0.92);
            } else if (behind > 0.01 && behind < 0.25) {
              speedScale = Math.min(1.85, 1 + behind * 12);
            }
          }
          car.targetP = wrap01(car.targetP + (dt / eng.estLapSec) * speedScale);
        }
        const arc = shortestArcDelta(car.renderP, car.targetP);
        if (onTrack && arc <= 0 && arc > -0.3) {
          car.renderP = wrap01(car.renderP + (dt / eng.estLapSec) * 0.12);
        } else {
          car.renderP = wrap01(car.renderP + arc * Math.min(1, dt * (eng.isLive ? 4.5 : 8)));
        }

        const pt = sampleTelemetryAtProgress(samples, car.renderP);
        if (!pt) continue;
        if (leaderRenderP === null) leaderRenderP = car.renderP;

        const isFocused = r.num === activeFocus;
        if (isFocused) {
          followTarget = onboardRef.current
            ? { lngLat: [pt.lon, pt.lat], heading: pt.heading, onboard: true }
            : [pt.lon, pt.lat];
        }
        if (idx === 0 || isFocused) hudSamples[r.num] = pt;

        const statusTag = r.inPit ? ' PIT' : '';
        features.push({
          type: 'Feature',
          id: Number(r.num) || idx + 1,
          geometry: { type: 'Point', coordinates: [pt.lon, pt.lat] },
          properties: {
            id: Number(r.num) || idx + 1,
            rank: isFocused ? 0 : idx + 1,
            focused: isFocused ? 1 : 0,
            inPit: r.inPit ? 1 : 0,
            bearing: Number(pt.heading) || 0,
            color: r.color,
            label: isFocused ? `${r.tla}${statusTag || ` P${r.pos}`}` : `${r.tla}${statusTag}`,
          },
        });
      }

      if (trackStatusRef.current === '4' && leaderRenderP !== null) {
        const scPt = sampleTelemetryAtProgress(samples, wrap01(leaderRenderP + 0.015));
        if (scPt) {
          features.push({
            type: 'Feature',
            id: 'SC',
            geometry: { type: 'Point', coordinates: [scPt.lon, scPt.lat] },
            properties: {
              id: 'SC',
              rank: 0.5,
              focused: 0,
              isSafetyCar: 1,
              bearing: Number(scPt.heading) || 0,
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

      if (now - lastHud >= 220) {
        lastHud = now;
        setSampleByNum(hudSamples);
      }
      rafId = requestAnimationFrame(tick);
    };

    if (isSessionEnded) {
      if (mapRef.current && mapRef.current.updateTelemetryCars) {
        mapRef.current.updateTelemetryCars([], null);
      }
      setSampleByNum({});
      return undefined;
    }

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (mapRef.current && mapRef.current.updateTelemetryCars) {
        mapRef.current.updateTelemetryCars([], null);
      }
    };
  }, [samples, mapRef, isSessionEnded]);

  const handleToggleFollow = () => {
    const next = !followCam;
    setFollowCam(next);
    if (!next) setOnboardPov(false);
    const activeNum =
      focusedNum && rows.some((r) => r.num === focusedNum)
        ? focusedNum
        : rows[1]?.num || rows[0]?.num;
    const pt = activeNum ? sampleByNum[activeNum] : null;
    if (mapRef.current && mapRef.current.setFollowCam) {
      mapRef.current.setFollowCam(next, pt ? [pt.lon, pt.lat] : null);
    }
  };

  const handleToggleOnboard = () => {
    const next = !onboardPov;
    setOnboardPov(next);
    const activeNum =
      focusedNum && rows.some((r) => r.num === focusedNum)
        ? focusedNum
        : rows[1]?.num || rows[0]?.num;
    const pt = activeNum ? sampleByNum[activeNum] : null;
    if (next) {
      setFollowCam(true);
      if (mapRef.current && mapRef.current.setFollowCam) {
        mapRef.current.setFollowCam(
          true,
          pt ? { lngLat: [pt.lon, pt.lat], heading: pt.heading, onboard: true } : null
        );
      }
    } else if (mapRef.current && mapRef.current.setFollowCam) {
      mapRef.current.setFollowCam(followCam, pt ? [pt.lon, pt.lat] : null);
    }
  };

  const leaderRow = rows[0] || null;
  const focusedRow = rows.find((r) => r.num === focusedNum) || rows[1] || leaderRow;
  const effectiveFocusNum = collapsed ? null : focusedRow?.num || focusedNum;

  const bannerNode = useMemo(
    () =>
      fullscreen && !embed ? (
        <LiveBroadcastBanner liveState={liveState} rows={rows} onFocusDriver={onFocusDriver} />
      ) : null,
    [fullscreen, embed, liveState, rows, onFocusDriver]
  );

  const towerNode = useMemo(
    () =>
      fullscreen && !embed && rows.length > 0 ? (
        <LiveBroadcastTower
          rows={rows}
          lap={lap}
          sessionName={info?.Name || info?.Type}
          trackFlag={trackFlag}
          focusedNum={effectiveFocusNum}
          onFocusDriver={onFocusDriver}
        />
      ) : null,
    [fullscreen, embed, rows, lap, info?.Name, info?.Type, trackFlag, effectiveFocusNum, onFocusDriver]
  );

  const handleSwitchOnboardDriver = (delta) => {
    const activeRows = rows.filter((r) => !r.retired && !r.stopped);
    if (!activeRows.length || !onFocusDriver) return;
    const curIdx = activeRows.findIndex((r) => r.num === focusedRow?.num);
    const next =
      activeRows[((curIdx >= 0 ? curIdx : 0) + delta + activeRows.length) % activeRows.length];
    if (next) onFocusDriver(next.num);
  };

  const connLabel =
    conn === 'open'
      ? feedStatus === 'connected'
        ? isSessionLive
          ? 'LIVE'
          : (sessState || 'CONNECTED').toUpperCase()
        : feedStatus.toUpperCase()
      : 'CONNECTING…';

  if (embed) {
    return null;
  }

  if (onboardPov && !isSessionEnded && focusedRow) {
    const activeRows = rows.filter((r) => !r.retired && !r.stopped);
    const focIdx = activeRows.findIndex((r) => r.num === focusedRow.num);
    const aheadRow = focIdx > 0 ? activeRows[focIdx - 1] : null;
    const behindRow = focIdx >= 0 && focIdx + 1 < activeRows.length ? activeRows[focIdx + 1] : null;
    return (
      <DriverOnboardOverlay
        driver={focusedRow}
        sample={sampleByNum[focusedRow.num]}
        position={focusedRow.pos || 1}
        lapLabel={
          lap?.CurrentLap != null ? `LAP ${lap.CurrentLap} / ${lap.TotalLaps ?? '–'}` : 'LIVE'
        }
        clockLabel={trackFlag?.label || info?.Meeting?.Name || ''}
        aheadInfo={
          aheadRow ? { tla: aheadRow.tla, gap: aheadRow.interval || `P${aheadRow.pos}` } : null
        }
        behindInfo={
          behindRow ? { tla: behindRow.tla, gap: behindRow.interval || `P${behindRow.pos}` } : null
        }
        raceAlert={latestRc ? { type: 'RACE CONTROL', text: latestRc.Message } : null}
        playing={isSessionLive}
        onSwitchDriver={handleSwitchOnboardDriver}
        onExit={handleToggleOnboard}
      />
    );
  }

  if (collapsed) {
    return (
      <>
        {towerNode}
        {bannerNode}
        <div className="live-hud-pill glass" role="region" aria-label="Live race minimal controls">
          <div className="live-hud-status">
            <i className="live-dot live-map-dot" aria-hidden="true" />
            <span>
              {lap?.CurrentLap != null ? `LAP ${lap.CurrentLap} / ${lap.TotalLaps ?? '–'}` : 'LIVE'}
            </span>
          </div>

          <span className="live-hud-sep" aria-hidden="true" />

          <Link to="/dashboard/live" className="live-hud-btn">
            Timing
          </Link>

          <button
            type="button"
            className="live-hud-close"
            onClick={onToggleCollapsed || onClose}
            aria-label={onToggleCollapsed ? 'Show HUD' : 'Exit live race overlay'}
            title={onToggleCollapsed ? 'Show HUD' : 'Exit Live Map'}
          >
            ×
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      {towerNode}
      {bannerNode}
      <section
        className={`telemetry-dock glass live-map-dock${fullscreen ? ' is-fullscreen' : ''}`}
        aria-label="Live race 3D map overlay"
      >
        <div className="td-top">
          <div className="td-title-wrap">
            <span className="td-badge live-map-badge">
              <i className="live-dot live-map-dot" aria-hidden="true" />
              {connLabel}
            </span>
            <span className="td-badge">
              {lap?.CurrentLap != null
                ? `LAP ${lap.CurrentLap} / ${lap.TotalLaps ?? '–'} · ${rows.length} CARS`
                : `${rows.length} CARS`}
            </span>
            <span className="td-session-label">
              {info?.Meeting?.Name || circuit?.location}
              {info?.Name ? ` · ${info.Name}` : ''}
            </span>
            {trackFlag && (
              <span className="live-map-flag" style={{ color: trackFlag.color }}>
                {trackFlag.label}
              </span>
            )}
            {weather && (
              <span className="td-session-label hide-sm">
                {weather.AirTemp}°C Air · {weather.TrackTemp}°C Track
              </span>
            )}
          </div>

          <div className="td-controls">
            {!isSessionEnded && (
              <>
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
              </>
            )}

            <Link to="/dashboard/live" className="td-btn">
              Timing Tower
            </Link>

            <button
              type="button"
              className="td-close"
              onClick={onToggleCollapsed || onClose}
              aria-label={onToggleCollapsed ? 'Hide HUD' : 'Close live race overlay'}
              title={
                onToggleCollapsed
                  ? 'Hide HUD to view unobstructed 3D track'
                  : 'Close live race overlay'
              }
            >
              ×
            </button>
          </div>
        </div>

        {/* Live F1 Classification Strip */}
        <div className="td-grid-strip" role="group" aria-label="Live race classification">
          {rows.map((r) => {
            const isFocus = focusedRow && r.num === focusedRow.num;
            return (
              <button
                key={r.num}
                type="button"
                className={`td-chip${isFocus ? ' is-focused' : ''}${r.retired ? ' is-out' : ''}`}
                style={{ '--chip-color': r.color }}
                onClick={() => onFocusDriver && onFocusDriver(r.num)}
                title={`Focus ${r.tla} · P${r.pos}${r.gap ? ` (${r.gap})` : ''}`}
              >
                <span className="td-chip-pos">{r.pos}</span>
                <span className="td-chip-dot" />
                <span className="td-chip-tla">{r.tla}</span>
              </button>
            );
          })}
        </div>

        <div className="td-duel">
          <LiveDriverCard
            row={leaderRow}
            sample={leaderRow ? sampleByNum[leaderRow.num] : null}
            labelTag="P1"
            align="left"
            ended={isSessionEnded}
          />

          <div className="td-center">
            <span className="td-clock">
              {isSessionEnded
                ? lap?.CurrentLap != null
                  ? `LAP ${lap.CurrentLap} / ${lap.TotalLaps ?? '–'} · FIN`
                  : 'RACE ENDED'
                : hasCarsMoving
                  ? lap?.CurrentLap != null
                    ? `LAP ${lap.CurrentLap} / ${lap.TotalLaps ?? '–'}`
                    : 'ON TRACK'
                  : 'STARTING GRID'}
            </span>
            <strong className="td-delta is-behind">
              {focusedRow?.num === leaderRow?.num
                ? 'LEADER'
                : focusedRow?.retired
                  ? 'RETIRED'
                  : focusedRow?.inPit
                    ? 'IN PIT'
                    : focusedRow?.gap || focusedRow?.interval || `P${focusedRow?.pos || '–'}`}
            </strong>
          </div>

          <LiveDriverCard
            row={focusedRow}
            sample={focusedRow ? sampleByNum[focusedRow.num] : null}
            labelTag={focusedRow?.num === leaderRow?.num ? 'FOCUS' : `P${focusedRow?.pos || '–'}`}
            align="right"
            ended={isSessionEnded}
          />
        </div>

        {!fullscreen && latestRc && (
          <div className="live-map-rc">
            <span className="live-map-rc-tag">RACE CONTROL</span>
            <span className="live-map-rc-msg">{latestRc.Message}</span>
          </div>
        )}
      </section>
    </>
  );
}
