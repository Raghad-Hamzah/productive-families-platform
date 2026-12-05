import { describe, expect, it } from 'vitest';
import {
  currencySchema,
  deliveryAddressSnapshotSchema,
  emailSchema,
  nonNegativePriceSchema,
  productImageFileSchema,
  safeHexColorSchema,
} from './commonSchemas';

describe('Common Zod schemas', () => {
  it('ينظف البريد الإلكتروني ويحوله إلى lowercase', () => {
    const result = emailSchema.parse('  TEST@EXAMPLE.COM  ');

    expect(result).toBe('test@example.com');
  });

  it('يقبل العملتين SAR وYER فقط', () => {
    expect(currencySchema.parse('SAR')).toBe('SAR');
    expect(currencySchema.parse('YER')).toBe('YER');
    expect(currencySchema.safeParse('USD').success).toBe(false);
  });

  it('يرفض السعر السالب', () => {
    expect(nonNegativePriceSchema.safeParse('-10').success).toBe(false);
  });

  it('يقبل لون Hex آمنًا', () => {
    expect(safeHexColorSchema.safeParse('#FFFFFF').success).toBe(true);
  });

  it('يرفض CSS أو JavaScript بدل لون Hex', () => {
    expect(safeHexColorSchema.safeParse('red').success).toBe(false);
    expect(
      safeHexColorSchema.safeParse('url(javascript:alert(1))').success,
    ).toBe(false);
  });

  it('يقبل صورة PNG بحجم مسموح', () => {
    const validImage = new File(['image-content'], 'product.png', {
      type: 'image/png',
    });

    expect(productImageFileSchema.safeParse(validImage).success).toBe(true);
  });

  it('يرفض ملفًا ليس صورة', () => {
    const invalidFile = new File(['text-content'], 'product.txt', {
      type: 'text/plain',
    });

    expect(productImageFileSchema.safeParse(invalidFile).success).toBe(false);
  });

  it('يرفض صورة يتجاوز حجمها 5MB', () => {
    const largeImage = new File(
      [new Uint8Array(5 * 1024 * 1024 + 1)],
      'large.png',
      { type: 'image/png' },
    );

    expect(productImageFileSchema.safeParse(largeImage).success).toBe(false);
  });

  it('يقبل نسخة عنوان التسليم المنظمة', () => {
    const address = {
      address_line: 'شارع الجامعة',
      district_id: 1,
      district_name: 'التحرير',
      governorate_id: 1,
      governorate_name: 'صنعاء',
      additional_details: 'بجوار السوق',
    };

    expect(deliveryAddressSnapshotSchema.safeParse(address).success).toBe(
      true,
    );
  });

  it('يرفض عنوان التسليم الناقص', () => {
    const incompleteAddress = {
      address_line: 'شارع الجامعة',
    };

    expect(
      deliveryAddressSnapshotSchema.safeParse(incompleteAddress).success,
    ).toBe(false);
  });
});
