import { z } from 'zod';
import { emailSchema } from './commonSchemas';

const fullNameSchema = z
  .string()
  .trim()
  .min(3, 'الاسم الكامل يجب أن لا يقل عن 3 أحرف')
  .max(255, 'الاسم الكامل طويل جدًا');

const governorateIdSchema = z
  .number({ error: 'يرجى اختيار المحافظة' })
  .int('معرّف المحافظة غير صالح')
  .positive('يرجى اختيار المحافظة');

const districtIdSchema = z
  .number({ error: 'يرجى اختيار المديرية' })
  .int('معرّف المديرية غير صالح')
  .positive('يرجى اختيار المديرية');

export const registerSchema = z
  .object({
    full_name: fullNameSchema,
    email: emailSchema,
    password: z
      .string()
      .min(8, 'كلمة المرور يجب أن لا تقل عن 8 أحرف')
      .max(128, 'كلمة المرور طويلة جدًا'),
    confirm_password: z.string().min(1, 'يرجى تأكيد كلمة المرور'),
    governorate_id: governorateIdSchema,
    district_id: districtIdSchema,
  })
  .refine((data) => data.password === data.confirm_password, {
    message: 'كلمتا المرور غير متطابقتين',
    path: ['confirm_password'],
  });

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'يرجى إدخال كلمة المرور'),
});

export const profileUpdateSchema = z.object({
  full_name: fullNameSchema,
  governorate_id: governorateIdSchema,
  district_id: districtIdSchema,
});

export type RegisterFormValues = z.infer<typeof registerSchema>;
export type LoginFormValues = z.infer<typeof loginSchema>;
export type ProfileUpdateFormValues = z.infer<typeof profileUpdateSchema>;