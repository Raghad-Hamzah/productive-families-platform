import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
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

export function useCart() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const [guestCart, setGuestCart] = useState<CartResponse>(() =>
    buildGuestCartResponse(),
  );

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

  const addMutation = useMutation({
    mutationFn: async ({
      product,
      quantity = 1,
    }: {
      product: Product;
      quantity?: number;
    }) => {
      if (!isAuthenticated) {
        addGuestCartEntry(product, quantity);
        return buildGuestCartResponse();
      }
      return addCartItem(product.id, quantity);
    },
    onSuccess: (nextCart) => {
      if (isAuthenticated) {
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
      if (!isAuthenticated) {
        updateGuestCartEntry(productId, quantity);
        return buildGuestCartResponse();
      }
      return updateCartItem(itemId, quantity);
    },
    onSuccess: (nextCart) => {
      if (isAuthenticated) {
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
      if (!isAuthenticated) {
        removeGuestCartEntry(productId);
        return;
      }
      await removeCartItem(itemId);
    },
    onSuccess: () => {
      if (isAuthenticated) {
        void queryClient.invalidateQueries({ queryKey: ['cart'] });
      }
    },
  });

  const clearMutation = useMutation({
    mutationFn: async () => {
      if (!isAuthenticated) {
        clearGuestCartEntries();
        return;
      }
      await clearCart();
    },
    onSuccess: () => {
      if (isAuthenticated) {
        queryClient.setQueryData(['cart'], {
          items: [],
          total_items_count: 0,
          groups: [],
        });
        void queryClient.invalidateQueries({ queryKey: ['cart'] });
      }
    },
  });

  const cart: CartResponse = isAuthenticated
    ? (serverCartQuery.data ?? { items: [], total_items_count: 0, groups: [] })
    : guestCart;

  return {
    cart,
    totalItemsCount: cart.total_items_count,
    isLoading: isAuthenticated && serverCartQuery.isPending,
    isError: isAuthenticated && serverCartQuery.isError,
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
