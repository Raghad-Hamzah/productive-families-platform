import type { ISODateTimeString, JsonValue } from './common';

export type NotificationType =
  | 'order_status_changed'
  | 'new_message'
  | 'subscription_approved'
  | 'subscription_rejected'
  | 'store_approved'
  | 'store_rejected'
  | 'new_offer'
  | 'campaign_update'
  | 'campaign_started'
  | 'campaign_ended'
  | 'product_comment'
  | 'report_update'
  | 'admin_notice';

export type Notification = {
  id: number;
  recipient_id: number;
  notification_type: NotificationType;
  title: string;
  body: string;
  related_object_type: string | null;
  related_object_id: number | null;
  is_read: boolean;
  read_at: ISODateTimeString | null;
  created_at: ISODateTimeString;
};

export type AuditAction =
  | 'create_supervisor'
  | 'update_supervisor_permissions'
  | 'enable_supervisor_permission'
  | 'disable_supervisor_permission'
  | 'suspend_user'
  | 'approve_store'
  | 'reject_store'
  | 'approve_verification_document'
  | 'reject_verification_document'
  | 'approve_subscription'
  | 'reject_subscription'
  | 'delete_product_comment'
  | 'remove_product_from_campaign'
  | 'change_order_status'
  | 'approve_payment_proof'
  | 'reject_payment_proof'
  | 'update_campaign';

export type AuditLog = {
  id: number;
  actor_id: number | null;
  action: string;
  target_type: string;
  target_id: number | null;
  metadata: JsonValue | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: ISODateTimeString;
};