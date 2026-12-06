import { z } from 'zod';
import { productImageFileSchema } from './commonSchemas';

export const storeNameSchema = z
  .string()
  .trim()
  .min(2, 'اسم المتجر يجب أن لا يقل عن حرفين')
  .max(255, 'اسم المتجر طويل جدًا');

export const storeFormSchema = z.object({
  name: storeNameSchema,
  description: z
    .string()
    .trim()
    .max(2000, 'وصف المتجر طويل جدًا')
    .optional()
    .default(''),
  governorate_id: z
    .number({ error: 'يرجى اختيار المحافظة' })
    .int('معرّف المحافظة غير صالح')
    .positive('يرجى اختيار المحافظة'),
  district_id: z
    .number({ error: 'يرجى اختيار المديرية' })
    .int('معرّف المديرية غير صالح')
    .positive('يرجى اختيار المديرية'),
  address: z
    .string()
    .trim()
    .max(500, 'العنوان طويل جدًا')
    .optional()
    .default(''),
  logo: productImageFileSchema.optional().nullable(),
  cover_image: productImageFileSchema.optional().nullable(),
});

export type StoreFormValues = z.infer<typeof storeFormSchema>;