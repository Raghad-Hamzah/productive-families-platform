import { createContext } from 'react';
import type { AuthMeProfile } from '../services/authService';
import type { AdminPermissionCode } from '../types/auth';

export type EmployeeStoreAccess = {
  storeId: number;
  storeName?: string;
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
  profile: AuthMeProfile | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  signIn: (user: SessionUser, profile?: AuthMeProfile | null) => void;
  setSessionProfile: (profile: AuthMeProfile) => void;
  refreshSession: () => Promise<AuthMeProfile | null>;
  markAdminTwoFactorVerified: () => void;
  signOut: () => void;
};

export const AuthContext = createContext<AuthContextValue | undefined>(
  undefined,
);