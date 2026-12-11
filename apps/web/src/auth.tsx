import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  api,
  AuthUser,
  clearSession,
  ensureFreshSession,
  getAccessToken,
  getRefreshToken,
  getStoredUser,
  setSession,
} from './api';
import { disconnectChatSocket, getChatSocket, reconnectChatSocket } from './lib/chatSocket';
import { disconnectCallSocket, reconnectCallSocket } from './lib/callSocket';

type AuthTokens = {
  accessToken: string;
  refreshToken?: string;
  user: AuthUser;
};

type AuthCtx = {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
};

const Ctx = createContext<AuthCtx | null>(null);

function applyAuth(data: AuthTokens, setUser: (u: AuthUser) => void) {
  setSession(data.accessToken, data.user, data.refreshToken);
  setUser(data.user);
  reconnectChatSocket();
  reconnectCallSocket();
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(getStoredUser());
  const [loading, setLoading] = useState(true);

  const refreshMe = async () => {
    try {
      if (getRefreshToken()) await ensureFreshSession();
      const res = await api<{ data: AuthUser }>('/auth/me');
      setUser(res.data);
      localStorage.setItem('dropv_ops_user', JSON.stringify(res.data));
    } catch {
      if (!getAccessToken() && !getRefreshToken()) {
        disconnectChatSocket();
        disconnectCallSocket();
        setUser(null);
      }
    }
  };

  useEffect(() => {
    (async () => {
      try {
        if (localStorage.getItem('dropv_ops_token') || getRefreshToken()) {
          await refreshMe();
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!user) {
      disconnectChatSocket();
      disconnectCallSocket();
      return;
    }
    reconnectChatSocket();
    reconnectCallSocket();
    const keepAlive = () => {
      if (getRefreshToken()) {
        ensureFreshSession();
        return;
      }
      if (!getChatSocket()?.connected) reconnectChatSocket();
    };
    const onRefreshed = () => {
      reconnectChatSocket();
      reconnectCallSocket();
    };
    window.addEventListener('dropv:token-refreshed', onRefreshed);
    const onVis = () => {
      if (!document.hidden) keepAlive();
    };
    document.addEventListener('visibilitychange', onVis);
    const id = window.setInterval(keepAlive, 20 * 60 * 1000);
    return () => {
      window.removeEventListener('dropv:token-refreshed', onRefreshed);
      document.removeEventListener('visibilitychange', onVis);
      window.clearInterval(id);
    };
  }, [user]);

  const value = useMemo<AuthCtx>(
    () => ({
      user,
      loading,
      login: async (email, password) => {
        const res = await api<{ data: AuthTokens }>('/auth/login', {
          method: 'POST',
          json: { email, password },
        });
        applyAuth(res.data, setUser);
      },
      logout: async () => {
        try {
          await api('/auth/logout', { method: 'POST' });
        } catch {
          /* ignore */
        }
        disconnectChatSocket();
        disconnectCallSocket();
        clearSession();
        setUser(null);
      },
      refreshMe,
    }),
    [user, loading]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth outside provider');
  return ctx;
}
