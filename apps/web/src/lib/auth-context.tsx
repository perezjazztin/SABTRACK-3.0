'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { User, UserRole, LoginCredentials, SessionUserResponse } from '@/types/auth';
import {
  login as apiLogin,
  loginWithFace as apiLoginWithFace,
  logout as apiLogout,
  getMe as apiGetMe,
  ApiClientError,
} from '@/lib/api-client';
import { AUTH_SYNC_STORAGE_KEY } from '@/lib/session-sync';

function broadcastAuthSync(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(AUTH_SYNC_STORAGE_KEY, `${Date.now()}-${Math.random()}`);
  } catch {
    // Storage access may be restricted in sandboxed environments
  }
}

export type AuthLifecycleState =
  | 'loading'
  | 'authenticated'
  | 'unauthenticated'
  | 'session_expired'
  | 'unavailable'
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
  logout: (requireConfirmation?: boolean) => Promise<void>;
  hasPermission: (permission: string) => boolean;
  hasRole: (roles: UserRole | UserRole[]) => boolean;
  refreshSession: (showLoading?: boolean) => Promise<void>;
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
  const [sessionUnavailable, setSessionUnavailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sessionRequest = useRef(0);
  const authMutation = useRef(false);

  const checkSession = useCallback(async (showLoading: boolean) => {
    if (authMutation.current) return;
    const request = ++sessionRequest.current;
    if (showLoading) {
      setLoading(true);
      setError(null);
    }
    try {
      const data: SessionUserResponse = await apiGetMe();
      if (request !== sessionRequest.current) return;
      setUser((prev) =>
        !showLoading && prev &&
        prev.id === data.user.id &&
        prev.role === data.user.role &&
        prev.display_name === data.user.display_name &&
        prev.area_id === data.user.area_id &&
        prev.area_name === data.user.area_name &&
        prev.residential_location === data.user.residential_location &&
        prev.is_active === data.user.is_active
          ? prev
          : data.user
      );
      setPermissions(data.permissions || []);
      setSessionExpired(false);
      setSessionUnavailable(false);
    } catch (err) {
      if (request !== sessionRequest.current) return;
      setSessionUnavailable(!(err instanceof ApiClientError && [401, 403].includes(err.statusCode ?? -1)));
      setUser(null);
      setPermissions([]);
    } finally {
      if (request === sessionRequest.current) setLoading(false);
    }
  }, []);

  const refreshSession = useCallback((showLoading = true) => checkSession(showLoading), [checkSession]);
  const syncSession = useCallback(() => checkSession(false), [checkSession]);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  // Flag unexpected 401 expirations only when a user session was previously active,
  // and keep sessions synchronized across tabs, focus, and browser history navigation.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleExpired = () => {
      if (authMutation.current) return;
      sessionRequest.current++;
      setLoading(false);
      setSessionUnavailable(false);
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
        void checkSession(true);
      }
    };
    const handleFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void syncSession();
      }
    };
    const handleUnauthorized = () => {
      setSessionUnavailable(false);
      setUser((prev) => (prev === null ? prev : null));
      setPermissions((prev) => (prev.length === 0 ? prev : []));
    };
    const handlePageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        void checkSession(true);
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
  }, [checkSession, syncSession]);

  const login = async (credentials: LoginCredentials): Promise<User> => {
    authMutation.current = true;
    sessionRequest.current++;
    setLoading(true);
    setError(null);
    setSessionExpired(false);
    try {
      const data = await apiLogin(credentials);
      setUser(data.user);
      setPermissions(data.permissions || []);
      setSessionUnavailable(false);
      broadcastAuthSync();
      return data.user;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Login failed';
      setError(message);
      throw err;
    } finally {
      authMutation.current = false;
      setLoading(false);
    }
  };

  const loginWithFace = async (email: string, faceBlob: Blob): Promise<User> => {
    authMutation.current = true;
    sessionRequest.current++;
    setLoading(true);
    setError(null);
    setSessionExpired(false);
    try {
      const data = await apiLoginWithFace(email, faceBlob);
      setUser(data.user);
      setPermissions(data.permissions || []);
      setSessionUnavailable(false);
      broadcastAuthSync();
      return data.user;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Facial verification login failed';
      setError(message);
      throw err;
    } finally {
      authMutation.current = false;
      setLoading(false);
    }
  };

  const logout = async (requireConfirmation = false) => {
    authMutation.current = true;
    sessionRequest.current++;
    setIsLoggingOut(true);
    setSessionExpired(false);
    setLoading(true);
    let confirmed = false;
    try {
      await apiLogout();
      confirmed = true;
    } catch (err) {
      confirmed = err instanceof ApiClientError && err.statusCode === 401;
      if (!confirmed && requireConfirmation) throw err;
      if (!confirmed && process.env.NODE_ENV === 'development') console.warn('Logout failed:', err);
    } finally {
      if (confirmed || !requireConfirmation) {
        setUser(null);
        setPermissions([]);
        setSessionUnavailable(false);
        broadcastAuthSync();
      }
      setLoading(false);
      if (!requireConfirmation) {
        // Keep protected-route guards in the signing-out state until the page unloads.
        window.location.replace('/');
      } else if (!confirmed) {
        authMutation.current = false;
        setIsLoggingOut(false);
      }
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
    : sessionUnavailable
    ? 'unavailable'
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

export function useOptionalAuth(): AuthContextType | null {
  return useContext(AuthContext) ?? null;
}
