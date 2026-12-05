import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ApiClientError } from '../api/apiClient';
import { tokenStorage } from '../api/tokenStorage';
import {
  getMe,
  logout as clearSessionTokens,
  type AuthMeProfile,
} from '../services/authService';
import {
  AuthContext,
  type AuthContextValue,
  type SessionUser,
} from './authContext';
import { queryClient } from './queryClient';

type AuthProviderProps = {
  children: ReactNode;
};

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [profile, setProfile] = useState<AuthMeProfile | null>(null);
  const [isInitializing, setIsInitializing] = useState<boolean>(() =>
    Boolean(tokenStorage.getAccess()),
  );

  const signOut = useCallback(() => {
    clearSessionTokens();
    queryClient.clear();
    setUser(null);
    setProfile(null);
  }, []);

  const setSessionProfile = useCallback((nextProfile: AuthMeProfile) => {
    setProfile(nextProfile);
    setUser(nextProfile.sessionUser);
  }, []);

  const signIn = useCallback(
    (nextUser: SessionUser, nextProfile: AuthMeProfile | null = null) => {
      setUser(nextUser);
      setProfile(nextProfile);
    },
    [],
  );

  const refreshSession = useCallback(async () => {
    if (!tokenStorage.getAccess()) {
      setUser(null);
      setProfile(null);
      return null;
    }

    try {
      const me = await getMe();
      setProfile(me);
      setUser(me.sessionUser);
      return me;
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) {
        signOut();
      }
      throw error;
    }
  }, [signOut]);

  const markAdminTwoFactorVerified = useCallback(() => {
    setUser((current) =>
      current ? { ...current, adminTwoFactorVerified: true } : null,
    );
    setProfile((current) =>
      current
        ? {
            ...current,
            sessionUser: {
              ...current.sessionUser,
              adminTwoFactorVerified: true,
            },
          }
        : null,
    );
  }, []);

  useEffect(() => {
    if (!tokenStorage.getAccess()) {
      return;
    }

    let isMounted = true;

    getMe()
      .then((me) => {
        if (!isMounted) {
          return;
        }
        setProfile(me);
        setUser(me.sessionUser);
      })
      .catch(() => {
        if (!isMounted) {
          return;
        }
        clearSessionTokens();
        setUser(null);
        setProfile(null);
      })
      .finally(() => {
        if (isMounted) {
          setIsInitializing(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      isAuthenticated: user !== null,
      isInitializing,
      signIn,
      setSessionProfile,
      refreshSession,
      markAdminTwoFactorVerified,
      signOut,
    }),
    [
      user,
      profile,
      isInitializing,
      signIn,
      setSessionProfile,
      refreshSession,
      markAdminTwoFactorVerified,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}