import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '../api/apiClient';
import {
  planCoordinatorBundle,
  swapCoordinatorItem,
} from './coordinatorService';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('coordinatorService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('يرسل طلب التنسيق إلى /api/v1/coordinator/plan ويعيد الاستجابة', async () => {
    const mockPlan = {
      occasion: 'خطوبة',
      summary: 'باقة خطوبة متكاملة',
      budget: '25000',
      currency: 'YER',
      total_price: '20000',
      total_original_price: '22000',
      total_savings: '2000',
      remaining_budget: '5000',
      within_budget: true,
      stores_count: 2,
      same_district_count: 1,
      items: [],
      unfilled_slots: [],
      source: 'ai',
    };

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse(mockPlan));

    const result = await planCoordinatorBundle({
      occasion: 'خطوبة',
      budget: '25000',
      currency: 'YER',
    });

    expect(result.occasion).toBe('خطوبة');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [reqUrl, reqInit] = fetchSpy.mock.calls[0];
    expect(String(reqUrl)).toContain('/api/v1/coordinator/plan');
    expect(reqInit?.method).toBe('POST');
  });

  it('يرسل طلب الاستبدال إلى /api/v1/coordinator/swap ويعالج 503 برسالة عربية واضحة', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse({ slot_key: 'sweets', alternatives: [], source: 'ai' }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ message: 'Service Unavailable' }, 503),
      );

    const swapRes = await swapCoordinatorItem({
      slot_key: 'sweets',
      target_product_id: 10,
      remaining_budget: '8000',
      currency: 'YER',
      excluded_product_ids: [10],
    });
    expect(swapRes.slot_key).toBe('sweets');
    expect(String(fetchSpy.mock.calls[0][0])).toContain(
      '/api/v1/coordinator/swap',
    );

    await expect(
      planCoordinatorBundle({
        occasion: 'هدية',
        budget: '15000',
        currency: 'YER',
      }),
    ).rejects.toThrowError(
      expect.objectContaining({
        status: 503,
        message: expect.stringContaining('خدمة المنسّق الذكي غير متاحة مؤقتًا'),
      }) as ApiClientError,
    );
  });
});
