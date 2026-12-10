import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiRequest, setAccessToken, setAuthExpiredHandler, silentRefresh } from '../api/client';

export type UserRole = 'admin' | 'head_teacher' | 'teacher' | 'student';

export interface AuthUser {
  id: number;
  username: string;
  displayName: string;
  role: UserRole;
  departmentId: number | null;
  departmentName: string | null;
  studentCode: string | null;
  mustChangePassword: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  booting: boolean;
  login: (username: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  markPasswordChanged: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    setAuthExpiredHandler(() => {
      setUser(null);
      setAccessToken(null);
    });

    let active = true;
    (async () => {
      try {
        const token = await silentRefresh();
        if (token && active) {
          const me = await apiRequest<AuthUser>('/api/auth/me', { skipAuthRetry: true });
          if (active) setUser(me.data);
        }
      } catch {
        if (active) {
          setUser(null);
          setAccessToken(null);
        }
      } finally {
        if (active) setBooting(false);
      }
    })();

    return () => {
      active = false;
      setAuthExpiredHandler(null);
    };
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const res = await apiRequest<{ accessToken: string; user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: { username, password },
      skipAuthRetry: true,
    });
    setAccessToken(res.data.accessToken);
    setUser(res.data.user);
    return res.data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST', skipAuthRetry: true });
    } catch {
      // Clear local session regardless
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const markPasswordChanged = useCallback(() => {
    setUser((prev) => (prev ? { ...prev, mustChangePassword: false } : prev));
  }, []);

  return (
    <AuthContext.Provider value={{ user, booting, login, logout, markPasswordChanged }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
