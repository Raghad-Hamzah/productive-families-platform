import { z } from 'zod';

export const currencySchema = z.enum(['SAR', 'YER']);

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('صيغة البريد الإلكتروني غير صحيحة');

export const nonNegativePriceSchema = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/, 'السعر يجب أن يكون رقمًا عشريًا صحيحًا')
  .refine((value) => Number(value) >= 0, {
    message: 'السعر لا يمكن أن يكون سالبًا',
  });

export const safeHexColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'يجب أن يكون اللون بصيغة Hex آمنة مثل #FFFFFF');

export const productImageFileSchema = z
  .custom<File>((val) => typeof window !== 'undefined' && val instanceof File, {
    message: 'يجب اختيار ملف صحيح',
  })
  .refine(
    (file) => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type),
    'الصيغة المسموحة: JPG أو PNG أو WebP',
  )
  .refine(
    (file) => file.size <= 5 * 1024 * 1024,
    'حجم الصورة يجب ألا يتجاوز 5MB',
  );