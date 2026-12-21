import { describe, expect, it } from 'vitest';
import { campaignFormSchema, offerFormSchema } from './promotionsSchemas';

describe('Promotions Zod schemas (v0.4)', () => {
  it('يرفض عرضًا بسعر خصم يساوي أو يفوق السعر الأصلي أو بتواريخ معكوسة', () => {
    expect(
      offerFormSchema.safeParse({
        product_id: 1,
        title: 'عرض تجريبي',
        currency: 'YER',
        original_price: '3000',
        discount_price: '3200',
        starts_at: '2026-12-20T00:00:00Z',
        ends_at: '2026-12-25T23:59:59Z',
      }).success,
    ).toBe(false);

    expect(
      offerFormSchema.safeParse({
        product_id: 1,
        title: 'عرض تجريبي',
        currency: 'YER',
        original_price: '3000',
        discount_price: '2500',
        starts_at: '2026-12-26T00:00:00Z',
        ends_at: '2026-12-25T23:59:59Z',
      }).success,
    ).toBe(false);

    expect(
      offerFormSchema.safeParse({
        product_id: 1,
        title: 'عرض الأسبوع',
        currency: 'YER',
        original_price: '3000',
        discount_price: '2400',
        quantity_limit: 10,
        starts_at: '2026-12-20T00:00:00Z',
        ends_at: '2026-12-25T23:59:59Z',
      }).success,
    ).toBe(true);
  });

  it('يتحقق من ألوان Hex وتواريخ الحملة الموسمية ويقبل غياب البنر الاختياري', () => {
    expect(
      campaignFormSchema.safeParse({
        name: 'حملة رمضان',
        primary_color: 'red; background:url(x)',
        secondary_color: '#C9A76A',
        card_color: '#FAF5EE',
        text_color: '#1C1C18',
        starts_at: '2027-02-01T00:00:00Z',
        ends_at: '2027-03-01T23:59:59Z',
      }).success,
    ).toBe(false);

    expect(
      campaignFormSchema.safeParse({
        name: 'حملة رمضان المبارك',
        primary_color: '#55674D',
        secondary_color: '#C9A76A',
        card_color: '#FAF5EE',
        text_color: '#1C1C18',
        starts_at: '2027-02-01T00:00:00Z',
        ends_at: '2027-03-01T23:59:59Z',
        status: 'active',
      }).success,
    ).toBe(true);
  });
});
