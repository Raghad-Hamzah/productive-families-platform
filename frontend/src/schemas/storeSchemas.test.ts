import { describe, expect, it } from 'vitest';
import { storeFormSchema } from './storeSchemas';

describe('Store Zod schemas', () => {
  it('يقبل بيانات إنشاء متجر صحيحة وينظف النصوص', () => {
    const parsed = storeFormSchema.parse({
      name: '  مطبخ الأمل المنزلي  ',
      description: '  مأكولات شعبية ومعجنات طازجة  ',
      governorate_id: 1,
      district_id: 10,
      address: '  شارع العدين  ',
    });

    expect(parsed.name).toBe('مطبخ الأمل المنزلي');
    expect(parsed.description).toBe('مأكولات شعبية ومعجنات طازجة');
    expect(parsed.district_id).toBe(10);
    expect(parsed.address).toBe('شارع العدين');
  });

  it('يرفض اسم المتجر القصير أو غياب المديرية', () => {
    const invalidName = storeFormSchema.safeParse({
      name: 'أ',
      governorate_id: 1,
      district_id: 10,
    });
    expect(invalidName.success).toBe(false);

    const missingDistrict = storeFormSchema.safeParse({
      name: 'متجر الخير',
      governorate_id: 1,
      district_id: 0,
    });
    expect(missingDistrict.success).toBe(false);
  });

  it('يرفض شعارًا غير مدعوم أو أكبر من 5MB', () => {
    const invalidFile = new File(['bad'], 'logo.txt', { type: 'text/plain' });

    const result = storeFormSchema.safeParse({
      name: 'متجر الخير',
      governorate_id: 1,
      district_id: 10,
      logo: invalidFile,
    });

    expect(result.success).toBe(false);
  });

  it('يقبل username صالحًا للمتجر ويرفض الصيغ المخالفة', () => {
    const valid = storeFormSchema.safeParse({
      name: 'متجر الأصالة',
      username: 'Asala_Store_1',
      governorate_id: 1,
      district_id: 10,
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.username).toBe('asala_store_1');
    }

    const invalid = storeFormSchema.safeParse({
      name: 'متجر الأصالة',
      username: 'bad-slug!',
      governorate_id: 1,
      district_id: 10,
    });
    expect(invalid.success).toBe(false);
  });
});