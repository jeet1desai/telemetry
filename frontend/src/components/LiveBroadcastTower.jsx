// ==============================
//  LiveBroadcastTower — Official F1 Broadcast-Style Left Classification Tower
// ==============================
import { useState } from 'react';
import { ConstructorMark } from './CountryFlag.jsx';

function F1BroadcastLogo() {
  return (
    <svg className="live-tower-f1" viewBox="0 0 64 16" fill="none" aria-hidden="true">
      <path
        d="M2.2 15L12.6 4.6C14.8 2.4 17.6 1.2 21.2 1.2H52.5L47.7 6H22.2C20.5 6 19.3 6.5 18 7.8L10.8 15H2.2Z"
        fill="#ffffff"
      />
      <path
        d="M13.5 15L19.1 9.4C20.5 8 22 7.4 24.1 7.4H46.3L41.8 11.9H25.2C24 11.9 23.1 12.2 22.1 13.2L20.3 15H13.5Z"
        fill="#ffffff"
      />
      <path d="M55.4 1.2H63.2L49.4 15H41.6L55.4 1.2Z" fill="#ffffff" />
    </svg>
  );
}

function FastestLapBadge() {
  return (
    <span className="live-tower-fl" title="Fastest Lap" aria-label="Fastest Lap">
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8.7" r="4.8" stroke="#ffffff" strokeWidth="1.4" />
        <path
          d="M6.4 2.2H9.6M8 8.7V6.2M8 8.7L9.9 9.8"
          stroke="#ffffff"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

export default function LiveBroadcastTower({
  rows = [],
  lap,
  sessionName,
  trackFlag,
  focusedNum,
  onFocusDriver,
}) {
  const [collapsed, setCollapsed] = useState(false);

  const sessionTag =
    String(sessionName || 'Race')
      .replace(/\bGrand Prix\b/gi, '')
      .trim()
      .toUpperCase() || 'RACE';

  const currentLap = lap?.CurrentLap;
  const totalLaps = lap?.TotalLaps;

  if (collapsed) {
    return (
      <button
        type="button"
        className="live-tower-pill"
        onClick={() => setCollapsed(false)}
        aria-label="Expand live race timing tower"
        title="Show timing tower"
      >
        <F1BroadcastLogo />
        <span className="live-tower-pill-tag">{sessionTag}</span>
        {currentLap != null && (
          <span className="live-tower-pill-lap">
            L{currentLap}
            {totalLaps ? `/${totalLaps}` : ''}
          </span>
        )}
      </button>
    );
  }

  return (
    <aside
      className="live-tower"
      aria-label="Live race classification tower"
      style={trackFlag ? { '--tower-flag': trackFlag.color } : undefined}
    >
      <header className="live-tower-head">
        <div className="live-tower-brand">
          <F1BroadcastLogo />
          <span className="live-tower-session">{sessionTag}</span>
          <button
            type="button"
            className="live-tower-toggle"
            onClick={() => setCollapsed(true)}
            aria-label="Collapse timing tower"
            title="Collapse tower"
          >
            ‹
          </button>
        </div>

        <div className="live-tower-lap">
          {currentLap != null ? (
            <>
              <span className="live-tower-lap-lbl">LAP</span>{' '}
              <strong className="live-tower-lap-cur">{currentLap}</strong>
              {totalLaps != null && <span className="live-tower-lap-tot">/{totalLaps}</span>}
            </>
          ) : (
            <span className="live-tower-lap-lbl">GRID · {rows.length} CARS</span>
          )}
        </div>
      </header>

      <div className="live-tower-list" role="listbox" aria-label="Drivers classification">
        {rows.map((r) => {
          const isFocus = focusedNum === r.num;
          const isOut = r.retired || r.stopped;
          const isFastest = Boolean(r.best?.overall);
          return (
            <button
              key={r.num}
              type="button"
              role="option"
              aria-selected={isFocus}
              className={`live-tower-row${isFocus ? ' is-focused' : ''}${isOut ? ' is-out' : ''}`}
              style={{ '--row-team': r.color }}
              onClick={() => onFocusDriver && onFocusDriver(r.num)}
              title={`P${r.pos} ${r.lastName} · ${r.teamName}${r.gap ? ` (${r.gap})` : ''}`}
            >
              <span className="live-tower-pos">{r.pos}</span>
              <span className="live-tower-logo">
                <ConstructorMark
                  constructorId={r.constructorId}
                  constructorName={r.teamName}
                  teamColor={r.color}
                />
              </span>
              <span className="live-tower-name">{r.lastName.toUpperCase()}</span>
              {isOut ? (
                <span className="live-tower-stat is-out">OUT</span>
              ) : r.inPit ? (
                <span className="live-tower-stat is-pit">PIT</span>
              ) : null}
              {isFastest && <FastestLapBadge />}
            </button>
          );
        })}
      </div>
    </aside>
  );
}
