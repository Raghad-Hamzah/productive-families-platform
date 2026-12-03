import { createContext } from 'react';

export type UserRole = 'customer' | 'store' | 'admin';

export interface SessionUser {
  id: string;
  name: string;
  role: UserRole;
}

export interface AuthContextValue {
  user: SessionUser | null;
  isAuthenticated: boolean;
  signIn: (user: SessionUser) => void;
  signOut: () => void;
}

export const AuthContext = createContext<AuthContextValue | undefined>(
  undefined,
);
