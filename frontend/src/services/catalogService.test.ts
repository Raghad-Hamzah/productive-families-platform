import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  archiveProduct,
  listCategories,
  searchProducts,
  searchProductsByImage,
  uploadProductImage,
} from './catalogService';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('catalogService (v0.3)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('يوحّد صيغة الترقيم والمصفوفة عند جلب التصنيفات ويبني فلاتر البحث الجغرافي', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse([
          {
            id: 1,
            name: 'حلويات',
            description: '',
            is_active: true,
            created_at: '2026-12-10T00:00:00Z',
            updated_at: '2026-12-10T00:00:00Z',
          },
        ]),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          count: 0,
          next: null,
          previous: null,
          results: [],
        }),
      );

    const cats = await listCategories({ is_active: true });
    expect(cats.count).toBe(1);
    expect(cats.results[0].name).toBe('حلويات');

    await searchProducts({
      q: 'مطبق',
      governorate_id: 2,
      district_id: 5,
      currency: 'YER',
      min_price: '500',
    });

    const searchUrl = String(fetchSpy.mock.calls[1][0]);
    expect(searchUrl).toContain('/api/v1/search?');
    expect(searchUrl).toContain('q=%D9%85%D8%B7%D8%A8%D9%82');
    expect(searchUrl).toContain('governorate_id=2');
    expect(searchUrl).toContain('currency=YER');
  });

  it('يرفع صورة المنتج عبر FormData ويعالج أخطاء 503 في البحث بالصورة بلطف', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse(
          {
            id: 9,
            product_id: 4,
            image: '/media/p.jpg',
            thumbnail: '/media/p_thumb.jpg',
            is_primary: true,
            alt_text: '',
            display_order: 0,
            ai_indexed: false,
            ai_index_warning: 'تمت إضافة الصورة لكن خدمة AI قيد الصيانة',
            created_at: '2026-12-10T00:00:00Z',
            updated_at: '2026-12-10T00:00:00Z',
          },
          201,
        ),
      )
      .mockResolvedValueOnce(jsonResponse({ message: 'AI down' }, 503))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const file = new File(['img'], 'sample.jpg', { type: 'image/jpeg' });
    const uploaded = await uploadProductImage(4, { image: file, is_primary: true });
    expect(uploaded.ai_indexed).toBe(false);
    expect(fetchSpy.mock.calls[0][1]?.body).toBeInstanceOf(FormData);

    await expect(searchProductsByImage({ image: file })).rejects.toThrow(
      'خدمة البحث بالصورة غير متاحة مؤقتًا',
    );

    await expect(archiveProduct(4)).resolves.toBeUndefined();
  });
});
