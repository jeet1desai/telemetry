// ==============================
//  SyncContext — Global Post-Race Data Sync Coordinator
// ==============================
import React, { createContext, useCallback, useContext, useState } from 'react';
import { api } from '../utils/api';
import { useConfig } from './ConfigContext';

interface SyncContextValue {
  syncRevision: number;
  syncing: boolean;
  syncError: string | null;
  lastSyncedAt: string | null;
  triggerSync: () => Promise<boolean>;
}

const SyncContext = createContext<SyncContextValue>({
  syncRevision: 0,
  syncing: false,
  syncError: null,
  lastSyncedAt: null,
  triggerSync: async () => false,
});

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const { serverOrigin } = useConfig();
  const [syncRevision, setSyncRevision] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const triggerSync = useCallback(async () => {
    if (syncing) return false;
    setSyncing(true);
    setSyncError(null);
    try {
      await api.syncAllDatabaseData(serverOrigin);
      setLastSyncedAt(new Date().toISOString());
      setSyncRevision((n) => n + 1);
      return true;
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Sync failed');
      return false;
    } finally {
      setSyncing(false);
    }
  }, [serverOrigin, syncing]);

  return (
    <SyncContext.Provider
      value={{ syncRevision, syncing, syncError, lastSyncedAt, triggerSync }}
    >
      {children}
    </SyncContext.Provider>
  );
}

export function useSync() {
  return useContext(SyncContext);
}
