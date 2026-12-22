import { STORE_EMPLOYEE_PERMISSION_VALUES } from '../schemas/storeManagementSchemas';
import type {
  StoreEmployeePermission,
  StoreEmployeeStatus,
  StoreStatus,
  VerificationDocumentStatus,
  VerificationDocumentType,
} from '../types/stores';

export const STORE_STATUS_LABELS: Record<StoreStatus, string> = {
  pending: 'قيد المراجعة',
  approved: 'معتمد',
  rejected: 'مرفوض',
  suspended: 'موقوف',
};

export const DOC_TYPE_LABELS: Record<VerificationDocumentType, string> = {
  identity: 'بطاقة الهوية الوطنية',
  license: 'رخصة / تصريح مزاولة النشاط',
  other: 'وثيقة تحقق أخرى',
  social_link: 'رابط حساب تواصل اجتماعي',
  text_note: 'مذكرة / تعريف نصي',
};

export const DOC_STATUS_LABELS: Record<VerificationDocumentStatus, string> = {
  approved: 'تم التحقق',
  pending: 'قيد المراجعة',
  rejected: 'مرفوض',
};

export const EMPLOYEE_STATUS_LABELS: Record<StoreEmployeeStatus, string> = {
  pending: 'دعوة معلقة',
  active: 'مقبول',
  suspended: 'موقوف',
  ended: 'منتهي العمل',
  rejected: 'مرفوضة',
};

export const EMPLOYEE_PERMISSION_LABELS: Record<StoreEmployeePermission, string> = {
  manage_products: 'إدارة المنتجات',
  manage_orders: 'إدارة الطلبات',
  reply_to_conversations: 'الرد على المحادثات',
  view_notifications: 'عرض الإشعارات',
  view_analytics: 'عرض التحليلات',
  manage_campaign_products: 'إدارة منتجات الحملات',
};

export const APPROVED_EMPLOYEE_PERMISSIONS = STORE_EMPLOYEE_PERMISSION_VALUES;
