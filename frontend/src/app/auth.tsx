import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ApiClientError } from '../api/apiClient';
import { tokenStorage } from '../api/tokenStorage';
import {
  getMe,
  logout as clearSessionTokens,
  type AuthMeProfile,
} from '../services/authService';
import { syncFavorites } from '../services/interactionsService';
import {
  clearGuestCartEntries,
  getGuestCartEntries,
  syncGuestCart,
} from '../services/ordersService';
import {
  clearGuestFavorites,
  getGuestFavoriteIds,
} from './favoritesStorage';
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

  const syncGuestFavoritesIfPresent = useCallback(async () => {
    if (!tokenStorage.getAccess()) {
      return;
    }
    const ids = getGuestFavoriteIds();
    if (ids.length > 0) {
      try {
        await syncFavorites(ids);
        clearGuestFavorites();
        await queryClient.invalidateQueries({
          queryKey: ['interactions', 'favorites'],
        });
      } catch {
        // Keep local ids if offline so a later session can retry
      }
    }
    const guestCartItems = getGuestCartEntries();
    if (guestCartItems.length > 0) {
      try {
        await syncGuestCart(guestCartItems);
        clearGuestCartEntries();
        await queryClient.invalidateQueries({ queryKey: ['cart'] });
      } catch {
        // Keep local cart items if offline so a later session can retry
      }
    }
  }, []);

  const setSessionProfile = useCallback(
    (nextProfile: AuthMeProfile) => {
      setProfile(nextProfile);
      setUser(nextProfile.sessionUser);
      void syncGuestFavoritesIfPresent();
    },
    [syncGuestFavoritesIfPresent],
  );

  const signIn = useCallback(
    (nextUser: SessionUser, nextProfile: AuthMeProfile | null = null) => {
      setUser(nextUser);
      setProfile(nextProfile);
      void syncGuestFavoritesIfPresent();
    },
    [syncGuestFavoritesIfPresent],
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
      current
        ? {
            ...current,
            adminTwoFactorVerified: true,
            adminPasswordVerified: true,
          }
        : null,
    );
    setProfile((current) =>
      current
        ? {
            ...current,
            sessionUser: {
              ...current.sessionUser,
              adminTwoFactorVerified: true,
              adminPasswordVerified: true,
            },
          }
        : null,
    );
  }, []);

  const markAdminPasswordVerified = useCallback((mustChange = false) => {
    setUser((current) =>
      current
        ? {
            ...current,
            adminPasswordVerified: true,
            hasAdminPassword: true,
            mustChangeAdminPassword: mustChange,
          }
        : null,
    );
    setProfile((current) =>
      current
        ? {
            ...current,
            hasAdminPassword: true,
            mustChangeAdminPassword: mustChange,
            sessionUser: {
              ...current.sessionUser,
              adminPasswordVerified: true,
              hasAdminPassword: true,
              mustChangeAdminPassword: mustChange,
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
        void syncGuestFavoritesIfPresent();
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
  }, [syncGuestFavoritesIfPresent]);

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
      markAdminPasswordVerified,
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
      markAdminPasswordVerified,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}