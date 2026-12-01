'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  getNotificationSummary,
  markNotificationRead,
  markNotificationsRead,
  markAllNotificationsRead,
} from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { useRealtimeSync } from '@/lib/use-realtime-sync';
import { NotificationSummary } from '@/types/notifications';

const EMPTY_SUMMARY: NotificationSummary = {
  total_unread: 0,
  module_counts: {},
  sub_counts: {},
  unread_entities: {},
};

export interface NotificationContextValue {
  summary: NotificationSummary;
  loading: boolean;
  refreshNotifications: () => Promise<void>;
  getModuleUnread: (module: string) => number;
  getSubUnread: (module: string, subKey: string) => number;
  isEntityUnread: (entityType: string, entityId: string | number) => boolean;
  markOneRead: (notificationId: number) => Promise<void>;
  markEntityRead: (entityType: string, entityId: string | number) => Promise<void>;
  markAllModuleRead: (module?: string, subKey?: string) => Promise<void>;
}

const FALLBACK_CONTEXT: NotificationContextValue = {
  summary: EMPTY_SUMMARY,
  loading: false,
  refreshNotifications: async () => {},
  getModuleUnread: () => 0,
  getSubUnread: () => 0,
  isEntityUnread: () => false,
  markOneRead: async () => {},
  markEntityRead: async () => {},
  markAllModuleRead: async () => {},
};

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

/**
 * Centralized notification state synchronized with the backend database and
 * user-scoped WebSocket events across Resident, Staff, and Admin portals.
 */
export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  const [summary, setSummary] = useState<NotificationSummary>(EMPTY_SUMMARY);
  const [loading, setLoading] = useState<boolean>(false);
  const inFlightEntitiesRef = useRef<Set<string>>(new Set());

  const refreshNotifications = useCallback(async () => {
    if (!isAuthenticated || !user?.id) {
      setSummary(EMPTY_SUMMARY);
      return;
    }

    try {
      const next = await getNotificationSummary();
      if (next && typeof next.total_unread === 'number') {
        setSummary(next);
      }
    } catch {
      // Keep last known summary cleanly if offline or in isolated unit tests
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, user?.id]);

  // Re-hydrate whenever authenticated user switches or logs in/out
  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      setSummary(EMPTY_SUMMARY);
      inFlightEntitiesRef.current.clear();
      return;
    }
    setLoading(true);
    refreshNotifications();
  }, [isAuthenticated, user?.id, refreshNotifications]);

  // Real-time synchronization via authenticated WebSocket + focus/visibility + fallback polling
  useRealtimeSync(refreshNotifications, {
    entity: '*',
    enabled: Boolean(isAuthenticated && user?.id),
  });

  const getModuleUnread = useCallback(
    (module: string): number => summary.module_counts?.[module] ?? 0,
    [summary]
  );

  const getSubUnread = useCallback(
    (module: string, subKey: string): number =>
      summary.sub_counts?.[`${module}:${subKey}`] ?? 0,
    [summary]
  );

  const isEntityUnread = useCallback(
    (entityType: string, entityId: string | number): boolean => {
      const ids = summary.unread_entities?.[entityType];
      if (!Array.isArray(ids)) return false;
      return ids.includes(String(entityId));
    },
    [summary]
  );

  const markOneRead = useCallback(async (notificationId: number) => {
    try {
      const res = await markNotificationRead(notificationId);
      if (res?.summary) {
        setSummary(res.summary);
      }
    } catch {
      // Non-critical telemetry failure
    }
  }, []);

  const markEntityRead = useCallback(
    async (entityType: string, entityId: string | number) => {
      const idStr = String(entityId);
      if (!isEntityUnread(entityType, idStr)) {
        return;
      }

      const lockKey = `${entityType}:${idStr}`;
      if (inFlightEntitiesRef.current.has(lockKey)) {
        return;
      }

      inFlightEntitiesRef.current.add(lockKey);
      try {
        const res = await markNotificationsRead({
          entity_type: entityType,
          entity_id: idStr,
        });
        if (res?.summary) {
          setSummary(res.summary);
        }
      } catch {
        // Ignore network/test failures cleanly
      } finally {
        inFlightEntitiesRef.current.delete(lockKey);
      }
    },
    [isEntityUnread]
  );

  const markAllModuleRead = useCallback(async (module?: string, subKey?: string) => {
    try {
      const res = await markAllNotificationsRead({ module, sub_key: subKey });
      if (res?.summary) {
        setSummary(res.summary);
      }
    } catch {
      // Ignore network/test failures cleanly
    }
  }, []);

  return (
    <NotificationContext.Provider
      value={{
        summary,
        loading,
        refreshNotifications,
        getModuleUnread,
        getSubUnread,
        isEntityUnread,
        markOneRead,
        markEntityRead,
        markAllModuleRead,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return ctx;
}

export function useOptionalNotifications(): NotificationContextValue {
  return useContext(NotificationContext) ?? FALLBACK_CONTEXT;
}
