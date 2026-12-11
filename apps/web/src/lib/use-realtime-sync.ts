'use client';

import { useEffect, useRef } from 'react';
import { API_BASE_URL, SAME_ORIGIN_API } from './config';

export interface RealtimeSyncOptions {
  entity?: 'reports' | 'announcements' | 'schedules' | 'claims' | 'initiatives' | 'notifications' | '*';
  intervalMs?: number;
  enabled?: boolean;
  websocket?: boolean;
}

export function useRealtimeSync(
  onSync: () => void | Promise<void>,
  options: RealtimeSyncOptions = {}
) {
  const { entity = '*', intervalMs = 2000, enabled = true, websocket = true } = options;
  const onSyncRef = useRef(onSync);
  onSyncRef.current = onSync;

  useEffect(() => {
    if (!enabled) return;

    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
    let isCleanedUp = false;

    const connectWs = () => {
      if (typeof window === 'undefined' || isCleanedUp) return;

      try {
        const wsUrl = API_BASE_URL.replace(/^http/, 'ws') + '/api/v1/ws';
        ws = new WebSocket(wsUrl);

        ws.onopen = () => {
          heartbeatTimer = setInterval(() => {
            if (ws?.readyState === WebSocket.OPEN) {
              ws.send('ping');
            }
          }, 25000);
        };

        ws.onmessage = (event) => {
          if (event.data === 'pong') return;

          try {
            const data = JSON.parse(event.data);
            if (data.type === 'CONNECTED') return;

            if (
              entity === '*' ||
              data.entity === entity ||
              (typeof data.type === 'string' &&
                data.type.toLowerCase().includes(entity.toLowerCase()))
            ) {
              onSyncRef.current();
            }
          } catch {
            // Ignore messages that cannot be parsed.
          }
        };

        ws.onclose = () => {
          if (heartbeatTimer) clearInterval(heartbeatTimer);
          if (!isCleanedUp) {
            reconnectTimer = setTimeout(connectWs, 2000);
          }
        };

        ws.onerror = () => {
          ws?.close();
        };
      } catch {
        // Polling remains active if the socket cannot be opened.
      }
    };

    if (websocket && !SAME_ORIGIN_API) connectWs();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        onSyncRef.current();
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const pollInterval = setInterval(handleVisibilityOrFocus, intervalMs);

    return () => {
      isCleanedUp = true;
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      clearInterval(pollInterval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);

      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, [entity, intervalMs, enabled, websocket]);
}
