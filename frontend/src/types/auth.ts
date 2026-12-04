import type { ISODateTimeString } from './common';

export type User = {
  id: number;
  email: string;
  full_name: string;
  district_id: number;
  is_active: boolean;
  is_verified: boolean;
  last_login: ISODateTimeString | null;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type TwoFactorMethod = 'totp';

export type TwoFactorAuth = {
  id: number;
  user_id: number;
  method: TwoFactorMethod;
  secret: string | null;
  is_enabled: boolean;
  verified_at: ISODateTimeString | null;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type TwoFactorChallengePurpose = 'admin_panel';

export type TwoFactorChallenge = {
  id: number;
  user_id: number;
  purpose: TwoFactorChallengePurpose;
  code_hash: string;
  expires_at: ISODateTimeString;
  attempts: number;
  verified_at: ISODateTimeString | null;
  created_at: ISODateTimeString;
};

export type AdminPermissionCode =
  | 'manage_users'
  | 'manage_stores'
  | 'manage_verification_documents'
  | 'manage_products'
  | 'manage_comments'
  | 'manage_reports'
  | 'manage_subscriptions'
  | 'manage_campaigns'
  | 'view_platform_analytics';

export type SupervisorPermission = {
  id: number;
  user_id: number;
  permission_code: AdminPermissionCode;
  granted_by_id: number;
  is_active: boolean;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};