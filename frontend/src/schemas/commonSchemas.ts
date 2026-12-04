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
  .regex(
    /^#[0-9A-Fa-f]{6}$/,
    'يجب أن يكون اللون بصيغة Hex آمنة مثل #FFFFFF',
  );

export const verificationDocumentTypeSchema = z.enum([
  'identity',
  'license',
  'other',
]);

export const twoFactorChallengePurposeSchema = z.literal('admin_panel');

export const deliveryAddressSnapshotSchema = z.object({
  address_line: z.string().min(1),
  district_id: z.number().int().nonnegative(),
  district_name: z.string().min(1),
  governorate_id: z.number().int().nonnegative(),
  governorate_name: z.string().min(1),
  additional_details: z.string().optional(),
});

const supportedImageMimeTypes = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

const isSupportedImageFile = (value: unknown): value is File => {
  return (
    typeof File !== 'undefined' &&
    value instanceof File &&
    supportedImageMimeTypes.includes(
      value.type as (typeof supportedImageMimeTypes)[number],
    )
  );
};

export const productImageFileSchema = z
  .custom<File>(
    (value) => isSupportedImageFile(value),
    'الصيغة المسموحة: JPG أو PNG أو WebP',
  )
  .refine(
    (file) => file.size <= 5 * 1024 * 1024,
    'حجم الصورة يجب ألا يتجاوز 5MB',
  );