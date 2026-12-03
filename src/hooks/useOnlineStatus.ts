import { useCallback, useEffect, useState } from 'react';

const OFFLINE_QUEUE_KEY = 'darkoum_offline_queue_v1';

export interface OfflineActionItem {
  id: string;
  buildingId: string;
  kind: 'water_reading' | 'ticket_create';
  endpoint: string;
  method: 'POST';
  payload: Record<string, unknown>;
  summaryFr: string;
  summaryAr: string;
  createdAt: string;
}

export function readOfflineQueue(): OfflineActionItem[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineAction(
  item: Omit<OfflineActionItem, 'id' | 'createdAt'>
): OfflineActionItem[] {
  const current = readOfflineQueue();
  const next: OfflineActionItem[] = [
    ...current,
    {
      ...item,
      id: `off-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    },
  ];
  localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event('darkoum-offline-queue-changed'));
  return next;
}

export function useOnlineStatus(onFlushed?: () => Promise<void> | void) {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingActions, setPendingActions] = useState<OfflineActionItem[]>(() =>
    readOfflineQueue()
  );
  const [syncing, setSyncing] = useState(false);

  const refreshQueue = useCallback(() => {
    setPendingActions(readOfflineQueue());
  }, []);

  const flushQueue = useCallback(async () => {
    const queue = readOfflineQueue();
    if (queue.length === 0 || !navigator.onLine) return 0;
    setSyncing(true);
    let syncedCount = 0;
    const remaining: OfflineActionItem[] = [];
    try {
      for (const action of queue) {
        try {
          const res = await fetch(action.endpoint, {
            method: action.method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(action.payload),
          });
          if (res.ok) {
            syncedCount++;
          } else if (res.status >= 500) {
            remaining.push(action);
          }
        } catch {
          remaining.push(action);
        }
      }
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
      setPendingActions(remaining);
      if (syncedCount > 0 && onFlushed) {
        await onFlushed();
      }
    } finally {
      setSyncing(false);
    }
    return syncedCount;
  }, [onFlushed]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void flushQueue();
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('darkoum-offline-queue-changed', refreshQueue);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('darkoum-offline-queue-changed', refreshQueue);
    };
  }, [flushQueue, refreshQueue]);

  return {
    isOnline,
    pendingActions,
    syncing,
    flushQueue,
    refreshQueue,
  };
}
