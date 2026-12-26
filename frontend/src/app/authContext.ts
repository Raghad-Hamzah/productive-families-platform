import { createContext } from 'react';
import type { AuthMeProfile } from '../services/authService';
import type { AdminPermissionCode } from '../types/auth';
import type { StoreEmployeeStatus } from '../types/stores';

export type EmployeeStoreAccess = {
  storeId: number;
  storeName?: string;
  employmentStatus?: StoreEmployeeStatus;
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
  adminPasswordVerified?: boolean;
  hasAdminPassword?: boolean;
  mustChangeAdminPassword?: boolean;
};

export type AuthContextValue = {
  user: SessionUser | null;
  profile: AuthMeProfile | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  signIn: (user: SessionUser, profile?: AuthMeProfile | null) => void;
  setSessionProfile: (profile: AuthMeProfile) => void;
  refreshSession: () => Promise<AuthMeProfile | null>;
  markAdminTwoFactorVerified: () => void;
  markAdminPasswordVerified: (mustChange?: boolean) => void;
  signOut: () => void;
};

export const AuthContext = createContext<AuthContextValue | undefined>(
  undefined,
);