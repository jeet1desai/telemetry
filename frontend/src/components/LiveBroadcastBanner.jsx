// ==============================
//  LiveBroadcastBanner — F1 TV-Style Top-Center Race Control & Team Radio Feed
// ==============================
import { useEffect, useMemo, useRef, useState } from 'react';
import { ConstructorMark } from './CountryFlag.jsx';
import { buildLiveRaceControlList, buildLiveTeamRadioList } from '../utils/live.js';

const WAVE_HEIGHTS = [
  22, 44, 70, 36, 86, 52, 96, 62, 38, 78, 94, 48, 84, 62, 100, 56, 74, 42, 88, 60, 46, 76, 34, 64,
  48, 30, 42, 24,
];

function formatShortTime(utc) {
  if (!utc) return '';
  const m = /T(\d{2}:\d{2})/.exec(String(utc));
  return m ? m[1] : '';
}

function formatSec(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function PlayIcon() {
  return (
    <svg width="11" height="12" viewBox="0 0 11 12" fill="currentColor" aria-hidden="true">
      <path d="M2.2 1.3a.7.7 0 0 1 1.06-.6l6.7 4.4a.7.7 0 0 1 0 1.18l-6.7 4.4a.7.7 0 0 1-1.06-.6V1.3Z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg width="10" height="12" viewBox="0 0 10 12" fill="currentColor" aria-hidden="true">
      <rect x="1.2" y="1.4" width="2.7" height="9.2" rx="1" />
      <rect x="6.1" y="1.4" width="2.7" height="9.2" rx="1" />
    </svg>
  );
}

export default function LiveBroadcastBanner({ liveState, rows = [], onFocusDriver }) {
  const [channel, setChannel] = useState('auto'); // 'auto' | 'rc' | 'radio'
  const [rcOffset, setRcOffset] = useState(0);
  const [radioOffset, setRadioOffset] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [playingId, setPlayingId] = useState(null);
  const [audioProgress, setAudioProgress] = useState({ cur: 0, dur: 0 });
  const [audioError, setAudioError] = useState('');
  const audioRef = useRef(null);

  const rcList = useMemo(() => buildLiveRaceControlList(liveState), [liveState]);
  const radioList = useMemo(() => buildLiveTeamRadioList(liveState, rows), [liveState, rows]);

  const latestRc = rcList[rcList.length - 1] || null;
  const latestRadio = radioList[radioList.length - 1] || null;

  // Snap back to newest item automatically when a new feed entry arrives
  const prevCountsRef = useRef({ rc: rcList.length, radio: radioList.length });
  useEffect(() => {
    if (rcList.length > prevCountsRef.current.rc) setRcOffset(0);
    if (radioList.length > prevCountsRef.current.radio) setRadioOffset(0);
    prevCountsRef.current = { rc: rcList.length, radio: radioList.length };
  }, [rcList.length, radioList.length]);

  const activeKind = useMemo(() => {
    if (channel === 'rc' && rcList.length) return 'rc';
    if (channel === 'radio' && radioList.length) return 'radio';
    if (!rcList.length && !radioList.length) return null;
    if (!rcList.length) return 'radio';
    if (!radioList.length) return 'rc';
    return (latestRadio?.timeMs || 0) >= (latestRc?.timeMs || 0) ? 'radio' : 'rc';
  }, [channel, rcList.length, radioList.length, latestRc, latestRadio]);

  const safeRcIdx = Math.max(0, rcList.length - 1 - Math.min(rcOffset, rcList.length - 1));
  const safeRadioIdx = Math.max(
    0,
    radioList.length - 1 - Math.min(radioOffset, radioList.length - 1)
  );
  const currentRc = rcList[safeRcIdx] || null;
  const currentRadio = radioList[safeRadioIdx] || null;

  // Pause audio if selected radio clip changes
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (playingId && currentRadio?.id !== playingId) {
      el.pause();
      setPlayingId(null);
      setAudioProgress({ cur: 0, dur: 0 });
      setAudioError('');
    }
  }, [currentRadio?.id, playingId]);

  if (!activeKind) return null;

  const isRadio = activeKind === 'radio' && Boolean(currentRadio);
  const accentColor = isRadio ? currentRadio.color : currentRc?.color || '#f59e0b';
  const totalInView = isRadio ? radioList.length : rcList.length;
  const currentPosInView = (isRadio ? safeRadioIdx : safeRcIdx) + 1;
  const currentOffset = isRadio ? radioOffset : rcOffset;

  const stepMessage = (delta) => {
    if (isRadio) {
      setRadioOffset((v) => Math.max(0, Math.min(radioList.length - 1, v + delta)));
    } else {
      setRcOffset((v) => Math.max(0, Math.min(rcList.length - 1, v + delta)));
    }
  };

  const handleTogglePlay = async () => {
    const el = audioRef.current;
    if (!el || !currentRadio?.audioUrl) return;
    setAudioError('');
    if (playingId === currentRadio.id && !el.paused) {
      el.pause();
      setPlayingId(null);
      return;
    }
    try {
      if (el.src !== currentRadio.audioUrl) {
        el.src = currentRadio.audioUrl;
      }
      await el.play();
      setPlayingId(currentRadio.id);
    } catch {
      setPlayingId(null);
      setAudioError('Unavailable');
    }
  };

  if (collapsed) {
    const pillLabel = isRadio
      ? `RADIO · ${currentRadio.tla}`
      : `RC · ${currentRc.flag || currentRc.category}`.toUpperCase();
    return (
      <button
        type="button"
        className="live-tv-pill glass"
        style={{ '--tv-accent': accentColor }}
        onClick={() => setCollapsed(false)}
        title="Expand broadcast feed"
      >
        <i className="live-tv-pill-dot" aria-hidden="true" />
        <span>{pillLabel}</span>
      </button>
    );
  }

  const isPlaying = isRadio && playingId === currentRadio.id;

  return (
    <div
      className={`live-tv-banner glass${isRadio ? ' is-radio' : ' is-rc'}`}
      style={{ '--tv-accent': accentColor }}
      role="region"
      aria-label="Broadcast Race Control and Team Radio"
    >
      <div className="live-tv-top">
        <div className="live-tv-tabs" role="tablist" aria-label="Broadcast feed channel">
          {radioList.length > 0 && (
            <button
              type="button"
              role="tab"
              aria-selected={isRadio}
              className={`live-tv-tab${isRadio ? ' is-active' : ''}`}
              onClick={() => setChannel('radio')}
            >
              <i className="live-tv-tab-dot" aria-hidden="true" />
              <span>TEAM RADIO</span>
              <span className="live-tv-count">{radioList.length}</span>
            </button>
          )}
          {rcList.length > 0 && (
            <button
              type="button"
              role="tab"
              aria-selected={!isRadio}
              className={`live-tv-tab${!isRadio ? ' is-active' : ''}`}
              onClick={() => setChannel('rc')}
            >
              <i className="live-tv-tab-dot is-rc" aria-hidden="true" />
              <span>RACE CONTROL</span>
              <span className="live-tv-count">{rcList.length}</span>
            </button>
          )}
        </div>

        <div className="live-tv-actions">
          {totalInView > 1 && (
            <div className="live-tv-pager" aria-label="Message history navigation">
              <button
                type="button"
                className="live-tv-nav"
                disabled={currentPosInView <= 1}
                onClick={() => stepMessage(1)}
                aria-label="Older message"
                title="Older"
              >
                ‹
              </button>
              <span className="live-tv-idx">
                {currentPosInView}/{totalInView}
              </span>
              <button
                type="button"
                className="live-tv-nav"
                disabled={currentOffset === 0}
                onClick={() => stepMessage(-1)}
                aria-label="Newer message"
                title="Newer"
              >
                ›
              </button>
            </div>
          )}

          <button
            type="button"
            className="live-tv-min"
            onClick={() => setCollapsed(true)}
            aria-label="Minimize broadcast banner"
            title="Minimize"
          >
            –
          </button>
        </div>
      </div>

      {isRadio ? (
        <div className="live-tv-body is-radio">
          <button
            type="button"
            className="live-tv-driver-btn"
            onClick={() => onFocusDriver && onFocusDriver(currentRadio.num)}
            title={`Focus #${currentRadio.num} ${currentRadio.lastName} on 3D map`}
          >
            <span className="live-tv-mark">
              <ConstructorMark
                constructorId={currentRadio.constructorId}
                constructorName={currentRadio.teamName}
                teamColor={currentRadio.color}
              />
            </span>
            <span className="live-tv-drv-meta">
              <span className="live-tv-drv-num">#{currentRadio.num}</span>
              <strong className="live-tv-drv-name">{currentRadio.lastName}</strong>
            </span>
          </button>

          <div className={`live-tv-wave${isPlaying ? ' is-playing' : ''}`} aria-hidden="true">
            {WAVE_HEIGHTS.map((h, idx) => (
              <i
                key={idx}
                style={{
                  '--bar-h': `${h}%`,
                  animationDelay: `${(idx % 7) * 75}ms`,
                }}
              />
            ))}
          </div>

          <div className="live-tv-radio-ctrl">
            <span className="live-tv-radio-time">
              {audioError ||
                (isPlaying
                  ? formatSec(audioProgress.cur)
                  : formatShortTime(currentRadio.utc) || 'LIVE')}
            </span>
            <button
              type="button"
              className={`live-tv-play${isPlaying ? ' is-playing' : ''}`}
              onClick={handleTogglePlay}
              aria-label={isPlaying ? 'Pause team radio' : 'Play team radio'}
              title={isPlaying ? 'Pause audio' : 'Play team radio audio'}
            >
              {isPlaying ? <PauseIcon /> : <PlayIcon />}
            </button>
          </div>

          <audio
            ref={audioRef}
            preload="none"
            onTimeUpdate={(e) =>
              setAudioProgress({
                cur: e.currentTarget.currentTime,
                dur: e.currentTarget.duration,
              })
            }
            onEnded={() => {
              setPlayingId(null);
              setAudioProgress({ cur: 0, dur: 0 });
            }}
            onError={() => {
              setPlayingId(null);
              setAudioError('Unavailable');
            }}
          />
        </div>
      ) : (
        <div className="live-tv-body is-rc">
          <div className="live-tv-rc-meta">
            <span className="live-tv-fia">FIA RACE CONTROL</span>
            {currentRc.lap != null && <span className="live-tv-chip">LAP {currentRc.lap}</span>}
            {currentRc.flag && <span className="live-tv-chip is-flag">{currentRc.flag}</span>}
            <span className="live-tv-time">{formatShortTime(currentRc.utc)} UTC</span>
          </div>
          <div className="live-tv-rc-line">
            <p className="live-tv-rc-msg">{currentRc.message}</p>
            {currentRc.num && (
              <button
                type="button"
                className="live-tv-focus-btn"
                onClick={() => onFocusDriver && onFocusDriver(currentRc.num)}
                title={`Focus Car #${currentRc.num} on 3D map`}
              >
                #{currentRc.num}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
