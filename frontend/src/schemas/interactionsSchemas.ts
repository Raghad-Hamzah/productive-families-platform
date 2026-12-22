import { z } from 'zod';

export const PRODUCT_REPORT_REASONS = [
  'inappropriate_content',
  'wrong_information',
  'fake_product',
  'offensive_comment',
  'abusive_behavior',
  'other',
] as const;

export const productCommentCreateSchema = z.object({
  comment: z
    .string()
    .trim()
    .min(1, 'يرجى كتابة نص التعليق قبل الإرسال.')
    .max(2000, 'التعليق طويل جدًا (الحد الأقصى 2000 حرف).'),
});

export const productReportCreateSchema = z
  .object({
    product_id: z.number().int().positive().nullable().optional(),
    comment_id: z.number().int().positive().nullable().optional(),
    reason: z.enum(PRODUCT_REPORT_REASONS, {
      error: 'يرجى اختيار سبب البلاغ.',
    }),
    description: z.string().trim().max(2000, 'التفاصيل طويلة جدًا.').optional(),
  })
  .refine(
    (data) => Boolean(data.product_id || data.comment_id),
    'يجب تحديد المنتج أو التعليق المراد الإبلاغ عنه.',
  );

export const adminReportReviewSchema = z
  .object({
    status: z.enum(['under_review', 'resolved', 'rejected']),
    review_note: z.string().trim().max(2000).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status === 'rejected' && !data.review_note?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['review_note'],
        message: 'ملاحظة المراجعة إجبارية عند رفض البلاغ.',
      });
    }
  });
