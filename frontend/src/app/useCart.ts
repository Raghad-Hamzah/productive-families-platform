import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ApiClientError } from '../api/apiClient';
import {
  addCartItem,
  addGuestCartEntry,
  buildGuestCartResponse,
  clearCart,
  clearGuestCartEntries,
  getCart,
  getGuestCartEventName,
  removeCartItem,
  removeGuestCartEntry,
  updateCartItem,
  updateGuestCartEntry,
  type CartResponse,
} from '../services/ordersService';
import type { Product } from '../types/catalog';
import { useAuth } from './useAuth';

function isNotFoundApiError(error: unknown): boolean {
  return error instanceof ApiClientError && error.status === 404;
}

export function useCart() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const [guestCart, setGuestCart] = useState<CartResponse>(() =>
    buildGuestCartResponse(),
  );
  const [apiNotFound, setApiNotFound] = useState(false);

  useEffect(() => {
    const handleChange = () => {
      setGuestCart(buildGuestCartResponse());
    };
    const eventName = getGuestCartEventName();
    window.addEventListener(eventName, handleChange);
    window.addEventListener('storage', handleChange);
    return () => {
      window.removeEventListener(eventName, handleChange);
      window.removeEventListener('storage', handleChange);
    };
  }, []);

  const serverCartQuery = useQuery({
    queryKey: ['cart'],
    queryFn: getCart,
    enabled: isAuthenticated,
    staleTime: 20_000,
    retry: false,
  });

  const useLocalFallback =
    !isAuthenticated ||
    apiNotFound ||
    (serverCartQuery.isError && isNotFoundApiError(serverCartQuery.error));

  const addMutation = useMutation({
    mutationFn: async ({
      product,
      quantity = 1,
    }: {
      product: Product;
      quantity?: number;
    }) => {
      if (useLocalFallback) {
        addGuestCartEntry(product, quantity);
        return buildGuestCartResponse();
      }
      try {
        return await addCartItem(product.id, quantity);
      } catch (error) {
        if (isNotFoundApiError(error)) {
          setApiNotFound(true);
          addGuestCartEntry(product, quantity);
          return buildGuestCartResponse();
        }
        throw error;
      }
    },
    onSuccess: (nextCart) => {
      if (isAuthenticated && !useLocalFallback) {
        queryClient.setQueryData(['cart'], nextCart);
        void queryClient.invalidateQueries({ queryKey: ['cart'] });
      }
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({
      itemId,
      productId,
      quantity,
    }: {
      itemId: number;
      productId: number;
      quantity: number;
    }) => {
      if (useLocalFallback) {
        updateGuestCartEntry(productId, quantity);
        return buildGuestCartResponse();
      }
      try {
        return await updateCartItem(itemId, quantity);
      } catch (error) {
        if (isNotFoundApiError(error)) {
          updateGuestCartEntry(productId, quantity);
          return buildGuestCartResponse();
        }
        throw error;
      }
    },
    onSuccess: (nextCart) => {
      if (isAuthenticated && !useLocalFallback) {
        queryClient.setQueryData(['cart'], nextCart);
        void queryClient.invalidateQueries({ queryKey: ['cart'] });
      }
    },
  });

  const removeMutation = useMutation({
    mutationFn: async ({
      itemId,
      productId,
    }: {
      itemId: number;
      productId: number;
    }) => {
      if (useLocalFallback) {
        removeGuestCartEntry(productId);
        return;
      }
      try {
        await removeCartItem(itemId);
      } catch (error) {
        if (isNotFoundApiError(error)) {
          removeGuestCartEntry(productId);
          return;
        }
        throw error;
      }
    },
    onSuccess: () => {
      if (isAuthenticated && !useLocalFallback) {
        void queryClient.invalidateQueries({ queryKey: ['cart'] });
      }
    },
  });

  const clearMutation = useMutation({
    mutationFn: async () => {
      if (useLocalFallback) {
        clearGuestCartEntries();
        return;
      }
      try {
        await clearCart();
      } catch (error) {
        if (isNotFoundApiError(error)) {
          clearGuestCartEntries();
          return;
        }
        throw error;
      }
    },
    onSuccess: () => {
      if (isAuthenticated && !useLocalFallback) {
        queryClient.setQueryData(['cart'], {
          items: [],
          total_items_count: 0,
          groups: [],
        });
        void queryClient.invalidateQueries({ queryKey: ['cart'] });
      }
    },
  });

  const cart: CartResponse =
    isAuthenticated && !useLocalFallback
      ? (serverCartQuery.data ?? { items: [], total_items_count: 0, groups: [] })
      : guestCart;

  return {
    cart,
    totalItemsCount: cart.total_items_count,
    isLoading: isAuthenticated && !useLocalFallback && serverCartQuery.isPending,
    isError: isAuthenticated && !useLocalFallback && serverCartQuery.isError,
    refetch: serverCartQuery.refetch,
    addToCart: (product: Product, quantity = 1) =>
      addMutation.mutateAsync({ product, quantity }),
    updateItemQuantity: (itemId: number, productId: number, quantity: number) =>
      updateMutation.mutateAsync({ itemId, productId, quantity }),
    removeItem: (itemId: number, productId: number) =>
      removeMutation.mutateAsync({ itemId, productId }),
    clearAll: () => clearMutation.mutateAsync(),
    isMutating:
      addMutation.isPending ||
      updateMutation.isPending ||
      removeMutation.isPending ||
      clearMutation.isPending,
  };
}
