import { z } from 'zod';
import { emailSchema, verificationDocumentTypeSchema } from './commonSchemas';

export const STORE_EMPLOYEE_PERMISSION_VALUES = [
  'manage_products',
  'manage_orders',
  'reply_to_conversations',
  'view_notifications',
  'view_analytics',
  'manage_campaign_products',
] as const;

export const storeEmployeePermissionSchema = z.enum(
  STORE_EMPLOYEE_PERMISSION_VALUES,
);

const supportedDocumentMimeTypes = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

const isSupportedDocumentFile = (value: unknown): value is File => {
  return (
    typeof File !== 'undefined' &&
    value instanceof File &&
    supportedDocumentMimeTypes.includes(
      value.type as (typeof supportedDocumentMimeTypes)[number],
    )
  );
};

export const verificationDocumentUploadSchema = z.object({
  document_type: verificationDocumentTypeSchema,
  file: z
    .custom<File>(
      (value) => isSupportedDocumentFile(value),
      'الصيغة المسموحة للوثيقة: PDF أو JPG أو PNG أو WebP',
    )
    .refine(
      (file) => file.size <= 5 * 1024 * 1024,
      'حجم الوثيقة يجب ألا يتجاوز 5MB',
    ),
});

export const inviteEmployeeSchema = z.object({
  email: emailSchema,
  permissions: z
    .array(storeEmployeePermissionSchema)
    .min(1, 'يرجى اختيار صلاحية واحدة على الأقل للموظف'),
});

export type VerificationDocumentUploadValues = z.infer<
  typeof verificationDocumentUploadSchema
>;
export type InviteEmployeeValues = z.infer<typeof inviteEmployeeSchema>;