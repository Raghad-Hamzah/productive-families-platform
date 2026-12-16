import { describe, expect, it } from 'vitest';
import {
  adminReviewDecisionSchema,
  adminTwoFactorVerifySchema,
  documentReviewDecisionSchema,
  grantSupervisorPermissionSchema,
} from './adminSchemas';

describe('Admin & 2FA Zod schemas', () => {
  it('يتحقق من رمز TOTP المكون من 6 أرقام فقط', () => {
    expect(adminTwoFactorVerifySchema.safeParse({ code: '123456' }).success).toBe(true);
    expect(adminTwoFactorVerifySchema.safeParse({ code: '12345' }).success).toBe(false);
    expect(adminTwoFactorVerifySchema.safeParse({ code: '12ab56' }).success).toBe(false);
  });

  it('يجبر وجود review_note عند رفض متجر أو وثيقة تحقق', () => {
    expect(
      adminReviewDecisionSchema.safeParse({ status: 'approved' }).success,
    ).toBe(true);

    expect(
      adminReviewDecisionSchema.safeParse({
        status: 'rejected',
        review_note: '   ',
      }).success,
    ).toBe(false);

    expect(
      documentReviewDecisionSchema.safeParse({
        status: 'rejected',
        review_note: 'صورة الهوية غير واضحة',
      }).success,
    ).toBe(true);
  });

  it('يتحقق من بيانات منح صلاحية مشرف ضمن الصلاحيات المعتمدة فقط', () => {
    const valid = grantSupervisorPermissionSchema.parse({
      email: ' Supervisor@Example.COM ',
      permission_code: 'manage_stores',
    });
    expect(valid.email).toBe('supervisor@example.com');

    expect(
      grantSupervisorPermissionSchema.safeParse({
        email: 'supervisor@example.com',
        permission_code: 'unknown_permission',
      }).success,
    ).toBe(false);
  });
});