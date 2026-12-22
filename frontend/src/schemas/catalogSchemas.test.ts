import { describe, expect, it } from 'vitest';
import {
  categoryFormSchema,
  imageSearchSchema,
  productFormSchema,
  productSearchFilterSchema,
} from './catalogSchemas';

describe('catalogSchemas (v0.3)', () => {
  it('يرفض تحديد نطاق السعر دون اختيار العملة أو عند تجاوز الحد الأدنى للحد الأعلى', () => {
    const withoutCurrency = productSearchFilterSchema.safeParse({
      min_price: '100',
    });
    expect(withoutCurrency.success).toBe(false);

    const invalidBounds = productSearchFilterSchema.safeParse({
      currency: 'SAR',
      min_price: '200',
      max_price: '50',
    });
    expect(invalidBounds.success).toBe(false);

    const valid = productSearchFilterSchema.safeParse({
      currency: 'YER',
      min_price: '500',
      max_price: '3000',
    });
    expect(valid.success).toBe(true);
  });

  it('يتحقق من صيغة وحجم الصورة في البحث بالصورة (حتى 5MB)', () => {
    const badMime = imageSearchSchema.safeParse({
      image: new File(['pdf'], 'doc.pdf', { type: 'application/pdf' }),
    });
    expect(badMime.success).toBe(false);

    const tooLarge = new File(
      [new Uint8Array(5 * 1024 * 1024 + 10)],
      'huge.jpg',
      { type: 'image/jpeg' },
    );
    expect(imageSearchSchema.safeParse({ image: tooLarge }).success).toBe(false);

    const validImg = new File(['ok'], 'sample.webp', { type: 'image/webp' });
    expect(
      imageSearchSchema.safeParse({ image: validImg, score_threshold: 0.7 }).success,
    ).toBe(true);
  });

  it('يتحقق من بيانات إنشاء وتعديل المنتج والتصنيف', () => {
    expect(
      categoryFormSchema.safeParse({ name: 'حلويات ومخبوزات' }).success,
    ).toBe(true);
    expect(categoryFormSchema.safeParse({ name: '   ' }).success).toBe(false);

    const validProduct = productFormSchema.safeParse({
      store_id: 1,
      category_id: 2,
      name: 'عسل سدر',
      description: 'عسل بلدي صافي',
      price: '120.50',
      currency: 'SAR',
      quantity: 10,
      availability_status: 'active',
      payment_options: 'cash_on_delivery',
    });
    expect(validProduct.success).toBe(true);

    const negativeQty = productFormSchema.safeParse({
      store_id: 1,
      category_id: 2,
      name: 'عسل سدر',
      price: '120',
      currency: 'SAR',
      quantity: -1,
      availability_status: 'active',
    });
    expect(negativeQty.success).toBe(false);
  });
});
