import { describe, expect, it } from 'vitest';
import {
  loginSchema,
  profileUpdateSchema,
  registerSchema,
} from './authSchemas';

describe('Auth Zod schemas', () => {
  it('يقبل بيانات تسجيل صحيحة وينظف البريد والاسم', () => {
    const parsed = registerSchema.parse({
      full_name: '  عذاري عصام  ',
      email: '  ATHARI@EXAMPLE.COM ',
      password: 'Password123!',
      confirm_password: 'Password123!',
      governorate_id: 1,
      district_id: 10,
    });

    expect(parsed.full_name).toBe('عذاري عصام');
    expect(parsed.email).toBe('athari@example.com');
    expect(parsed.district_id).toBe(10);
  });

  it('يرفض عدم تطابق كلمتي المرور أو كلمة مرور أقل من 8 أحرف', () => {
    const shortPassword = registerSchema.safeParse({
      full_name: 'عذاري عصام',
      email: 'athari@example.com',
      password: '123',
      confirm_password: '123',
      governorate_id: 1,
      district_id: 10,
    });
    expect(shortPassword.success).toBe(false);

    const mismatch = registerSchema.safeParse({
      full_name: 'عذاري عصام',
      email: 'athari@example.com',
      password: 'Password123!',
      confirm_password: 'Password999!',
      governorate_id: 1,
      district_id: 10,
    });
    expect(mismatch.success).toBe(false);
    if (!mismatch.success) {
      expect(mismatch.error.issues[0].path).toContain('confirm_password');
    }
  });

  it('يرفض التسجيل بدون اختيار المحافظة أو المديرية', () => {
    const missingDistrict = registerSchema.safeParse({
      full_name: 'عذاري عصام',
      email: 'athari@example.com',
      password: 'Password123!',
      confirm_password: 'Password123!',
      governorate_id: 1,
      district_id: 0,
    });

    expect(missingDistrict.success).toBe(false);
  });

  it('يتحقق من نموذج تسجيل الدخول وينظف البريد', () => {
    const valid = loginSchema.parse({
      email: '  USER@Example.COM ',
      password: 'secret',
    });
    expect(valid.email).toBe('user@example.com');

    const emptyPassword = loginSchema.safeParse({
      email: 'user@example.com',
      password: '',
    });
    expect(emptyPassword.success).toBe(false);
  });

  it('يتحقق من نموذج تعديل الملف الشخصي', () => {
    const valid = profileUpdateSchema.safeParse({
      full_name: 'عذاري محمد',
      governorate_id: 2,
      district_id: 15,
    });
    expect(valid.success).toBe(true);

    const shortName = profileUpdateSchema.safeParse({
      full_name: 'أب',
      governorate_id: 2,
      district_id: 15,
    });
    expect(shortName.success).toBe(false);
  });
});