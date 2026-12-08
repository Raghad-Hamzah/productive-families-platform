import { z } from 'zod';
import { emailSchema } from './commonSchemas';

export const ADMIN_PERMISSION_VALUES = [
  'manage_users',
  'manage_stores',
  'manage_verification_documents',
  'manage_products',
  'manage_comments',
  'manage_reports',
  'manage_subscriptions',
  'manage_campaigns',
  'view_platform_analytics',
] as const;

export const adminPermissionSchema = z.enum(ADMIN_PERMISSION_VALUES);

export const totpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'رمز التحقق الثنائي يجب أن يتكون من 6 أرقام');

export const adminTwoFactorVerifySchema = z.object({
  code: totpCodeSchema,
});

export const adminReviewDecisionSchema = z
  .object({
    status: z.enum(['approved', 'rejected', 'suspended'], {
      error: 'يرجى اختيار قرار المراجعة',
    }),
    review_note: z.string().trim().max(1000, 'ملاحظة المراجعة طويلة جدًا').optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status === 'rejected' && (!data.review_note || !data.review_note.trim())) {
      ctx.addIssue({
        code: 'custom',
        path: ['review_note'],
        message: 'ملاحظة المراجعة إجبارية عند الرفض',
      });
    }
  });

export const documentReviewDecisionSchema = z
  .object({
    status: z.enum(['approved', 'rejected'], {
      error: 'يرجى اختيار قرار المراجعة',
    }),
    review_note: z.string().trim().max(1000, 'ملاحظة المراجعة طويلة جدًا').optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status === 'rejected' && (!data.review_note || !data.review_note.trim())) {
      ctx.addIssue({
        code: 'custom',
        path: ['review_note'],
        message: 'ملاحظة المراجعة إجبارية عند رفض الوثيقة',
      });
    }
  });

export const grantSupervisorPermissionSchema = z.object({
  email: emailSchema,
  permission_code: adminPermissionSchema,
});

export type AdminReviewDecisionValues = z.infer<typeof adminReviewDecisionSchema>;
export type DocumentReviewDecisionValues = z.infer<
  typeof documentReviewDecisionSchema
>;
export type GrantSupervisorPermissionValues = z.infer<
  typeof grantSupervisorPermissionSchema
>;