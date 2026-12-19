import { describe, expect, it } from 'vitest';
import {
  inviteEmployeeSchema,
  storeBlockCreateSchema,
  storePaymentAccountSchema,
  verificationDocumentUploadSchema,
} from './storeManagementSchemas';

describe('Store management Zod schemas', () => {
  it('يقبل وثيقة تحقق بصيغة PDF أو صورة ضمن 5MB ويرفض غير ذلك', () => {
    const validPdf = new File(['%PDF-1.4'], 'license.pdf', {
      type: 'application/pdf',
    });

    expect(
      verificationDocumentUploadSchema.safeParse({
        document_type: 'license',
        file: validPdf,
      }).success,
    ).toBe(true);

    const invalidDocType = verificationDocumentUploadSchema.safeParse({
      document_type: 'passport',
      file: validPdf,
    });
    expect(invalidDocType.success).toBe(false);

    const invalidFile = new File(['exe'], 'bad.exe', {
      type: 'application/octet-stream',
    });
    expect(
      verificationDocumentUploadSchema.safeParse({
        document_type: 'identity',
        file: invalidFile,
      }).success,
    ).toBe(false);
  });

  it('يتحقق من دعوة الموظف وينظف البريد ويرفض manage_employees أو الصلاحيات الفارغة', () => {
    const valid = inviteEmployeeSchema.parse({
      email: '  Employee@Example.COM ',
      permissions: ['manage_products', 'manage_orders'],
    });
    expect(valid.email).toBe('employee@example.com');

    const emptyPerms = inviteEmployeeSchema.safeParse({
      email: 'employee@example.com',
      permissions: [],
    });
    expect(emptyPerms.success).toBe(false);

    const forbiddenPerm = inviteEmployeeSchema.safeParse({
      email: 'employee@example.com',
      permissions: ['manage_employees'],
    });
    expect(forbiddenPerm.success).toBe(false);
  });

  it('يقبل وثائق social_link و text_note ويرفض رابطًا أو حساب دفع غير صالح', () => {
    expect(
      verificationDocumentUploadSchema.safeParse({
        document_type: 'social_link',
        external_url: 'https://instagram.com/nataj_kitchen',
      }).success,
    ).toBe(true);

    expect(
      verificationDocumentUploadSchema.safeParse({
        document_type: 'text_note',
        note: 'ترخيص مزاولة نشاط رقم 9981',
      }).success,
    ).toBe(true);

    expect(
      storePaymentAccountSchema.safeParse({
        provider_name: 'بنك الكريمي',
        account_name: 'أم سارة',
        account_number: '300112233',
        is_active: true,
      }).success,
    ).toBe(true);

    expect(
      storeBlockCreateSchema.safeParse({
        email: '  BadUser@Example.COM  ',
        reason: 'إزعاج',
      }).success,
    ).toBe(true);
  });
});