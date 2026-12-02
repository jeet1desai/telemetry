// ==============================
//  AboutPage — Apex Platform Architecture, Modules, Shortcuts & Disclaimer
// ==============================
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import DashboardTopBar from '../components/DashboardTopBar.jsx';

const PLATFORM_STATS = [
  { value: '78', label: 'Mapped F1 Circuits' },
  { value: '77', label: 'Seasons · 1950–2026' },
  { value: '25', label: '3D Telemetry Tracks' },
  { value: '7 + FIA', label: 'News Feeds & PDFs' },
];

const MODULES = [
  {
    tag: 'SignalR Core',
    title: 'Ongoing Live Timing',
    to: '/dashboard/live',
    cta: 'Open Live Tower',
    desc: 'Direct WebSocket relay to Formula 1 SignalR Core with Lap, Sector, Tire, and Quali tabs, live mini-sector bars, pit/knockout badges, track weather, and race control messages.',
  },
  {
    tag: 'OpenF1 · 3D Map',
    title: 'Follow-3D Car Telemetry',
    to: '/dashboard/telemetry',
    cta: 'Launch Telemetry Lab',
    desc: 'Compare aligned 2023–2026 fastest laps directly over 3D satellite imagery with speed-colored racing lines, DRS zones, throttle/brake bars, and Follow-3D tracking camera.',
  },
  {
    tag: 'FIA Official',
    title: 'Stewards & FIA Documents',
    to: '/dashboard/fia-docs',
    cta: 'Browse FIA Docs',
    desc: 'Auto-synced steward infringements, classifications, starting grids, scrutineering notices, and race director bulletins stored in PostgreSQL with inline PDF previewing.',
  },
  {
    tag: 'PostgreSQL RSS',
    title: 'Split-Pane News & Reader',
    to: '/dashboard/news',
    cta: 'Read Paddock News',
    desc: 'Category-tagged headlines across BBC Sport, Motorsport.com, Autosport, RaceFans, PlanetF1, The Race, and GPfans with persistent full-article in-app reading.',
  },
  {
    tag: 'Jolpica-F1',
    title: 'Schedules & Championships',
    to: '/dashboard/schedules',
    cta: 'View Calendar',
    desc: 'Timezone-aware practice, qualifying, sprint, and Grand Prix schedules paired with driver and constructor standings plus full weekend race classifications.',
  },
  {
    tag: 'GeoJSON Atlas',
    title: '3D Satellite Globe',
    to: '/',
    cta: 'Explore 3D Globe',
    desc: 'Interactive orbital globe and circuit directory spanning all 78 historic and active Grand Prix venues with altitude, lap distance, first GP year, and track geometry.',
  },
];

const DATA_PIPELINES = [
  { name: 'Live Timing Feed', detail: 'F1 SignalR Core WebSocket -> /ws/live relay' },
  { name: '3D Car Telemetry', detail: 'OpenF1 car & GPS + 2D transform -> PostgreSQL' },
  { name: 'Official FIA Bulletins', detail: 'FIA.com auto-sync + inline PDF proxy -> PostgreSQL' },
  { name: 'Paddock Journalism', detail: '7 RSS feeds + HTML article cache -> PostgreSQL' },
  { name: 'Calendar & Standings', detail: 'Jolpica-F1 API -> PostgreSQL cache (paddock_cache)' },
  { name: 'Satellite Map & Globe', detail: 'MapLibre GL JS + Esri World Imagery' },
];

export default function AboutPage() {
  useEffect(() => {
    document.title = 'About · Apex';
  }, []);

  return (
    <div className="page-shell">
      <DashboardTopBar subtitle="Platform & Architecture" />

      <main className="page-main about-main">
        <section className="about-hero glass">
          <div>
            <p className="dir-eyebrow">APEX PITWALL &amp; TELEMETRY SUITE</p>
            <h1 className="dir-title">
              Built for Live Timing, 3D Telemetry &amp; Race Intelligence
            </h1>
            <p className="about-copy" style={{ marginTop: 10 }}>
              Apex combines Formula 1™ circuit geometry, Follow-3D satellite lap comparisons,
              ongoing SignalR Core timing towers, automated FIA document archiving, timezone-local
              race calendars, and full-article motorsport journalism in a single PostgreSQL-backed
              app.
            </p>
            <div className="about-actions" style={{ marginTop: 16 }}>
              <Link to="/dashboard" className="btn btn-primary">
                Open Pitwall Dashboard
              </Link>
              <Link to="/" className="btn btn-ghost">
                Launch 3D Satellite Globe
              </Link>
              <Link to="/dashboard/live" className="btn btn-ghost">
                Live Timing
              </Link>
            </div>
          </div>

          <div className="about-stats-grid" aria-label="Platform scale metrics">
            {PLATFORM_STATS.map((st) => (
              <div key={st.label} className="about-stat">
                <strong>{st.value}</strong>
                <span>{st.label}</span>
              </div>
            ))}
          </div>
        </section>

        <div className="about-section-head">
          <h2>Platform Modules</h2>
          <span>Click any module to open it directly</span>
        </div>

        <section className="about-modules-grid" aria-label="Apex platform modules">
          {MODULES.map((m) => (
            <Link key={m.to} to={m.to} className="about-module-card glass">
              <div className="about-module-top">
                <span className="about-module-tag">{m.tag}</span>
                <span className="about-module-arrow">{m.cta} →</span>
              </div>
              <h3>{m.title}</h3>
              <p>{m.desc}</p>
            </Link>
          ))}
        </section>

        <div className="about-grid">
          <section className="about-card glass">
            <h2>Data Pipeline &amp; Persistence</h2>
            <p className="about-copy">
              Static circuit geometry, 2023–2026 aligned telemetry laps, FIA PDF metadata, and news
              articles persist in PostgreSQL so repeat visits load immediately from the backend.
            </p>
            <ul className="about-pipeline-list">
              {DATA_PIPELINES.map((item) => (
                <li key={item.name}>
                  <strong>{item.name}</strong>
                  <span>{item.detail}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="about-card glass">
            <h2>Keyboard Navigation</h2>
            <p className="about-copy">
              Fast shortcuts supported across the 3D Globe Explorer, Telemetry Replay, and FIA
              Document modal viewer:
            </p>
            <ul className="shortcut-list">
              <li>
                <kbd>/</kbd>
                <span>Focus the circuit search input on the globe</span>
              </li>
              <li>
                <kbd>↑</kbd> <kbd>↓</kbd>
                <span>Step through matching circuits in the sidebar</span>
              </li>
              <li>
                <kbd>Enter</kbd>
                <span>Fly directly to the highlighted circuit</span>
              </li>
              <li>
                <kbd>←</kbd> <kbd>→</kbd>
                <span>Cycle to previous or next circuit in detail view</span>
              </li>
              <li>
                <kbd>Esc</kbd>
                <span>Close active PDF modals, clear search, or reset globe view</span>
              </li>
            </ul>
          </section>
        </div>

        <section className="about-disclaimer glass">
          <strong>Disclaimer:</strong> Apex is an unofficial Formula 1™ analytics and circuit
          visualization project and is not affiliated with, approved, or endorsed by Formula One
          Licensing B.V., the FIA, or any participating teams. F1, FORMULA ONE, FORMULA 1, FIA
          FORMULA ONE WORLD CHAMPIONSHIP, and GRAND PRIX are trademarks of Formula One Licensing
          B.V.
        </section>
      </main>
    </div>
  );
}
