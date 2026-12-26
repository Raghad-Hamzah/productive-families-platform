import { Navigate, Outlet, useLocation, useParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { LoadingState } from '../components/LoadingState';
import type { AdminPermissionCode } from '../types/auth';
import type { StoreEmployeePermission } from '../types/stores';

export function RequireAuth() {
  const { isAuthenticated, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return <LoadingState label="جارٍ التحقق من الجلسة..." />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
}

type RequireStoreAccessProps = {
  requiredEmployeePermission?: StoreEmployeePermission;
  requiredAnyEmployeePermission?: StoreEmployeePermission[];
};

export function RequireStoreAccess({
  requiredEmployeePermission,
  requiredAnyEmployeePermission,
}: RequireStoreAccessProps = {}) {
  const { user, isInitializing } = useAuth();
  const { storeId } = useParams();

  if (isInitializing) {
    return <LoadingState label="جارٍ التحقق من الجلسة..." />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const requestedStoreId = storeId ? Number(storeId) : null;
  const ownsRequestedStore =
    requestedStoreId !== null && user.ownedStoreIds.includes(requestedStoreId);
  const matchedEmployeeStore =
    requestedStoreId !== null
      ? user.employeeStores.find((store) => store.storeId === requestedStoreId)
      : undefined;
  const worksAtRequestedStore = Boolean(matchedEmployeeStore);

  const hasAnyStoreAccess =
    user.ownedStoreIds.length > 0 || user.employeeStores.length > 0;

  const hasBaseAccess =
    requestedStoreId === null
      ? hasAnyStoreAccess
      : ownsRequestedStore || worksAtRequestedStore;

  if (!hasBaseAccess) {
    return <Navigate to="/" replace />;
  }

  if (
    requiredEmployeePermission &&
    requestedStoreId !== null &&
    !ownsRequestedStore &&
    !matchedEmployeeStore?.permissions.includes(requiredEmployeePermission)
  ) {
    return <Navigate to={`/store/${requestedStoreId}`} replace />;
  }

  if (
    requiredAnyEmployeePermission &&
    requiredAnyEmployeePermission.length > 0 &&
    requestedStoreId !== null &&
    !ownsRequestedStore &&
    !requiredAnyEmployeePermission.some((perm) =>
      matchedEmployeeStore?.permissions.includes(perm),
    )
  ) {
    return <Navigate to={`/store/${requestedStoreId}`} replace />;
  }

  return <Outlet />;
}

type RequireAdminGateProps = {
  requiredPermission?: AdminPermissionCode;
};

export function RequireAdminGate({
  requiredPermission,
}: RequireAdminGateProps = {}) {
  const { user, isInitializing } = useAuth();

  if (isInitializing) {
    return <LoadingState label="جارٍ التحقق من الجلسة..." />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const hasPermission =
    user.isSuperuser ||
    (requiredPermission
      ? user.adminPermissions.includes(requiredPermission)
      : user.adminPermissions.length > 0);

  const isAdminVerified = Boolean(
    user.adminPasswordVerified || user.adminTwoFactorVerified,
  );

  if (!hasPermission || !isAdminVerified) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}