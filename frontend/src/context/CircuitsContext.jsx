// ==============================
//  CircuitsContext — shared data, seasons & sorting state across pages
// ==============================
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  loadLocations,
  loadOutlines,
  loadSeason,
  loadSeasons,
  mergeOutlines,
} from '../utils/data.js';
import { LS_SORT, lsGet, lsSet } from '../utils/storage.js';
import { useSync } from './SyncContext.jsx';

const CircuitsContext = createContext(null);

export function CircuitsProvider({ children }) {
  const { syncRevision } = useSync();
  const [circuits, setCircuits] = useState([]);
  const [outlines, setOutlines] = useState(null);
  const [seasons, setSeasons] = useState([]);
  const [seasonDetails, setSeasonDetails] = useState({});
  const [loadingSeasonYear, setLoadingSeasonYear] = useState(null);
  const [seasonErrorYear, setSeasonErrorYear] = useState(null);
  const [sort, setSortState] = useState(() => (lsGet(LS_SORT) === 'circuit' ? 'circuit' : 'city'));
  const [loadingLocations, setLoadingLocations] = useState(true);
  const [locationsError, setLocationsError] = useState(false);
  const [outlinesError, setOutlinesError] = useState(false);

  const outlinesRef = useRef(null);
  outlinesRef.current = outlines;
  const seasonDetailsRef = useRef(seasonDetails);
  seasonDetailsRef.current = seasonDetails;
  const seasonsRetryRef = useRef(0);

  const setSort = useCallback((nextSort) => {
    const valid = nextSort === 'circuit' ? 'circuit' : 'city';
    setSortState(valid);
    lsSet(LS_SORT, valid);
  }, []);

  const fetchLocations = useCallback(async () => {
    setLoadingLocations(true);
    setLocationsError(false);
    try {
      const parsed = await loadLocations();
      if (!parsed.length) throw new Error('Circuit list is empty');
      const merged = outlinesRef.current ? mergeOutlines(parsed, outlinesRef.current) : parsed;
      setCircuits(merged);
    } catch (err) {
      console.error('Failed to load circuit list:', err);
      setLocationsError(true);
    } finally {
      setLoadingLocations(false);
    }
  }, []);

  const fetchOutlines = useCallback(async () => {
    setOutlinesError(false);
    try {
      const geojson = await loadOutlines();
      setOutlines(geojson);
      setCircuits((prev) => (prev.length ? mergeOutlines(prev, geojson) : prev));
    } catch (err) {
      console.error('Failed to load track outlines:', err);
      setOutlinesError(true);
    }
  }, []);

  const fetchSeasons = useCallback(async (attempt = 0) => {
    clearTimeout(seasonsRetryRef.current);
    try {
      const rows = await loadSeasons();
      if (Array.isArray(rows) && rows.length > 0) {
        setSeasons(rows);
        return;
      }
      throw new Error('Empty seasons list');
    } catch (err) {
      console.warn('Failed to load championship seasons:', err);
      if (attempt < 4) {
        const delayMs = [1500, 3000, 5000, 8000][attempt] || 8000;
        seasonsRetryRef.current = setTimeout(() => fetchSeasons(attempt + 1), delayMs);
      }
    }
  }, []);

  const ensureSeasonLoaded = useCallback(async (year, { force = false } = {}) => {
    if (!year || year === 'all') return null;
    const key = String(year);
    if (!force && seasonDetailsRef.current[key]) {
      setSeasonErrorYear((prev) => (prev === key ? null : prev));
      return seasonDetailsRef.current[key];
    }

    setLoadingSeasonYear(key);
    setSeasonErrorYear(null);
    try {
      const detail = await loadSeason(key);
      setSeasonDetails((prev) => ({ ...prev, [key]: detail }));
      return detail;
    } catch (err) {
      console.warn(`Season ${key} unavailable:`, err);
      setSeasonErrorYear(key);
      return null;
    } finally {
      setLoadingSeasonYear((prev) => (prev === key ? null : prev));
    }
  }, []);

  useEffect(() => {
    fetchLocations();
    fetchOutlines();
    fetchSeasons();
    return () => clearTimeout(seasonsRetryRef.current);
  }, [fetchLocations, fetchOutlines, fetchSeasons]);

  // Clear cached season rosters & reload seasons when a full post-race DB sync completes
  useEffect(() => {
    if (!syncRevision) return;
    setSeasonDetails({});
    fetchSeasons();
  }, [syncRevision, fetchSeasons]);

  const byId = useMemo(() => new Map(circuits.map((c) => [c.id, c])), [circuits]);

  const bySlug = useMemo(() => new Map(circuits.map((c) => [c.slug.toLowerCase(), c])), [circuits]);

  const sorted = useMemo(() => {
    const key = sort === 'circuit' ? 'name' : 'location';
    return circuits
      .slice()
      .sort((a, b) => a[key].localeCompare(b[key], 'en', { sensitivity: 'base' }));
  }, [circuits, sort]);

  const value = useMemo(
    () => ({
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
      retryLocations: fetchLocations,
      retryOutlines: fetchOutlines,
      retrySeasons: () => fetchSeasons(0),
      ensureSeasonLoaded,
    }),
    [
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
      fetchLocations,
      fetchOutlines,
      fetchSeasons,
      ensureSeasonLoaded,
    ]
  );

  return <CircuitsContext.Provider value={value}>{children}</CircuitsContext.Provider>;
}

export function useCircuits() {
  const ctx = useContext(CircuitsContext);
  if (!ctx) throw new Error('useCircuits must be used inside CircuitsProvider');
  return ctx;
}
