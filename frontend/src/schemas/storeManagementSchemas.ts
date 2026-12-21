import { z } from 'zod';
import { emailSchema } from './commonSchemas';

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

export const verificationDocumentUploadSchema = z
  .object({
    document_type: z.enum([
      'identity',
      'license',
      'social_link',
      'text_note',
      'other',
    ]),
    file: z
      .custom<File>(
        (value) => isSupportedDocumentFile(value),
        'الصيغة المسموحة للوثيقة: PDF أو JPG أو PNG أو WebP',
      )
      .refine(
        (file) => file.size <= 5 * 1024 * 1024,
        'حجم الوثيقة يجب ألا يتجاوز 5MB',
      )
      .nullable()
      .optional(),
    external_url: z.string().trim().optional().default(''),
    note: z.string().trim().max(2000).optional().default(''),
  })
  .superRefine((data, ctx) => {
    const hasFile = Boolean(data.file);
    const hasUrl = Boolean(data.external_url);
    const hasNote = Boolean(data.note);

    if (!hasFile && !hasUrl && !hasNote) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['file'],
        message: 'يجب إرفاق ملف أو إدخال رابط تواصل أو ملاحظة نصية.',
      });
    }

    if (hasUrl) {
      try {
        new URL(data.external_url);
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['external_url'],
          message: 'صيغة الرابط الخارجي غير صالحة (مثال: https://...).',
        });
      }
    }

    if (data.document_type === 'social_link' && !hasUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['external_url'],
        message: 'يجب إدخال الرابط عند اختيار نوع رابط تواصل.',
      });
    }

    if (data.document_type === 'text_note' && !hasNote) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['note'],
        message: 'يجب إدخال نص الملاحظة عند اختيار نوع ملاحظة نصية.',
      });
    }
  });

export const inviteEmployeeSchema = z.object({
  email: emailSchema,
  permissions: z
    .array(storeEmployeePermissionSchema)
    .min(1, 'يرجى اختيار صلاحية واحدة على الأقل للموظف'),
});

export const storePaymentAccountSchema = z.object({
  provider_name: z.string().trim().min(2, 'اسم البنك أو المحفظة مطلوب.').max(100),
  account_name: z.string().trim().min(2, 'اسم المستفيد مطلوب.').max(255),
  account_number: z.string().trim().min(3, 'رقم الحساب مطلوب.').max(100),
  is_active: z.boolean().default(true),
});

export const storeBlockCreateSchema = z.object({
  email: emailSchema,
  reason: z.string().trim().max(500).optional().default(''),
});

export type VerificationDocumentUploadValues = z.infer<
  typeof verificationDocumentUploadSchema
>;
export type InviteEmployeeValues = z.infer<typeof inviteEmployeeSchema>;
