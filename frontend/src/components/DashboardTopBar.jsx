// ==============================
//  DashboardTopBar — Categorized Pitwall Navbar with Interactive Category Dropdowns
// ==============================
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { formatSyncSummary, useSync } from '../context/SyncContext.jsx';
import { BrandMarkIcon, GlobeIcon, RetryIcon } from './Icons.jsx';

const TOP_LINKS = [
  { to: '/dashboard', label: 'Overview', match: (p) => p === '/dashboard' },
  {
    to: '/dashboard/live',
    label: 'Live',
    live: true,
    match: (p) => p.startsWith('/dashboard/live') || p === '/live',
  },
];

const NAV_GROUPS = [
  {
    id: 'season',
    label: 'Season',
    items: [
      {
        to: '/dashboard/schedules',
        label: 'Race Schedules',
        desc: 'Weekend calendar & local session times',
        match: (p) => p.startsWith('/dashboard/schedules') || p === '/calendar',
      },
      {
        to: '/dashboard/standings/drivers',
        label: "Drivers' Standings",
        desc: 'WDC championship points & race wins',
        match: (p) =>
          p === '/dashboard/standings' ||
          p.startsWith('/dashboard/standings/drivers') ||
          p.startsWith('/standings/drivers'),
      },
      {
        to: '/dashboard/standings/constructors',
        label: "Constructors' Standings",
        desc: 'WCC team championship table & gaps',
        match: (p) =>
          p.startsWith('/dashboard/standings/constructors') ||
          p.startsWith('/standings/constructors'),
      },
      {
        to: '/dashboard/races',
        label: 'Race Results',
        desc: 'Grand Prix & Qualifying classifications',
        match: (p) => p.startsWith('/dashboard/races') || p.startsWith('/races'),
      },
      {
        to: '/dashboard/gp-results',
        label: 'GP Results Matrix',
        desc: 'Season overview · Poles, Sprints & Podiums',
        match: (p) => p.startsWith('/dashboard/gp-results') || p === '/gp-results',
      },
    ],
  },
  {
    id: 'technical',
    label: 'Technical',
    items: [
      {
        to: '/dashboard/upgrades',
        label: 'Car Upgrades',
        desc: 'Teams × Rounds FIA technical updates heatmap',
        match: (p) => p.startsWith('/dashboard/upgrades') || p === '/upgrades',
      },
      {
        to: '/dashboard/telemetry',
        label: 'Telemetry Lab',
        desc: 'OpenF1 2023–2026 lap & speed telemetry',
        match: (p) => p.startsWith('/dashboard/telemetry'),
      },
      {
        to: '/circuits',
        label: 'Circuits Directory',
        desc: '78 F1 tracks · length, altitude & history',
        match: (p) => p === '/circuits',
      },
    ],
  },
  {
    id: 'paddock',
    label: 'Paddock',
    items: [
      {
        to: '/dashboard/news',
        label: 'F1 News Hub',
        desc: 'Latest race reports, analysis & article reader',
        match: (p) => p.startsWith('/dashboard/news') || p === '/news',
      },
      {
        to: '/dashboard/fia-docs',
        label: 'FIA Documents',
        desc: 'Stewards verdicts, classifications & PDFs',
        match: (p) => p.startsWith('/dashboard/fia-docs') || p === '/fia-docs',
      },
      {
        to: '/about',
        label: 'About Apex',
        desc: 'Platform capabilities & real-time data feeds',
        match: (p) => p === '/about',
      },
    ],
  },
];

function ChevronDownIcon({ rotated = false }) {
  return (
    <svg
      className={`nav-dd-chevron${rotated ? ' is-open' : ''}`}
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M2.5 4.5 6 8l3.5-3.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function DashboardTopBar({ subtitle = 'Pitwall Command' }) {
  const { pathname } = useLocation();
  const { syncing, syncResult, syncError, runFullSync, clearSyncStatus } = useSync();
  const [openGroup, setOpenGroup] = useState(null);
  const railRef = useRef(null);

  // Close open category dropdown on route change
  useEffect(() => {
    setOpenGroup(null);
  }, [pathname]);

  // Close dropdown on outside click or Escape key
  useEffect(() => {
    if (!openGroup) return undefined;
    const onPointerDown = (e) => {
      if (railRef.current && !railRef.current.contains(e.target)) {
        setOpenGroup(null);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpenGroup(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openGroup]);

  return (
    <>
      <header className="page-topbar glass">
        <div className="page-topbar-inner">
          <Link to="/dashboard" className="page-brand">
            <BrandMarkIcon size={26} />
            <div>
              <span className="page-brand-title">Apex</span>
              <span className="page-brand-sub">{subtitle}</span>
            </div>
          </Link>

          <nav className="page-nav" aria-label="Dashboard navigation">
            <div className="page-nav-rail" ref={railRef}>
              {TOP_LINKS.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`page-nav-link${item.match(pathname) ? ' is-active' : ''}`}
                >
                  {item.live && <i className="nav-live-dot" aria-hidden="true" />}
                  <span>{item.label}</span>
                </Link>
              ))}

              <span className="page-nav-sep" aria-hidden="true" />

              {NAV_GROUPS.map((grp) => {
                const isOpen = openGroup === grp.id;
                const hasActive = grp.items.some((item) => item.match(pathname));
                return (
                  <div key={grp.id} className="nav-dd">
                    <button
                      type="button"
                      className={`page-nav-link nav-dd-trigger${hasActive ? ' is-active' : ''}${isOpen ? ' is-open' : ''}`}
                      aria-expanded={isOpen}
                      aria-haspopup="menu"
                      onClick={() => setOpenGroup((prev) => (prev === grp.id ? null : grp.id))}
                    >
                      <span>{grp.label}</span>
                      <ChevronDownIcon rotated={isOpen} />
                    </button>

                    {isOpen && (
                      <div className="nav-dd-menu" role="menu" aria-label={`${grp.label} pages`}>
                        {grp.items.map((item) => {
                          const active = item.match(pathname);
                          return (
                            <Link
                              key={item.to}
                              to={item.to}
                              role="menuitem"
                              className={`nav-dd-item${active ? ' is-active' : ''}`}
                              onClick={() => setOpenGroup(null)}
                            >
                              <i className="nav-dd-dot" aria-hidden="true" />
                              <div className="nav-dd-copy">
                                <strong>{item.label}</strong>
                                <span>{item.desc}</span>
                              </div>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="page-nav-actions">
              <button
                type="button"
                className={`page-nav-sync${syncing ? ' is-syncing' : syncResult?.ok ? ' is-done' : ''}`}
                disabled={syncing}
                onClick={() => {
                  setOpenGroup(null);
                  runFullSync();
                }}
                title="Sync race results, standings, GP matrix, FIA docs, news & telemetry into PostgreSQL and refresh all pages"
              >
                <RetryIcon size={14} />
                <span>{syncing ? 'Syncing…' : 'Sync'}</span>
              </button>
              <Link to="/" className="page-nav-btn">
                <GlobeIcon size={15} />
                <span>3D Globe</span>
              </Link>
            </div>
          </nav>
        </div>
      </header>

      {(syncError || syncResult) && (
        <div
          className={`page-sync-bar glass${syncError ? ' is-err' : ''}`}
          role="status"
          aria-live="polite"
        >
          <span>{syncError ? `Sync failed: ${syncError}` : formatSyncSummary(syncResult)}</span>
          <button
            type="button"
            className="page-sync-dismiss"
            onClick={clearSyncStatus}
            aria-label="Dismiss sync status"
          >
            ×
          </button>
        </div>
      )}
    </>
  );
}
