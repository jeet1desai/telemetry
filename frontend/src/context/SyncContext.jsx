// ==============================
//  SyncContext — Global Post-Race DB Sync Trigger & Cross-Page Revision Notifier
// ==============================
import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { syncAllDatabaseData } from '../utils/data.js';

const SyncContext = createContext({
  syncing: false,
  syncRevision: 0,
  syncResult: null,
  syncError: null,
  runFullSync: async () => null,
  clearSyncStatus: () => {},
});

export function formatSyncSummary(res) {
  if (!res?.steps) return 'Database updated';
  const { paddock, gpResults, fiaDocs, news, upgrades, telemetry } = res.steps;
  const parts = [];
  if (paddock?.ok && paddock.latestRound) {
    parts.push(`R${paddock.latestRound} ${paddock.latestRaceName || 'Results'} & Standings`);
  } else if (paddock?.ok) {
    parts.push('Standings & Schedule');
  }
  if (gpResults?.ok) parts.push('GP Matrix');
  if (fiaDocs?.ok) {
    parts.push(
      fiaDocs.inserted > 0 ? `FIA Docs (+${fiaDocs.inserted})` : `${fiaDocs.fetched || 0} FIA Docs`
    );
  }
  if (upgrades?.ok) {
    parts.push(upgrades.syncedRounds > 0 ? `Upgrades (+${upgrades.syncedRounds})` : 'Upgrades');
  }
  if (news?.ok) {
    parts.push(news.inserted > 0 ? `News (+${news.inserted})` : 'News');
  }
  if (telemetry?.ok) {
    parts.push(telemetry.warmedSessionKey ? 'Telemetry Warmed' : 'Telemetry');
  }
  const sec = res.durationMs ? ` in ${(res.durationMs / 1000).toFixed(1)}s` : '';
  return `Synced DB & pages${sec}: ${parts.join(' · ')}`;
}

export function SyncProvider({ children }) {
  const [syncing, setSyncing] = useState(false);
  const [syncRevision, setSyncRevision] = useState(0);
  const [syncResult, setSyncResult] = useState(null);
  const [syncError, setSyncError] = useState(null);
  const inflightRef = useRef(null);

  const clearSyncStatus = useCallback(() => {
    setSyncResult(null);
    setSyncError(null);
  }, []);

  const runFullSync = useCallback(async () => {
    if (inflightRef.current) return inflightRef.current;

    setSyncing(true);
    setSyncError(null);

    const job = (async () => {
      try {
        const res = await syncAllDatabaseData();
        setSyncResult(res);
        setSyncRevision((n) => n + 1);
        return res;
      } catch (err) {
        setSyncError(err?.message || 'Post-race sync failed');
        return null;
      } finally {
        inflightRef.current = null;
        setSyncing(false);
      }
    })();

    inflightRef.current = job;
    return job;
  }, []);

  return (
    <SyncContext.Provider
      value={{
        syncing,
        syncRevision,
        syncResult,
        syncError,
        runFullSync,
        clearSyncStatus,
      }}
    >
      {children}
    </SyncContext.Provider>
  );
}

export function useSync() {
  return useContext(SyncContext);
}
