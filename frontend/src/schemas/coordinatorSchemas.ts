import { z } from 'zod';
import { currencySchema } from './commonSchemas';

export const coordinatorPlanSchema = z
  .object({
    occasion: z
      .string()
      .trim()
      .max(120, 'اسم المناسبة طويل جدًا.')
      .optional()
      .default(''),
    message: z
      .string()
      .trim()
      .max(1000, 'الوصف طويل جدًا.')
      .optional()
      .default(''),
    budget: z
      .string()
      .trim()
      .min(1, 'يرجى إدخال الميزانية.')
      .refine((value) => {
        const parsed = Number(value);
        return Number.isFinite(parsed) && parsed > 0;
      }, 'الميزانية يجب أن تكون رقمًا موجبًا أكبر من صفر.'),
    currency: currencySchema,
    governorate_id: z.number().int().positive().optional(),
    district_id: z.number().int().positive().optional(),
    preferences: z.array(z.string().trim().min(1)).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.occasion && !data.message) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['occasion'],
        message: 'يرجى اختيار مناسبة أو كتابة وصف لمناسبتك.',
      });
    }
  });

export type CoordinatorPlanFormValues = z.infer<typeof coordinatorPlanSchema>;
