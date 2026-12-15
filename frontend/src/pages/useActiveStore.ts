import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { getMyStores, getStoreById } from '../services/storesService';

export function useActiveStore() {
  const { user } = useAuth();
  const { storeId } = useParams<{ storeId?: string }>();

  const parsedParamId = storeId ? Number(storeId) : NaN;
  const fallbackStoreId =
    user?.ownedStoreIds[0] ?? user?.employeeStores[0]?.storeId ?? null;

  const myStoresQuery = useQuery({
    queryKey: ['stores', 'my'],
    queryFn: getMyStores,
    enabled: Boolean(user),
  });

  const activeStoreId =
    Number.isInteger(parsedParamId) && parsedParamId > 0
      ? parsedParamId
      : (fallbackStoreId ?? myStoresQuery.data?.[0]?.id ?? null);

  const storeQuery = useQuery({
    queryKey: ['stores', 'detail', activeStoreId],
    queryFn: () => getStoreById(activeStoreId!),
    enabled: Boolean(activeStoreId),
  });

  const isOwner = Boolean(
    activeStoreId &&
      user &&
      (user.ownedStoreIds.includes(activeStoreId) ||
        storeQuery.data?.owner_id === user.id),
  );

  const employeeAccess = activeStoreId
    ? user?.employeeStores.find((entry) => entry.storeId === activeStoreId)
    : undefined;

  return {
    activeStoreId,
    myStoresQuery,
    storeQuery,
    isOwner,
    employeeAccess,
  };
}
