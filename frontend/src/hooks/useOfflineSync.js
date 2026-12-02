import { useCallback, useEffect, useState } from 'react';
import api from '../services/api';
import {
  listPendingResponses,
  markResponseError,
  removePendingResponse,
} from '../services/offlineDb';

export function useOfflineSync(onSyncedCallback) {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [pendingItems, setPendingItems] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncMessage, setLastSyncMessage] = useState('');

  const refreshQueue = useCallback(async () => {
    try {
      const items = await listPendingResponses();
      setPendingItems(items);
    } catch {
      // IndexedDB unavailable in restricted environments
    }
  }, []);

  const syncNow = useCallback(async () => {
    if (!navigator.onLine) return;
    const items = await listPendingResponses();
    if (items.length === 0) return;

    setSyncing(true);
    setLastSyncMessage('');
    try {
      const { data } = await api.post('/responses/sync', {
        submissions: items.map((item) => item.payload),
      });

      let syncedCount = 0;
      let duplicateCount = 0;
      let errorCount = 0;

      for (const res of data.results || []) {
        if (res.status === 'synced') {
          await removePendingResponse(res.client_submission_id);
          syncedCount += 1;
        } else if (res.status === 'duplicate_skipped') {
          await removePendingResponse(res.client_submission_id);
          duplicateCount += 1;
        } else {
          await markResponseError(res.client_submission_id, res.error || 'Sync failed');
          errorCount += 1;
        }
      }

      await refreshQueue();
      setLastSyncMessage(
        `Sync complete: ${syncedCount} synced, ${duplicateCount} duplicate(s) skipped, ${errorCount} error(s).`
      );
      if (onSyncedCallback && (syncedCount > 0 || duplicateCount > 0)) {
        onSyncedCallback();
      }
    } catch (err) {
      setLastSyncMessage(err.response?.data?.detail || 'Sync failed. Will retry when online.');
    } finally {
      setSyncing(false);
    }
  }, [onSyncedCallback, refreshQueue]);

  useEffect(() => {
    refreshQueue();
    const handleOnline = () => {
      setIsOnline(true);
      syncNow();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [refreshQueue, syncNow]);

  return {
    isOnline,
    pendingItems,
    syncing,
    lastSyncMessage,
    refreshQueue,
    syncNow,
  };
}
