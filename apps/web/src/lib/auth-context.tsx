'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { User, UserRole, LoginCredentials, SessionUserResponse } from '@/types/auth';
import { login as apiLogin, loginWithFace as apiLoginWithFace, logout as apiLogout, getMe as apiGetMe } from '@/lib/api-client';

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

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  // Flag unexpected 401 expirations only when a user session was previously active.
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
    window.addEventListener('sabtrack:session-expired', handleExpired);
    return () => window.removeEventListener('sabtrack:session-expired', handleExpired);
  }, []);

  const login = async (credentials: LoginCredentials): Promise<User> => {
    setLoading(true);
    setError(null);
    setSessionExpired(false);
    try {
      const data = await apiLogin(credentials);
      setUser(data.user);
      setPermissions(data.permissions || []);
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
