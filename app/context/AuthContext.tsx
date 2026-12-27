'use client';

import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from 'react';
import type { ISessionUser } from '@/lib/sessionUser';
import { canEditCatalog } from '@/lib/roles';
import { stripSsoError } from '@/lib/ssoError';

interface IAuthContext {
  user: ISessionUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  canEdit: boolean;
  forumLink: string | null;
  login: (username: string, password: string) => Promise<void>;
  loginWithForum: (path?: string) => void;
  logout: () => Promise<void>;
  /** Resolves when the verify in flight (if any) has landed. Before any
   * action that rewrites the session cookie, so a late verify cannot undo it. */
  settleSession: () => Promise<void>;
}

const AuthContext = createContext<IAuthContext | null>(null);

const STORAGE_KEY = 'auth_token';
const FORUM_LINK_KEY = 'forum_link';

interface IProps {
  children: React.ReactNode;
  // Session read by the server from the cookie; with it the first paint is
  // already the page, and verify only confirms it in the background.
  initialUser?: ISessionUser | null;
}

export default function AuthProvider({ children, initialUser = null }: IProps) {
  const [user, setUser] = useState<ISessionUser | null>(initialUser);
  const [startedSignedIn] = useState(!!initialUser);
  const [isLoading, setIsLoading] = useState(!initialUser);
  const [forumLink, setForumLink] = useState<string | null>(null);
  const pendingVerify = useRef<Promise<boolean> | null>(null);
  // Bumped by logout: an older verify answer must not sign the user back in.
  const generation = useRef(0);

  const verifySession = useCallback(() => {
    const startedAt = generation.current;
    const run = async () => {
      try {
        const res = await fetch('/api/auth/verify', {
          credentials: 'include',
        });

        if (res.ok) {
          const data = await res.json();
          if (startedAt !== generation.current) return false;
          setUser(data.user);
          if (data.token) {
            localStorage.setItem(STORAGE_KEY, data.token);
          }
          if (data.user?.provider === 'forum') {
            localStorage.setItem(FORUM_LINK_KEY, data.user.username);
            setForumLink(data.user.username);
          }
          return true;
        }

        // Only a 401 means the session is over; a server or network failure
        // keeps whoever is already signed in.
        if (res.status === 401) {
          localStorage.removeItem(STORAGE_KEY);
          setUser(null);
        }
        return false;
      } catch {
        return false;
      }
    };
    const request = run();
    pendingVerify.current = request;
    return request;
  }, []);

  useEffect(() => {
    const init = async () => {
      // The login screen strips this itself, but it never mounts when the
      // server already knows the user.
      if (startedSignedIn) stripSsoError();
      // Always verify: the session cookie is httpOnly and can be set by the
      // forum SSO callback without anything landing in localStorage first.
      setForumLink(localStorage.getItem(FORUM_LINK_KEY));
      await verifySession();
      setIsLoading(false);
    };

    init();
  }, [startedSignedIn, verifySession]);

  const settleSession = useCallback(async () => {
    await pendingVerify.current;
  }, []);

  const login = useCallback(
    async (username: string, password: string) => {
      // A verify still in flight would renew the previous session cookie
      // after the login sets the new one.
      await settleSession();
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
        credentials: 'include',
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Falha no login');
      }

      const data = await res.json();
      localStorage.setItem(STORAGE_KEY, data.token);
      // The login response lacks the access flags (canEditPortal, ...): the
      // verify route is the single place that computes them.
      if (!(await verifySession())) setUser(data.user);
    },
    [verifySession, settleSession]
  );

  const loginWithForum = useCallback((path?: string) => {
    const ssoUrl = process.env.NEXT_PUBLIC_FORUM_SSO_URL;
    if (!ssoUrl) {
      throw new Error(
        'Login pelo fórum não está configurado (NEXT_PUBLIC_FORUM_SSO_URL).'
      );
    }
    const target = path ?? window.location.pathname;
    const separator = /[?#]/.test(ssoUrl) ? '&' : '?';
    window.location.href = `${ssoUrl}${separator}path=${encodeURIComponent(target)}`;
  }, []);

  const logout = useCallback(async () => {
    generation.current += 1;
    // A verify still in flight renews the cookie: it has to land before the
    // logout clears it.
    await pendingVerify.current;
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Even if logout API fails, clear local state
    }
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(FORUM_LINK_KEY);
    setForumLink(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        canEdit: canEditCatalog(user?.role),
        forumLink,
        login,
        loginWithForum,
        logout,
        settleSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): IAuthContext {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

/**
 * Como `useAuth`, mas devolve `null` fora do provider em vez de lançar.
 *
 * O layout do embed não tem `AuthProvider` (é uma página para iframe, sem
 * sessão), e os componentes compartilhados com o app precisam funcionar lá.
 */
export function useOptionalAuth(): IAuthContext | null {
  return useContext(AuthContext);
}
