import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createStore,
  getStoreById,
  listStores,
  updateStore,
} from './storesService';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('storesService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('يجلب قائمة المتاجر بصيغة PaginatedResponse مع فلاتر البحث والترقيم', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        count: 1,
        next: null,
        previous: null,
        results: [
          {
            id: 12,
            owner_id: 5,
            name: 'مخبز الخير',
            description: 'معجنات منزلية',
            district: {
              id: 10,
              name: 'الظهار',
              governorate: { id: 1, name: 'إب' },
            },
            address: 'شارع تعز',
            status: 'approved',
            is_active: true,
            created_at: '2026-12-05T00:00:00Z',
            updated_at: '2026-12-05T00:00:00Z',
          },
        ],
      }),
    );

    const result = await listStores({ page: 2, search: 'الخير' });

    const [url] = fetchSpy.mock.calls[0];
    expect(String(url)).toContain('/api/v1/stores?');
    expect(String(url)).toContain('page=2');
    expect(result.count).toBe(1);
    expect(result.results[0].district_name).toBe('الظهار');
    expect(result.results[0].governorate_name).toBe('إب');
  });

  it('يجلب تفاصيل متجر محدد ويرفض المعرف غير الصالح', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        id: 12,
        owner_id: 5,
        name: 'مخبز الخير',
        district_id: 10,
        status: 'approved',
        is_active: true,
        created_at: '2026-12-05T00:00:00Z',
        updated_at: '2026-12-05T00:00:00Z',
      }),
    );

    const store = await getStoreById(12);
    expect(store.name).toBe('مخبز الخير');

    await expect(getStoreById(0)).rejects.toThrow('معرّف المتجر غير صالح');
  });

  it('يرسل إنشاء المتجر ببيانات JSON نظيفة بدون governorate_id أو phone', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse(
        {
          id: 15,
          owner_id: 7,
          name: 'ركن الحرف',
          description: 'مشغولات يدوية',
          district_id: 10,
          address: 'المشنة',
          status: 'pending',
          is_active: true,
          created_at: '2026-12-05T00:00:00Z',
          updated_at: '2026-12-05T00:00:00Z',
        },
        201,
      ),
    );

    const created = await createStore({
      name: '  ركن الحرف  ',
      description: '  مشغولات يدوية ',
      district_id: 10,
      address: ' المشنة ',
    });

    const [, init] = fetchSpy.mock.calls[0];
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toEqual({
      name: 'ركن الحرف',
      description: 'مشغولات يدوية',
      district_id: 10,
      address: 'المشنة',
    });
    expect('governorate_id' in body).toBe(false);
    expect('phone' in body).toBe(false);
    expect(created.status).toBe('pending');
  });

  it('يستخدم FormData عند رفع شعار في إنشاء أو تعديل المتجر', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        id: 15,
        owner_id: 7,
        name: 'ركن الحرف المحدث',
        district_id: 10,
        status: 'pending',
        is_active: true,
        created_at: '2026-12-05T00:00:00Z',
        updated_at: '2026-12-05T00:00:00Z',
      }),
    );

    const logoFile = new File(['img'], 'logo.png', { type: 'image/png' });
    await updateStore(15, { name: 'ركن الحرف المحدث', logo: logoFile });

    const [, init] = fetchSpy.mock.calls[0];
    expect(init?.method).toBe('PATCH');
    expect(init?.body instanceof FormData).toBe(true);
  });
});