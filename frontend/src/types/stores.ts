import type { ISODateTimeString, JsonValue } from './common';

export type StoreStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'suspended';

export type Store = {
  id: number;
  owner_id: number;
  name: string;
  username?: string | null;
  description: string | null;
  logo: string | null;
  cover_image: string | null;
  district_id: number;
  address: string | null;
  latitude?: string | null;
  longitude?: string | null;
  show_on_map?: boolean;
  share_path?: string;
  is_verified_store?: boolean;
  has_bank_transfer?: boolean;
  accepted_payment_methods?: string[];
  status: StoreStatus;
  is_active: boolean;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type StorePaymentAccount = {
  id: number;
  store_id: number;
  provider_name: string;
  account_name: string;
  account_number: string;
  is_active: boolean;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type StoreBlockedUser = {
  id: number;
  store_id: number;
  user_id: number;
  user_email?: string;
  user_name?: string;
  blocked_by_id: number;
  reason: string;
  created_at: ISODateTimeString;
};

export type StoreFollower = {
  id: number;
  store_id: number;
  user_id: number;
  user_email?: string;
  user_name?: string;
  created_at: ISODateTimeString;
};

export type VerificationDocumentType =
  | 'identity'
  | 'license'
  | 'social_link'
  | 'text_note'
  | 'other';

export type VerificationDocumentStatus =
  | 'pending'
  | 'approved'
  | 'rejected';

export type VerificationDocument = {
  id: number;
  store_id: number;
  document_type: VerificationDocumentType;
  file: string | null;
  external_url?: string;
  note?: string;
  status: VerificationDocumentStatus;
  reviewed_by_id: number | null;
  review_note: string | null;
  created_at: ISODateTimeString;
  reviewed_at: ISODateTimeString | null;
};

export type StoreEmployeeStatus =
  | 'pending'
  | 'active'
  | 'suspended'
  | 'ended'
  | 'rejected';

export type StoreEmployeePermission =
  | 'manage_products'
  | 'manage_orders'
  | 'reply_to_conversations'
  | 'view_notifications'
  | 'view_analytics'
  | 'manage_campaign_products';

export type StoreEmployee = {
  id: number;
  user_id: number;
  store_id: number;
  employment_status: StoreEmployeeStatus;
  permissions: StoreEmployeePermission[];
  invited_by_id: number | null;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type StoreEmployeePermissionsValue =
  | StoreEmployeePermission
  | JsonValue;
