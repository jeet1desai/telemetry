// ==============================
//  CircuitsContext — Shared Circuits, GeoJSON Outlines & Season Index
// ==============================
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Circuit, SeasonDetail, SeasonSummary } from '../types/apex';
import { api, mergeOutlines } from '../utils/api';
import { normalizeText } from '../utils/geometry';
import { useConfig } from './ConfigContext';
import { useSync } from './SyncContext';

export type CircuitSortKey = 'city' | 'circuit' | 'length' | 'altitude' | 'firstgp';

interface CircuitsContextValue {
  circuits: Circuit[];
  sorted: Circuit[];
  seasons: SeasonSummary[];
  seasonDetails: Record<number, SeasonDetail>;
  loadingSeasonYear: number | null;
  seasonErrorYear: number | null;
  byId: Map<string, Circuit>;
  bySlug: Map<string, Circuit>;
  sort: CircuitSortKey;
  setSort: (sort: CircuitSortKey) => void;
  loadingLocations: boolean;
  locationsError: string | null;
  retryAll: () => void;
  ensureSeasonLoaded: (year: number) => void;
}

const CircuitsContext = createContext<CircuitsContextValue | null>(null);

const SORTERS: Record<CircuitSortKey, (a: Circuit, b: Circuit) => number> = {
  city: (a, b) => a.location.localeCompare(b.location),
  circuit: (a, b) => a.name.localeCompare(b.name),
  length: (a, b) => (b.stats?.length ?? -1) - (a.stats?.length ?? -1),
  altitude: (a, b) => (b.stats?.altitude ?? -9999) - (a.stats?.altitude ?? -9999),
  firstgp: (a, b) => (a.stats?.firstgp ?? 9999) - (b.stats?.firstgp ?? 9999),
};

export function CircuitsProvider({ children }: { children: React.ReactNode }) {
  const { serverOrigin, ready } = useConfig();
  const { syncRevision } = useSync();

  const [circuits, setCircuits] = useState<Circuit[]>([]);
  const [seasons, setSeasons] = useState<SeasonSummary[]>([]);
  const [seasonDetails, setSeasonDetails] = useState<Record<number, SeasonDetail>>({});
  const [loadingSeasonYear, setLoadingSeasonYear] = useState<number | null>(null);
  const [seasonErrorYear, setSeasonErrorYear] = useState<number | null>(null);
  const [sort, setSort] = useState<CircuitSortKey>('city');
  const [loadingLocations, setLoadingLocations] = useState(true);
  const [locationsError, setLocationsError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    setLoadingLocations(true);
    setLocationsError(null);

    Promise.all([
      api.loadLocations(serverOrigin),
      api.loadOutlines(serverOrigin).catch(() => null),
      api.loadSeasons(serverOrigin).catch(() => []),
    ])
      .then(async ([locs, outlines, seasonList]) => {
        if (cancelled) return;
        let finalOutlines = outlines;
        if (!finalOutlines) {
          await new Promise((r) => setTimeout(r, 400));
          if (cancelled) return;
          finalOutlines = await api.loadOutlines(serverOrigin).catch(() => null);
        }
        if (cancelled) return;
        const merged = finalOutlines ? mergeOutlines(locs, finalOutlines) : locs;
        setCircuits(merged);
        setSeasons(seasonList);
      })
      .catch((err) => {
        if (!cancelled) {
          setLocationsError(err instanceof Error ? err.message : 'Unable to reach Apex backend');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingLocations(false);
      });

    return () => {
      cancelled = true;
    };
  }, [serverOrigin, ready, reloadTick, syncRevision]);

  const ensureSeasonLoaded = useCallback(
    (year: number) => {
      if (!Number.isInteger(year) || seasonDetails[year]) return;
      setLoadingSeasonYear(year);
      setSeasonErrorYear(null);
      api
        .loadSeason(serverOrigin, year)
        .then((detail) => {
          setSeasonDetails((prev) => ({ ...prev, [year]: detail }));
        })
        .catch(() => {
          setSeasonErrorYear(year);
        })
        .finally(() => {
          setLoadingSeasonYear((cur) => (cur === year ? null : cur));
        });
    },
    [serverOrigin, seasonDetails]
  );

  const byId = useMemo(() => new Map(circuits.map((c) => [c.id, c])), [circuits]);
  const bySlug = useMemo(() => new Map(circuits.map((c) => [c.slug, c])), [circuits]);
  const sorted = useMemo(() => {
    const cmp = SORTERS[sort] || SORTERS.city;
    return circuits.slice().sort(cmp);
  }, [circuits, sort]);

  const retryAll = useCallback(() => {
    setSeasonDetails({});
    setReloadTick((n) => n + 1);
  }, []);

  return (
    <CircuitsContext.Provider
      value={{
        circuits,
        sorted,
        seasons,
        seasonDetails,
        loadingSeasonYear,
        seasonErrorYear,
        byId,
        bySlug,
        sort,
        setSort,
        loadingLocations,
        locationsError,
        retryAll,
        ensureSeasonLoaded,
      }}
    >
      {children}
    </CircuitsContext.Provider>
  );
}

export function useCircuits() {
  const ctx = useContext(CircuitsContext);
  if (!ctx) throw new Error('useCircuits must be used inside CircuitsProvider');
  return ctx;
}

export function filterCircuits(list: Circuit[], query: string): Circuit[] {
  const q = normalizeText(query.trim());
  if (!q) return list;
  return list.filter((c) => c.search.includes(q));
}
