import { describe, expect, it } from 'vitest';
import {
  currencySchema,
  emailSchema,
  nonNegativePriceSchema,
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

  it('يقبل لون Hex سداسيًا آمنًا', () => {
    expect(safeHexColorSchema.safeParse('#FFFFFF').success).toBe(true);
  });

  it('يرفض CSS أو JavaScript بدل لون Hex', () => {
    expect(safeHexColorSchema.safeParse('red').success).toBe(false);

    expect(
      safeHexColorSchema.safeParse('url(javascript:alert(1))').success,
    ).toBe(false);
  });
});
