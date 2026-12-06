// ==============================
//  ExplorePage — Interactive 3D Globe + Sidebar Panel
// ==============================
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import BrandHeader from '../components/BrandHeader.jsx';
import CircuitDetailView from '../components/CircuitDetailView.jsx';
import CircuitListView from '../components/CircuitListView.jsx';
import GlobeMap from '../components/GlobeMap.jsx';
import { SearchIcon } from '../components/Icons.jsx';
import LiveTelemetryDock from '../components/LiveTelemetryDock.jsx';
import MapControls from '../components/MapControls.jsx';
import TelemetryDock from '../components/TelemetryDock.jsx';
import { useCircuits } from '../context/CircuitsContext.jsx';
import { useSync } from '../context/SyncContext.jsx';
import { useLiveTiming } from '../hooks/useLiveTiming.js';
import {
  loadCircuitTrackProfile,
  loadTelemetryDrivers,
  loadTelemetryRace,
  loadTelemetrySessions,
  normalize,
} from '../utils/data.js';
import { isLiveRaceSession, isLiveSessionActive, matchLiveCircuit } from '../utils/live.js';
import { LS_HINT, lsGet, lsSet } from '../utils/storage.js';

export default function ExplorePage() {
  const { syncRevision } = useSync();
  const {
    circuits,
    outlines,
    seasons,
    seasonDetails,
    loadingSeasonYear,
    seasonErrorYear,
    byId,
    bySlug,
    sorted,
    sort,
    setSort,
    loadingLocations,
    locationsError,
    outlinesError,
    retryLocations,
    retryOutlines,
    ensureSeasonLoaded,
  } = useCircuits();

  const [searchParams, setSearchParams] = useSearchParams();
  const { slug: routeSlug } = useParams();
  const navigate = useNavigate();

  const [selectedId, setSelectedId] = useState(null);
  const [hoveredId, setHoveredId] = useState(null);
  const [selectedSeason, setSelectedSeason] = useState('all');
  const [seasonSortRound, setSeasonSortRound] = useState(true);
  const [view, setView] = useState('list'); // 'list' | 'detail'
  const [browsing, setBrowsing] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const [sheetMinimized, setSheetMinimized] = useState(false);
  const [hintState, setHintState] = useState(() => (lsGet(LS_HINT) ? 'hidden' : 'visible'));
  const [toast, setToast] = useState(null);
  const [srStatus, setSrStatus] = useState('');

  const mapRef = useRef(null);
  const panelRef = useRef(null);
  const searchInputRef = useRef(null);
  const toastTimerRef = useRef(0);
  const hintTimerRef = useRef(0);
  const processedDeepLinkRef = useRef(false);
  const autoLaunchTelemetryRef = useRef(false);
  const gridStreamRef = useRef(0);

  const [activeTelemetry, setActiveTelemetry] = useState(null);
  const [focusedDriverNumber, setFocusedDriverNumber] = useState(null);
  const { state: liveState, conn: liveConn, feedStatus: liveFeedStatus } = useLiveTiming();
  const [liveMapActive, setLiveMapActive] = useState(false);
  const [liveHudCollapsed, setLiveHudCollapsed] = useState(false);
  const [telemetryHudCollapsed, setTelemetryHudCollapsed] = useState(false);
  const [liveTrackProfile, setLiveTrackProfile] = useState(null);
  const [liveFocusedNum, setLiveFocusedNum] = useState(() => searchParams.get('focus') || null);
  const autoLiveRef = useRef(false);
  const [telemetryState, setTelemetryState] = useState({
    supported: false,
    sessionsLoading: false,
    sessions: [],
    sessionKey: null,
    driversLoading: false,
    drivers: [],
    loadingGrid: false,
    loadedCount: 0,
    error: null,
    compareError: null,
  });

  const selected = useMemo(
    () => (selectedId ? byId.get(selectedId) || null : null),
    [selectedId, byId]
  );

  const liveCircuit = useMemo(
    () => matchLiveCircuit(liveState?.SessionInfo, circuits),
    [liveState?.SessionInfo, circuits]
  );
  const liveDriversCount = liveState?.TimingData?.Lines
    ? Object.keys(liveState.TimingData.Lines).length
    : 0;
  const isLiveFeedActive = isLiveSessionActive(liveState);
  const isLiveRaceNow = isLiveFeedActive && isLiveRaceSession(liveState);
  const isSelectedCircuitLive = Boolean(
    selected && liveCircuit && selected.id === liveCircuit.id && isLiveRaceNow
  );

  /** Load all race laps (Lap 1 through Checkered Flag) aligned onto the 3D circuit. */
  const startGridStream = useCallback(async (sessionKey, circuitObj) => {
    const circuitId = circuitObj && circuitObj.id;
    if (!circuitId || !sessionKey) return;
    const token = ++gridStreamRef.current;
    setTelemetryHudCollapsed(false);

    setTelemetryState((prev) => ({
      ...prev,
      loadingGrid: true,
      loadedCount: 0,
      compareError: null,
    }));

    try {
      const res = await loadTelemetryRace(sessionKey, circuitId);
      if (gridStreamRef.current !== token) return;

      const count = res.drivers ? res.drivers.length : 0;
      if (count > 0) {
        setActiveTelemetry(res);
      }

      setTelemetryState((prev) => ({
        ...prev,
        loadedCount: count,
        loadingGrid: false,
        compareError: count === 0 ? 'No GPS race telemetry available for this session.' : null,
      }));
    } catch (err) {
      if (gridStreamRef.current === token) {
        setTelemetryState((prev) => ({
          ...prev,
          loadingGrid: false,
          compareError: err.message,
        }));
      }
    }
  }, []);

  // Load OpenF1 2023-2026 sessions & all-driver fastest laps whenever selected circuit changes
  useEffect(() => {
    gridStreamRef.current += 1;
    setActiveTelemetry(null);
    setFocusedDriverNumber(null);

    if (!selectedId || (searchParams.get('embed') === '1' && searchParams.get('live') === '1')) {
      setTelemetryState({
        supported: false,
        sessionsLoading: false,
        sessions: [],
        sessionKey: null,
        driversLoading: false,
        drivers: [],
        loadingGrid: false,
        loadedCount: 0,
        error: null,
        compareError: null,
      });
      return undefined;
    }

    let cancelled = false;
    setTelemetryState((prev) => ({
      ...prev,
      supported: false,
      sessionsLoading: true,
      sessions: [],
      sessionKey: null,
      driversLoading: false,
      drivers: [],
      loadingGrid: false,
      loadedCount: 0,
      error: null,
      compareError: null,
    }));

    const urlSession = Number(searchParams.get('telemetry'));
    const urlDriver = Number(searchParams.get('driver') || searchParams.get('a'));

    loadTelemetrySessions(selectedId)
      .then(async (res) => {
        if (cancelled) return;
        if (!res.supported || !res.sessions.length) {
          setTelemetryState((prev) => ({
            ...prev,
            supported: Boolean(res.supported),
            sessionsLoading: false,
            sessions: res.sessions || [],
            error: res.warning || null,
          }));
          return;
        }

        const requestedMatch =
          Number.isInteger(urlSession) && urlSession > 0
            ? res.sessions.find((s) => s.sessionKey === urlSession)
            : null;
        const orderedSessions = res.sessions;
        const candidates = requestedMatch
          ? [requestedMatch]
          : [
              ...orderedSessions.filter((s) => s.raceCached || s.cached),
              ...orderedSessions.filter((s) => !s.raceCached && !s.cached),
            ];

        setTelemetryState((prev) => ({
          ...prev,
          supported: true,
          sessionsLoading: false,
          sessions: res.sessions,
          driversLoading: true,
        }));

        let chosenSk = candidates[0].sessionKey;
        let drivers = [];
        let lastWarning = res.warning || null;
        for (const cand of candidates.slice(0, 4)) {
          try {
            const dRes = await loadTelemetryDrivers(cand.sessionKey);
            if (cancelled) return;
            if (dRes.warning) lastWarning = dRes.warning;
            if (dRes.drivers && dRes.drivers.length >= 2) {
              chosenSk = cand.sessionKey;
              drivers = dRes.drivers;
              break;
            }
            if (dRes.warning) break;
          } catch (err) {
            lastWarning = err.message;
          }
        }

        const defaultFocus =
          (Number.isInteger(urlDriver) &&
            drivers.find((d) => d.driverNumber === urlDriver)?.driverNumber) ||
          drivers[1]?.driverNumber ||
          drivers[0]?.driverNumber ||
          null;
        setFocusedDriverNumber(defaultFocus);

        setTelemetryState((prev) => ({
          ...prev,
          sessionKey: chosenSk,
          driversLoading: false,
          drivers,
          loadedCount: 0,
          error: drivers.length ? null : lastWarning || 'No timed laps recorded yet.',
        }));

        if (requestedMatch && drivers.length > 0 && !autoLaunchTelemetryRef.current) {
          autoLaunchTelemetryRef.current = true;
          const circuitObj = byId.get(selectedId);
          if (circuitObj) startGridStream(chosenSk, circuitObj);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTelemetryState((prev) => ({ ...prev, sessionsLoading: false }));
        }
      });

    return () => {
      cancelled = true;
      gridStreamRef.current += 1;
    };
  }, [selectedId, syncRevision]);

  const handleSelectTelemetrySession = useCallback(async (sessionKey) => {
    gridStreamRef.current += 1;
    setActiveTelemetry(null);
    setFocusedDriverNumber(null);
    setTelemetryState((prev) => ({
      ...prev,
      sessionKey,
      driversLoading: true,
      drivers: [],
      loadingGrid: false,
      loadedCount: 0,
      error: null,
      compareError: null,
    }));
    try {
      const dRes = await loadTelemetryDrivers(sessionKey);
      const drivers = dRes.drivers || [];
      setFocusedDriverNumber(drivers[1]?.driverNumber || drivers[0]?.driverNumber || null);
      setTelemetryState((prev) => ({
        ...prev,
        driversLoading: false,
        drivers,
        error: drivers.length ? null : dRes.warning || 'No timed laps recorded for this session.',
      }));
    } catch (err) {
      setTelemetryState((prev) => ({
        ...prev,
        driversLoading: false,
        error: err.message,
      }));
    }
  }, []);

  const handleFocusDriver = useCallback(
    (driverNumber) => {
      setFocusedDriverNumber(driverNumber);
      if (
        !activeTelemetry &&
        selected &&
        telemetryState.sessionKey &&
        !telemetryState.loadingGrid
      ) {
        startGridStream(telemetryState.sessionKey, selected);
      }
    },
    [
      activeTelemetry,
      selected,
      telemetryState.sessionKey,
      telemetryState.loadingGrid,
      startGridStream,
    ]
  );

  const handleLaunchTelemetry = useCallback(() => {
    if (!selected || !telemetryState.sessionKey) return;
    setLiveMapActive(false);
    startGridStream(telemetryState.sessionKey, selected);
  }, [selected, telemetryState.sessionKey, startGridStream]);

  const handleLaunchLive = useCallback(() => {
    if (!selected) return;
    gridStreamRef.current += 1;
    setActiveTelemetry(null);
    setTelemetryState((prev) => ({ ...prev, loadingGrid: false }));
    setLiveHudCollapsed(false);
    setLiveMapActive(true);
  }, [selected]);

  const handleStopLive = useCallback(() => {
    setLiveMapActive(false);
    setLiveHudCollapsed(false);
    if (mapRef.current && mapRef.current.updateTelemetryCars) {
      mapRef.current.updateTelemetryCars([], null);
    }
    if (mapRef.current && mapRef.current.setFollowCam) {
      mapRef.current.setFollowCam(false, null);
    }
  }, []);

  useEffect(() => {
    if (!liveMapActive || !selected) {
      setLiveTrackProfile(null);
      return undefined;
    }
    let cancelled = false;
    loadCircuitTrackProfile(selected.id)
      .then((res) => {
        if (!cancelled) setLiveTrackProfile(res);
      })
      .catch(() => {
        if (!cancelled) setLiveTrackProfile(null);
      });
    return () => {
      cancelled = true;
    };
  }, [liveMapActive, selected]);

  const handleCloseTelemetry = useCallback(() => {
    gridStreamRef.current += 1;
    setActiveTelemetry(null);
    setTelemetryHudCollapsed(false);
    setTelemetryState((prev) => ({ ...prev, loadingGrid: false }));
    if (mapRef.current && mapRef.current.setFollowCam) {
      mapRef.current.setFollowCam(false, null);
    }
  }, []);

  const seasonDetail = selectedSeason !== 'all' ? seasonDetails[selectedSeason] || null : null;
  const roundById = seasonDetail ? seasonDetail.roundById : null;
  const seasonIdSet = useMemo(
    () => (seasonDetail ? new Set(seasonDetail.circuitIds) : null),
    [seasonDetail]
  );

  const activeCircuits = useMemo(
    () => (seasonIdSet ? circuits.filter((c) => seasonIdSet.has(c.id)) : circuits),
    [circuits, seasonIdSet]
  );

  const activeOutlines = useMemo(() => {
    if (!outlines || !seasonIdSet) return outlines;
    return {
      ...outlines,
      features: (outlines.features || []).filter(
        (f) => f.properties && seasonIdSet.has(f.properties.id)
      ),
    };
  }, [outlines, seasonIdSet]);

  const effectiveSort = selectedSeason !== 'all' && seasonSortRound ? 'round' : sort;

  const activeSorted = useMemo(() => {
    if (selectedSeason === 'all') return sorted;
    if (!seasonIdSet) return [];
    if (seasonSortRound && roundById) {
      return activeCircuits
        .slice()
        .sort((a, b) => (roundById.get(a.id) ?? 999) - (roundById.get(b.id) ?? 999));
    }
    return sorted.filter((c) => seasonIdSet.has(c.id));
  }, [selectedSeason, seasonIdSet, seasonSortRound, roundById, sorted, activeCircuits]);

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    return q ? activeSorted.filter((c) => c.search.includes(q)) : activeSorted;
  }, [activeSorted, query]);

  // Clamp activeIndex if filtered shrinks
  useEffect(() => {
    if (activeIndex >= filtered.length) {
      setActiveIndex(filtered.length - 1);
    }
  }, [filtered.length, activeIndex]);

  const announce = useCallback((text) => {
    setSrStatus('');
    requestAnimationFrame(() => setSrStatus(text));
  }, []);

  const hideToast = useCallback(() => {
    clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);

  const showToast = useCallback((text, actionLabel, onAction) => {
    setToast({ text, actionLabel, onAction });
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 10000);
  }, []);

  const dismissHint = useCallback(() => {
    setHintState((prev) => {
      if (prev !== 'visible') return prev;
      lsSet(LS_HINT, '1');
      clearTimeout(hintTimerRef.current);
      hintTimerRef.current = setTimeout(() => setHintState('hidden'), 400);
      return 'hiding';
    });
  }, []);

  // Show outline error toast if outlines fail
  useEffect(() => {
    if (outlinesError) {
      showToast('Track outlines didn’t load.', 'Try again', retryOutlines);
    }
  }, [outlinesError, showToast, retryOutlines]);

  // Sync URL query param
  const syncUrlSlug = useCallback(
    (slug) => {
      if (routeSlug) {
        if (routeSlug === slug) return;
        navigate(slug ? `/?circuit=${encodeURIComponent(slug)}` : '/', {
          replace: true,
        });
        return;
      }
      const next = new URLSearchParams(searchParams);
      if (slug) {
        next.set('circuit', slug);
      } else {
        next.delete('circuit');
      }
      setSearchParams(next, { replace: true });
    },
    [routeSlug, navigate, searchParams, setSearchParams]
  );

  // Select a circuit and optionally fly to it
  const selectCircuit = useCallback(
    (circuit, { fly = true } = {}) => {
      if (!circuit) return;
      setSelectedId(circuit.id);
      setBrowsing(false);
      setQuery('');
      setActiveIndex(-1);
      setView('detail');
      setSheetExpanded(false);
      setSheetMinimized(false);
      dismissHint();

      document.title = `${circuit.location} · Apex`;
      announce(`${circuit.location}, ${circuit.name}`);
      syncUrlSlug(circuit.slug);

      if (window.matchMedia('(max-width: 640px)').matches && searchInputRef.current) {
        searchInputRef.current.blur();
      }
      if (fly && mapRef.current) {
        mapRef.current.flyToCircuit(circuit);
      }
    },
    [announce, dismissHint, syncUrlSlug]
  );

  // Return to world view
  const deselectCircuit = useCallback(() => {
    const lng = mapRef.current ? mapRef.current.getCenterLng() : 14;
    setLiveMapActive(false);
    setTelemetryHudCollapsed(false);
    setSelectedId(null);
    setBrowsing(false);
    setView('list');
    setSheetExpanded(false);
    setSheetMinimized(false);
    document.title = 'Apex';
    announce('World view');
    syncUrlSlug(null);
    if (mapRef.current) {
      mapRef.current.flyHome(lng, true);
    }
  }, [announce, syncUrlSlug]);

  const handleSelectSeason = useCallback(
    (yr) => {
      setSelectedSeason(yr);
      setActiveIndex(-1);
      if (yr === 'all') return;
      setSeasonSortRound(true);
      ensureSeasonLoaded(yr);
    },
    [ensureSeasonLoaded]
  );

  const handleSortChange = useCallback(
    (nextSort) => {
      if (nextSort === 'round') {
        setSeasonSortRound(true);
      } else {
        setSeasonSortRound(false);
        setSort(nextSort);
      }
    },
    [setSort]
  );

  // Clear selection/hover if user switches to a year that omits that circuit
  useEffect(() => {
    if (selectedSeason === 'all' || !seasonIdSet) return;
    if (hoveredId && !seasonIdSet.has(hoveredId)) {
      setHoveredId(null);
    }
    if (selectedId && !seasonIdSet.has(selectedId)) {
      setSelectedId(null);
      setBrowsing(false);
      setView('list');
      document.title = 'Apex';
      syncUrlSlug(null);
    }
  }, [selectedSeason, seasonIdSet, selectedId, hoveredId, syncUrlSlug]);

  const stepCircuit = useCallback(
    (dir) => {
      if (!selected || !activeSorted.length) return;
      const idx = activeSorted.findIndex((c) => c.id === selected.id);
      const base = idx >= 0 ? idx : 0;
      const next = activeSorted[(base + dir + activeSorted.length) % activeSorted.length];
      selectCircuit(next);
    },
    [selected, activeSorted, selectCircuit]
  );

  // Process deep-link slug once circuits finish loading
  useEffect(() => {
    if (loadingLocations || !circuits.length || processedDeepLinkRef.current) return;
    const requestedSlug = (routeSlug || searchParams.get('circuit') || '').trim().toLowerCase();
    processedDeepLinkRef.current = true;
    if (!requestedSlug) return;

    const match = bySlug.get(requestedSlug);
    if (match) {
      selectCircuit(match, { fly: true });
    } else {
      syncUrlSlug(null);
      showToast('That circuit link didn’t match any circuit.');
    }
  }, [
    loadingLocations,
    circuits.length,
    routeSlug,
    searchParams,
    bySlug,
    selectCircuit,
    syncUrlSlug,
    showToast,
  ]);

  // Auto-open live race on 3D map when ?live=1 is present (skip Practice, Qualifying, and ended sessions)
  useEffect(() => {
    if (searchParams.get('live') !== '1' || autoLiveRef.current) return;
    if (!circuits.length || !isLiveRaceNow) return;

    const targetCircuit = selected || liveCircuit;
    if (!targetCircuit) return;
    autoLiveRef.current = true;

    if (!selectedId || selectedId !== targetCircuit.id) {
      selectCircuit(targetCircuit, { fly: true });
    }
    setLiveMapActive(true);
  }, [
    searchParams,
    circuits.length,
    isLiveRaceNow,
    selected,
    selectedId,
    liveCircuit,
    selectCircuit,
  ]);

  // Body classes + mobile --sheet-h CSS var
  useEffect(() => {
    document.body.classList.add('is-explore');
    return () => {
      document.body.classList.remove('is-explore');
    };
  }, []);

  useEffect(() => {
    const isDetail = view === 'detail';
    document.body.classList.toggle('is-detail', isDetail);
    document.body.classList.toggle('sheet-expanded', !isDetail && sheetExpanded);
    return () => {
      document.body.classList.remove('is-detail', 'sheet-expanded');
    };
  }, [view, sheetExpanded]);

  useEffect(() => {
    const panelEl = panelRef.current;
    const mq = window.matchMedia('(max-width: 640px)');
    const updateSheetHeight = () => {
      const h = mq.matches && panelEl ? panelEl.offsetHeight : 0;
      document.documentElement.style.setProperty('--sheet-h', `${h}px`);
    };

    let ro = null;
    if ('ResizeObserver' in window && panelEl) {
      ro = new ResizeObserver(updateSheetHeight);
      ro.observe(panelEl);
    }
    mq.addEventListener('change', updateSheetHeight);
    updateSheetHeight();

    return () => {
      if (ro) ro.disconnect();
      mq.removeEventListener('change', updateSheetHeight);
      document.documentElement.style.removeProperty('--sheet-h');
    };
  }, []);

  useEffect(() => {
    return () => {
      clearTimeout(toastTimerRef.current);
      clearTimeout(hintTimerRef.current);
    };
  }, []);

  const focusSearch = useCallback(() => {
    const isMobile = window.matchMedia('(max-width: 640px)').matches;
    if (isMobile && view === 'detail') {
      setBrowsing(true);
      setView('list');
      setSheetExpanded(true);
    } else if (isMobile) {
      setSheetExpanded(true);
    }
    requestAnimationFrame(() => {
      if (searchInputRef.current) searchInputRef.current.focus();
    });
  }, [view]);

  // Global keyboard shortcuts ('/', 'Escape', 'ArrowLeft', 'ArrowRight')
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      const inInput =
        target &&
        target.closest &&
        target.closest('input, textarea, select, [contenteditable="true"]');

      if (e.key === '/' && !inInput) {
        e.preventDefault();
        focusSearch();
        return;
      }

      if (inInput || (target && target.closest && target.closest('#map'))) return;

      if (e.key === 'Escape') {
        if (selected && view === 'list') {
          setBrowsing(false);
          setView('detail');
        } else if (selected) {
          deselectCircuit();
        }
      } else if (selected && view === 'detail') {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          stepCircuit(-1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          stepCircuit(1);
        }
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [focusSearch, selected, view, deselectCircuit, stepCircuit]);

  // Search field keyboard navigation & input
  const handleSearchChange = (e) => {
    const val = e.target.value;
    setQuery(val);
    setActiveIndex(val.trim() ? 0 : -1);
    if (val.trim()) {
      setView('list');
    } else if (selected && !browsing) {
      setView('detail');
    }
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (view === 'detail') {
        setBrowsing(true);
        setView('list');
      }
      const len = filtered.length;
      if (!len) return;
      const dir = e.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((prev) => (prev < 0 ? (dir > 0 ? 0 : len - 1) : (prev + dir + len) % len));
    } else if (e.key === 'Enter') {
      const target = filtered[activeIndex] || (query.trim() && filtered[0]);
      if (target) {
        e.preventDefault();
        selectCircuit(target);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (query) {
        setQuery('');
        setActiveIndex(-1);
        if (selected && !browsing) setView('detail');
      } else {
        searchInputRef.current && searchInputRef.current.blur();
        if (selected && view === 'list') {
          setBrowsing(false);
          setView('detail');
        }
      }
    }
  };

  const handleSheetHandleClick = () => {
    if (view === 'list') {
      setSheetExpanded((prev) => !prev);
    } else {
      setSheetMinimized((prev) => !prev);
      requestAnimationFrame(() => {
        if (mapRef.current) mapRef.current.easeToDetailPadding(selected);
      });
    }
  };

  const isDetail = view === 'detail';
  const isEmbed = searchParams.get('embed') === '1';
  const isLiveView = Boolean(liveMapActive && isDetail);
  const activeOption =
    activeIndex >= 0 && filtered[activeIndex] ? `opt-${filtered[activeIndex].id}` : undefined;

  return (
    <>
      <GlobeMap
        ref={mapRef}
        circuits={activeCircuits}
        byId={byId}
        outlines={activeOutlines}
        speedTrack={activeTelemetry ? activeTelemetry.speedTrack : null}
        circuit3dActive={Boolean(selected || activeTelemetry || isLiveView)}
        autoPitch3d={Boolean(activeTelemetry || isLiveView || isEmbed)}
        telemetryActive={
          !isEmbed &&
          Boolean(
            (activeTelemetry && !telemetryHudCollapsed) || (isLiveView && !liveHudCollapsed)
          )
        }
        embedMode={isEmbed}
        selected={selected}
        hoveredId={hoveredId}
        view={view}
        panelRef={isEmbed ? undefined : panelRef}
        onSelectCircuit={(c) => selectCircuit(c)}
        onHoverCircuit={setHoveredId}
        onInteract={dismissHint}
      />

      {!isEmbed && (
        <BrandHeader
          count={
            selectedSeason !== 'all'
              ? seasonDetail
                ? seasonDetail.circuitCount
                : activeCircuits.length
              : circuits.length
          }
          season={selectedSeason !== 'all' ? selectedSeason : null}
          hidden={isLiveView}
        />
      )}

      <aside
        ref={panelRef}
        id="panel"
        hidden={isLiveView || isEmbed}
        className={`panel glass${sheetExpanded && !isDetail ? ' is-expanded' : ''}${
          sheetMinimized && isDetail ? ' is-minimized' : ''
        }`}
        aria-label="Circuits"
      >
        <button
          id="sheet-handle"
          className="sheet-handle"
          type="button"
          aria-label={
            isDetail
              ? sheetMinimized
                ? 'Show circuit details'
                : 'Minimize circuit details'
              : sheetExpanded
                ? 'Collapse circuit list'
                : 'Expand circuit list'
          }
          aria-expanded={isDetail ? !sheetMinimized : sheetExpanded}
          onClick={handleSheetHandleClick}
        >
          <span />
        </button>

        <div className="search">
          <label htmlFor="search" className="sr-only">
            Search circuits
          </label>
          <div className="search-field">
            <SearchIcon />
            <input
              ref={searchInputRef}
              id="search"
              type="search"
              placeholder="Circuit, city or country"
              autoComplete="off"
              spellCheck={false}
              role="combobox"
              aria-autocomplete="list"
              aria-controls="list"
              aria-expanded={!isDetail}
              aria-activedescendant={activeOption}
              value={query}
              onChange={handleSearchChange}
              onKeyDown={handleSearchKeyDown}
              onFocus={() => {
                if (window.matchMedia('(max-width: 640px)').matches && view === 'list') {
                  setSheetExpanded(true);
                }
                if (query && searchInputRef.current) {
                  requestAnimationFrame(
                    () => searchInputRef.current && searchInputRef.current.select()
                  );
                }
              }}
            />
            <kbd className="search-kbd" aria-hidden="true">
              /
            </kbd>
          </div>
        </div>

        <CircuitListView
          circuits={activeCircuits}
          allCount={circuits.length}
          filtered={filtered}
          totalCount={activeSorted.length}
          seasons={seasons}
          selectedSeason={selectedSeason}
          roundById={roundById}
          sort={effectiveSort}
          query={query}
          activeIndex={activeIndex}
          selectedId={selectedId}
          hoveredId={hoveredId}
          loading={loadingLocations}
          seasonLoading={
            selectedSeason !== 'all' && loadingSeasonYear === selectedSeason && !seasonDetail
          }
          error={locationsError}
          seasonError={
            selectedSeason !== 'all' && seasonErrorYear === selectedSeason && !seasonDetail
          }
          hidden={isDetail}
          onSelectSeason={handleSelectSeason}
          onSortChange={handleSortChange}
          onSelectCircuit={(c) => selectCircuit(c)}
          onHoverCircuit={setHoveredId}
          onClearSearch={() => {
            setQuery('');
            setActiveIndex(-1);
            searchInputRef.current && searchInputRef.current.focus();
          }}
          onRetry={retryLocations}
          onRetrySeason={() => ensureSeasonLoaded(selectedSeason, { force: true })}
        />

        <CircuitDetailView
          circuit={selected}
          sorted={activeSorted}
          hidden={!isDetail}
          telemetryState={{
            ...telemetryState,
            active: Boolean(activeTelemetry),
          }}
          liveInfo={{
            available: isSelectedCircuitLive,
            active: liveMapActive && isSelectedCircuitLive,
            driversCount: liveDriversCount,
            sessionLabel: `${liveState?.SessionInfo?.Meeting?.Name || selected?.location || ''} · ${liveState?.SessionInfo?.Name || 'Live'}`,
            onLaunchLive: handleLaunchLive,
            onStopLive: handleStopLive,
          }}
          focusedDriverNumber={focusedDriverNumber}
          onSelectTelemetrySession={handleSelectTelemetrySession}
          onFocusDriver={handleFocusDriver}
          onLaunchTelemetry={handleLaunchTelemetry}
          onCloseTelemetry={handleCloseTelemetry}
          onBack={() => {
            setBrowsing(true);
            setView('list');
            if (selected) {
              requestAnimationFrame(() => {
                const el = document.getElementById(`opt-${selected.id}`);
                el && el.scrollIntoView({ block: 'nearest' });
              });
            }
          }}
          onStep={stepCircuit}
        />
      </aside>

      {isLiveView && liveTrackProfile?.samples?.length > 0 ? (
        <LiveTelemetryDock
          liveState={liveState}
          conn={liveConn}
          feedStatus={liveFeedStatus}
          trackProfile={liveTrackProfile}
          circuit={selected}
          focusedNum={liveFocusedNum}
          onFocusDriver={setLiveFocusedNum}
          mapRef={mapRef}
          fullscreen
          embed={isEmbed}
          initialFollow={isEmbed ? searchParams.get('follow') === '1' : undefined}
          collapsed={liveHudCollapsed}
          onToggleCollapsed={() => setLiveHudCollapsed((v) => !v)}
          onClose={handleStopLive}
        />
      ) : (
        !isEmbed &&
        activeTelemetry &&
        isDetail && (
          <TelemetryDock
            telemetry={activeTelemetry}
            sessionMeta={telemetryState.sessions.find(
              (s) => s.sessionKey === activeTelemetry.sessionKey
            )}
            circuitSlug={selected && selected.slug}
            focusedDriverNumber={focusedDriverNumber}
            onFocusDriver={setFocusedDriverNumber}
            mapRef={mapRef}
            collapsed={telemetryHudCollapsed}
            onToggleCollapsed={() => setTelemetryHudCollapsed((v) => !v)}
            onClose={handleCloseTelemetry}
          />
        )
      )}

      {!isLiveView && (
        <MapControls
          onZoomIn={() => mapRef.current && mapRef.current.zoomIn()}
          onZoomOut={() => mapRef.current && mapRef.current.zoomOut()}
          onResetGlobe={deselectCircuit}
        />
      )}

      {!isLiveView && !isEmbed && (
        <button
          id="search-btn"
          className="search-btn glass"
          type="button"
          aria-label="Search circuits"
          onClick={focusSearch}
        >
          <SearchIcon size={20} />
        </button>
      )}

      <div
        id="hint"
        className={`hint${hintState === 'hiding' ? ' is-hiding' : ''}`}
        hidden={hintState === 'hidden' || isLiveView || isEmbed}
      >
        <span className="long">
          Drag to spin <span aria-hidden="true">·</span> Scroll to zoom{' '}
          <span aria-hidden="true">·</span> Click a marker to fly in
        </span>
        <span className="short">Tap a crowded area to zoom in</span>
      </div>

      <div id="toast" className="toast glass" role="status" hidden={!toast}>
        <span id="toast-text">{toast ? toast.text : ''}</span>
        <button
          id="toast-action"
          className="btn-text"
          type="button"
          hidden={!toast || !toast.actionLabel}
          onClick={() => {
            const fn = toast && toast.onAction;
            hideToast();
            fn && fn();
          }}
        >
          {toast && toast.actionLabel}
        </button>
      </div>

      <div id="sr-status" className="sr-only" aria-live="polite">
        {srStatus}
      </div>
    </>
  );
}
