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
  description: string | null;
  logo: string | null;
  cover_image: string | null;
  district_id: number;
  address: string | null;
  status: StoreStatus;
  is_active: boolean;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type VerificationDocumentType =
  | 'identity'
  | 'license'
  | 'other';

export type VerificationDocumentStatus =
  | 'pending'
  | 'approved'
  | 'rejected';

export type VerificationDocument = {
  id: number;
  store_id: number;
  document_type: VerificationDocumentType;
  file: string;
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