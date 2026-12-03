import { describe, expect, it } from 'vitest';
import { formatPrice } from './formatPrice';

describe('formatPrice', () => {
  it('يعرض سعر SAR دون خلط العملة', () => {
    const result = formatPrice('125.5', 'SAR');

    expect(result).toContain('SAR');
    expect(result).not.toContain('YER');
  });

  it('يعرض سعر YER دون خلط العملة', () => {
    const result = formatPrice('125.5', 'YER');

    expect(result).toContain('YER');
    expect(result).not.toContain('SAR');
  });

  it('ينسق السعر إلى منزلتين عشريتين', () => {
    const result = formatPrice(125.5, 'SAR');

    expect(result).toMatch(/125[.,]50 SAR/);
  });

  it('يرفض النص الذي يحتوي أحرفًا بعد الرقم', () => {
    expect(() => formatPrice('125abc', 'SAR')).toThrow(
      'قيمة السعر غير صالحة',
    );
  });

  it('يرفض السعر السالب', () => {
    expect(() => formatPrice('-10', 'SAR')).toThrow(
      'قيمة السعر غير صالحة',
    );
  });

  it('يرفض أكثر من منزلتين عشريتين', () => {
    expect(() => formatPrice('10.999', 'SAR')).toThrow(
      'قيمة السعر غير صالحة',
    );
  });

  it('يرفض السعر غير الصالح', () => {
    expect(() => formatPrice('invalid', 'SAR')).toThrow(
      'قيمة السعر غير صالحة',
    );
  });
});
