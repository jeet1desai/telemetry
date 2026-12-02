// ==============================
//  Countdown — Live 1s tabular countdown to next F1 session
// ==============================
import { useEffect, useState } from 'react';

function splitMs(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  return {
    d: Math.floor(totalSec / 86400),
    h: Math.floor((totalSec % 86400) / 3600),
    m: Math.floor((totalSec % 3600) / 60),
    s: totalSec % 60,
  };
}

export default function Countdown({ target }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [target]);

  const diff = target ? new Date(target).getTime() - now : 0;
  if (!Number.isFinite(diff) || diff <= 0) {
    return (
      <div className="dash-countdown-live">
        <span className="dash-live-dot" aria-hidden="true" />
        <span>SESSION WINDOW ACTIVE</span>
      </div>
    );
  }

  const t = splitMs(diff);
  const cells = [
    ['DAYS', t.d],
    ['HRS', t.h],
    ['MIN', t.m],
    ['SEC', t.s],
  ];

  return (
    <div className="dash-countdown" aria-live="off">
      {cells.map(([label, val], idx) => (
        <div key={label} className={`dash-cd-cell${idx === 3 ? ' is-sec' : ''}`}>
          <strong>{String(val).padStart(2, '0')}</strong>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}
