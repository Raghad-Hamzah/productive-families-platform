import { z } from 'zod';
import {
  currencySchema,
  nonNegativePriceSchema,
  productImageFileSchema,
} from './commonSchemas';

export const productAvailabilityStatusSchema = z.enum([
  'draft',
  'active',
  'out_of_stock',
  'archived',
]);

export const productPaymentOptionsSchema = z.enum([
  'cash_on_delivery',
  'bank_transfer',
  'both',
]);

export const categoryFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'اسم التصنيف مطلوب.')
    .max(255, 'اسم التصنيف طويل جدًا.'),
  description: z.string().trim().max(2000, 'الوصف طويل جدًا.').optional(),
  is_active: z.boolean().default(true),
});

export const productFormSchema = z.object({
  store_id: z.number().int().min(1, 'المتجر مطلوب.'),
  category_id: z.number().int().min(1, 'يجب اختيار التصنيف.'),
  name: z
    .string()
    .trim()
    .min(1, 'اسم المنتج مطلوب.')
    .max(255, 'اسم المنتج طويل جدًا.'),
  description: z.string().trim().max(5000, 'الوصف طويل جدًا.').default(''),
  price: nonNegativePriceSchema,
  currency: currencySchema,
  quantity: z
    .number({
      error: 'الكمية الاسترشادية يجب أن تكون رقمًا صحيحًا.',
    })
    .int('الكمية يجب أن تكون رقمًا صحيحًا.')
    .min(0, 'الكمية لا يمكن أن تكون سالبة.'),
  availability_status: productAvailabilityStatusSchema,
  is_active: z.boolean().default(true),
  payment_options: productPaymentOptionsSchema.default('cash_on_delivery'),
});

const optionalPriceBoundarySchema = z
  .string()
  .trim()
  .optional()
  .refine(
    (val) => !val || /^\d+(\.\d{1,2})?$/.test(val),
    'القيمة السعرية غير صالحة.',
  );

export const productSearchFilterSchema = z
  .object({
    q: z.string().trim().optional(),
    category_id: z.number().int().positive().optional(),
    governorate_id: z.number().int().positive().optional(),
    district_id: z.number().int().positive().optional(),
    currency: currencySchema.optional(),
    min_price: optionalPriceBoundarySchema,
    max_price: optionalPriceBoundarySchema,
  })
  .superRefine((data, ctx) => {
    const hasMin = Boolean(data.min_price && data.min_price.length > 0);
    const hasMax = Boolean(data.max_price && data.max_price.length > 0);

    if ((hasMin || hasMax) && !data.currency) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['currency'],
        message: 'يجب اختيار العملة (SAR أو YER) قبل تحديد نطاق السعر.',
      });
    }

    if (hasMin && hasMax && Number(data.min_price) > Number(data.max_price)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['min_price'],
        message: 'الحد الأدنى للسعر يجب أن يكون أقل من أو يساوي الحد الأعلى.',
      });
    }
  });

export const imageSearchSchema = z.object({
  image: productImageFileSchema,
  score_threshold: z
    .number()
    .min(0, 'نسبة التطابق بين 0 و 1.')
    .max(1, 'نسبة التطابق بين 0 و 1.')
    .optional(),
});

export const productImageUploadSchema = z.object({
  image: productImageFileSchema,
  is_primary: z.boolean().default(false),
  alt_text: z.string().trim().max(255).default(''),
  display_order: z.number().int().min(0).default(0),
});
