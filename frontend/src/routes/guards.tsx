import { Navigate, Outlet, useLocation, useParams } from 'react-router-dom';
import type { AdminPermissionCode } from '../types/auth';
import { useAuth } from '../app/useAuth';

export function RequireAuth() {
  const { isAuthenticated } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <Outlet />;
}

export function RequireStoreAccess() {
  const { user } = useAuth();
  const { storeId } = useParams();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const requestedStoreId = storeId ? Number(storeId) : null;
  const ownsRequestedStore =
    requestedStoreId !== null && user.ownedStoreIds.includes(requestedStoreId);
  const worksAtRequestedStore =
    requestedStoreId !== null &&
    user.employeeStores.some((store) => store.storeId === requestedStoreId);

  const hasAnyStoreAccess =
    user.ownedStoreIds.length > 0 || user.employeeStores.length > 0;

  const hasAccess =
    requestedStoreId === null
      ? hasAnyStoreAccess
      : ownsRequestedStore || worksAtRequestedStore;

  if (!hasAccess) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}

type RequireAdminGateProps = {
  requiredPermission?: AdminPermissionCode;
};

export function RequireAdminGate({
  requiredPermission,
}: RequireAdminGateProps = {}) {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const hasPermission =
    user.isSuperuser ||
    (requiredPermission
      ? user.adminPermissions.includes(requiredPermission)
      : user.adminPermissions.length > 0);

  if (!hasPermission || !user.adminTwoFactorVerified) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
