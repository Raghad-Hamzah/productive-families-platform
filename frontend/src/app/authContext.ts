import { createContext } from 'react';
import type { AdminPermissionCode } from '../types/auth';

export type EmployeeStoreAccess = {
  storeId: number;
  permissions: string[];
};

export type SessionUser = {
  id: number;
  name: string;
  isSuperuser: boolean;
  adminPermissions: AdminPermissionCode[];
  ownedStoreIds: number[];
  employeeStores: EmployeeStoreAccess[];
  adminTwoFactorVerified: boolean;
};

export type AuthContextValue = {
  user: SessionUser | null;
  isAuthenticated: boolean;
  signIn: (user: SessionUser) => void;
  signOut: () => void;
};

export const AuthContext = createContext<AuthContextValue | undefined>(
  undefined,
);
