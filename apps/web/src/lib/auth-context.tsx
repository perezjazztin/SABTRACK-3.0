'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { User, UserRole, LoginCredentials, SessionUserResponse } from '@/types/auth';
import {
  login as apiLogin,
  loginWithFace as apiLoginWithFace,
  logout as apiLogout,
  getMe as apiGetMe,
} from '@/lib/api-client';

const AUTH_SYNC_STORAGE_KEY = 'sabtrack_auth_sync';

function broadcastAuthSync(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(AUTH_SYNC_STORAGE_KEY, String(Date.now()));
  } catch {
    // Storage access may be restricted in sandboxed environments
  }
}

export type AuthLifecycleState =
  | 'loading'
  | 'authenticated'
  | 'unauthenticated'
  | 'session_expired'
  | 'logging_out';

interface AuthContextType {
  user: User | null;
  permissions: string[];
  loading: boolean;
  isLoggingOut?: boolean;
  sessionExpired?: boolean;
  authStatus?: AuthLifecycleState;
  error: string | null;
  isAuthenticated: boolean;
  login: (credentials: LoginCredentials) => Promise<User>;
  loginWithFace: (email: string, faceBlob: Blob) => Promise<User>;
  logout: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
  hasRole: (roles: UserRole | UserRole[]) => boolean;
  refreshSession: () => Promise<void>;
}

// Context instance providing shared authentication state across the component tree.
const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Provider component managing user authentication session, login/logout actions, and role checks.
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Stores current authenticated user object or null when logged out.
  const [user, setUser] = useState<User | null>(null);
  // Stores atomic permission strings held by current user's role.
  const [permissions, setPermissions] = useState<string[]>([]);
  // Tracks pending session verification or authentication requests.
  const [loading, setLoading] = useState<boolean>(true);
  const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);
  const [sessionExpired, setSessionExpired] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Queries /auth/me to restore active user session from HTTP-only cookie on page mount.
  const refreshSession = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data: SessionUserResponse = await apiGetMe();
      setUser(data.user);
      setPermissions(data.permissions || []);
      setSessionExpired(false);
    } catch {
      // Unauthenticated state is normal when no session cookie exists
      setUser(null);
      setPermissions([]);
    } finally {
      setLoading(false);
    }
  }, []);

  // Silently reconciles in-memory user state when another browser tab switches or clears the session cookie.
  const syncSession = useCallback(async () => {
    try {
      const data: SessionUserResponse = await apiGetMe();
      setUser((prev) =>
        prev &&
        prev.id === data.user.id &&
        prev.role === data.user.role &&
        prev.is_active === data.user.is_active
          ? prev
          : data.user
      );
      setPermissions(data.permissions || []);
    } catch {
      setUser((prev) => (prev === null ? prev : null));
      setPermissions((prev) => (prev.length === 0 ? prev : []));
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  // Flag unexpected 401 expirations only when a user session was previously active,
  // and keep sessions synchronized across tabs, focus, and browser history navigation.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleExpired = () => {
      setUser((prevUser) => {
        if (prevUser) {
          setSessionExpired(true);
        }
        return null;
      });
      setPermissions([]);
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === AUTH_SYNC_STORAGE_KEY) {
        void syncSession();
      }
    };
    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void syncSession();
      }
    };
    const handleUnauthorized = () => {
      setUser((prev) => (prev === null ? prev : null));
      setPermissions((prev) => (prev.length === 0 ? prev : []));
    };
    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        void syncSession();
      }
    };
    const handlePopState = () => {
      void syncSession();
    };
    window.addEventListener('sabtrack:session-expired', handleExpired);
    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', handleFocusOrVisible);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('sabtrack:unauthorized', handleUnauthorized);
    document.addEventListener('visibilitychange', handleFocusOrVisible);
    return () => {
      window.removeEventListener('sabtrack:session-expired', handleExpired);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', handleFocusOrVisible);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('sabtrack:unauthorized', handleUnauthorized);
      document.removeEventListener('visibilitychange', handleFocusOrVisible);
    };
  }, [syncSession]);

  const login = async (credentials: LoginCredentials): Promise<User> => {
    setLoading(true);
    setError(null);
    setSessionExpired(false);
    try {
      const data = await apiLogin(credentials);
      setUser(data.user);
      setPermissions(data.permissions || []);
      broadcastAuthSync();
      return data.user;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Login failed';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const loginWithFace = async (email: string, faceBlob: Blob): Promise<User> => {
    setLoading(true);
    setError(null);
    setSessionExpired(false);
    try {
      const data = await apiLoginWithFace(email, faceBlob);
      setUser(data.user);
      setPermissions(data.permissions || []);
      broadcastAuthSync();
      return data.user;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Facial verification login failed';
      setError(message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    setIsLoggingOut(true);
    setSessionExpired(false);
    setLoading(true);
    try {
      await apiLogout();
    } catch (err) {
      console.warn('Logout notification error:', err);
    } finally {
      setUser(null);
      setPermissions([]);
      broadcastAuthSync();
      setLoading(false);
      const isTest = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
      setTimeout(() => {
        setIsLoggingOut(false);
      }, isTest ? 0 : 500);
    }
  };

  const hasPermission = useCallback(
    (permission: string): boolean => {
      return permissions.includes(permission);
    },
    [permissions]
  );

  const hasRole = useCallback(
    (roles: UserRole | UserRole[]): boolean => {
      if (!user) return false;
      const roleList = Array.isArray(roles) ? roles : [roles];
      return roleList.includes(user.role);
    },
    [user]
  );

  const authStatus: AuthLifecycleState = isLoggingOut
    ? 'logging_out'
    : loading
    ? 'loading'
    : user
    ? 'authenticated'
    : sessionExpired
    ? 'session_expired'
    : 'unauthenticated';

  return (
    <AuthContext.Provider
      value={{
        user,
        permissions,
        loading,
        isLoggingOut,
        sessionExpired,
        authStatus,
        error,
        isAuthenticated: !!user,
        login,
        loginWithFace,
        logout,
        hasPermission,
        hasRole,
        refreshSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
