import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getGuestFavoriteIds,
  toggleGuestFavoriteId,
} from './favoritesStorage';
import { useAuth } from './useAuth';
import {
  addFavorite,
  listFavorites,
  removeFavorite,
} from '../services/interactionsService';
import type { Product } from '../types/catalog';

export function useFavorites() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const [guestIds, setGuestIds] = useState<number[]>(() =>
    getGuestFavoriteIds(),
  );

  const serverFavoritesQuery = useQuery({
    queryKey: ['interactions', 'favorites'],
    queryFn: () => listFavorites(),
    enabled: isAuthenticated,
  });

  const toggleServerMutation = useMutation({
    mutationFn: async ({
      productId,
      currentlyFavorited,
    }: {
      productId: number;
      currentlyFavorited: boolean;
    }) => {
      if (currentlyFavorited) {
        return removeFavorite(productId);
      }
      return addFavorite(productId);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['interactions', 'favorites'],
      });
    },
  });

  const serverIds = useMemo(
    () =>
      new Set(
        (serverFavoritesQuery.data?.results ?? []).map((item) => item.id),
      ),
    [serverFavoritesQuery.data?.results],
  );

  function isFavorited(productId: number): boolean {
    return isAuthenticated
      ? serverIds.has(productId)
      : guestIds.includes(productId);
  }

  function toggleFavorite(product: Product) {
    if (!isAuthenticated) {
      const next = toggleGuestFavoriteId(product.id);
      setGuestIds(next.ids);
      return;
    }

    const currentlyFavorited = serverIds.has(product.id);
    toggleServerMutation.mutate({
      productId: product.id,
      currentlyFavorited,
    });
  }

  return {
    isAuthenticated,
    guestIds,
    serverProducts: serverFavoritesQuery.data?.results ?? [],
    serverFavoritesQuery,
    isFavorited,
    toggleFavorite,
    isPendingToggle: toggleServerMutation.isPending,
  };
}
