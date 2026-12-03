import { useEffect, useRef } from 'react';
import type { UserRole } from '../types/darkoum';

interface UseNotificationsWsParams {
  buildingId?: string;
  role: UserRole;
  enabled?: boolean;
  onServerEvent: (eventType: string, payload: unknown) => void;
}

export function useNotificationsWs({
  buildingId,
  role,
  enabled = true,
  onServerEvent,
}: UseNotificationsWsParams) {
  const onEventRef = useRef(onServerEvent);
  onEventRef.current = onServerEvent;

  useEffect(() => {
    if (!enabled || !buildingId) return;

    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;
    let attempts = 0;

    function connect() {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const qs = new URLSearchParams({ buildingId: buildingId!, role });
      ws = new WebSocket(`${proto}//${window.location.host}/ws?${qs.toString()}`);

      ws.onopen = () => {
        attempts = 0;
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.data)) as { type?: string; payload?: unknown };
          if (parsed.type && parsed.type !== 'ws:connected') {
            onEventRef.current(parsed.type, parsed.payload);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        const delay = Math.min(15000, 1200 * Math.pow(1.6, attempts++));
        reconnectTimer = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    }

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [buildingId, role, enabled]);
}
