import type {
  Currency,
  DecimalString,
  ISODateTimeString,
  JsonValue,
} from './common';

export type SubscriptionPackage = {
  id: number;
  name: string;
  description: string | null;
  price: DecimalString;
  currency: Currency;
  duration_days: number;
  is_active: boolean;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type CustomerSubscriptionStatus =
  | 'pending_review'
  | 'active'
  | 'rejected'
  | 'expired'
  | 'cancelled';

export type CustomerSubscription = {
  id: number;
  user_id: number;
  package_id: number;
  status: CustomerSubscriptionStatus;
  starts_at: ISODateTimeString | null;
  ends_at: ISODateTimeString | null;
  price_paid: DecimalString | null;
  currency: Currency;
  reviewed_by_id: number | null;
  review_note: string | null;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type PaymentProofStatus =
  | 'pending'
  | 'approved'
  | 'rejected';

export type PaymentProof = {
  id: number;
  subscription_id: number;
  file: string;
  status: PaymentProofStatus;
  reviewed_by_id: number | null;
  review_note: string | null;
  created_at: ISODateTimeString;
  reviewed_at: ISODateTimeString | null;
};

export type CoordinatorSession = {
  id: number;
  user_id: number;
  subscription_id: number;
  title: string | null;
  context: JsonValue | null;
  created_at: ISODateTimeString;
  updated_at: ISODateTimeString;
};

export type CoordinatorSenderType =
  | 'user'
  | 'assistant'
  | 'system';

export type CoordinatorMessageType = 'text';

export type CoordinatorMessage = {
  id: number;
  session_id: number;
  sender_type: CoordinatorSenderType;
  message: string;
  message_type: CoordinatorMessageType;
  metadata: JsonValue | null;
  created_at: ISODateTimeString;
};