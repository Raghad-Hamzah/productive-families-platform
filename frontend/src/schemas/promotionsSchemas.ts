import { z } from 'zod';
import {
  currencySchema,
  nonNegativePriceSchema,
  productImageFileSchema,
  safeHexColorSchema,
} from './commonSchemas';

export const offerFormSchema = z
  .object({
    product_id: z
      .number({ error: 'يجب اختيار منتج من المتجر.' })
      .int()
      .positive('يجب اختيار منتج من المتجر.'),
    title: z
      .string()
      .trim()
      .min(2, 'عنوان العرض مطلوب.')
      .max(255, 'عنوان العرض طويل جدًا.'),
    description: z.string().trim().max(2000).optional().default(''),
    original_price: nonNegativePriceSchema,
    discount_price: nonNegativePriceSchema,
    currency: currencySchema,
    quantity_limit: z
      .number()
      .int('كمية العرض يجب أن تكون رقمًا صحيحًا.')
      .min(1, 'كمية العرض يجب أن تكون 1 على الأقل.')
      .nullable()
      .optional(),
    starts_at: z.string().min(1, 'تاريخ بداية العرض مطلوب.'),
    ends_at: z.string().min(1, 'تاريخ نهاية العرض مطلوب.'),
    status: z.enum(['draft', 'active', 'expired', 'cancelled']).default('active'),
  })
  .superRefine((data, ctx) => {
    if (Number(data.discount_price) >= Number(data.original_price)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['discount_price'],
        message: 'سعر العرض المخفض يجب أن يكون أقل من السعر الأصلي.',
      });
    }

    const startMs = Date.parse(data.starts_at);
    const endMs = Date.parse(data.ends_at);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || startMs >= endMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ends_at'],
        message: 'تاريخ نهاية العرض يجب أن يكون بعد تاريخ البداية.',
      });
    }
  });

export const campaignFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'اسم الحملة مطلوب.')
      .max(255, 'اسم الحملة طويل جدًا.'),
    description: z.string().trim().max(2000).optional().default(''),
    starts_at: z.string().min(1, 'تاريخ البداية مطلوب.'),
    ends_at: z.string().min(1, 'تاريخ النهاية مطلوب.'),
    primary_color: safeHexColorSchema,
    secondary_color: safeHexColorSchema,
    card_color: safeHexColorSchema,
    text_color: safeHexColorSchema,
    status: z
      .enum(['draft', 'scheduled', 'active', 'ended', 'cancelled'])
      .default('draft'),
    page_banner_image: productImageFileSchema.optional().nullable(),
    home_banner_image: productImageFileSchema.optional().nullable(),
  })
  .superRefine((data, ctx) => {
    const startMs = Date.parse(data.starts_at);
    const endMs = Date.parse(data.ends_at);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || startMs >= endMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ends_at'],
        message: 'تاريخ نهاية الحملة يجب أن يكون بعد تاريخ البداية.',
      });
    }
  });
