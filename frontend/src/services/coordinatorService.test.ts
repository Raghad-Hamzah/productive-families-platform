import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '../api/apiClient';
import {
  chatCoordinator,
  deleteCoordinatorSession,
  getCoordinatorSession,
  listCoordinatorSessions,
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

  it('يرسل رسائل المحادثة إلى /api/v1/coordinator/chat في حالتي chat وplan ويعالج 503', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse({
          action: 'chat',
          reply: 'وعليكم السلام! أهلاً بك في المنسّق الذكي، كيف أساعدك؟',
          extracted_context: {},
          plan: null,
          source: 'gemini',
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          action: 'plan',
          reply: 'جهزت لك باقة خطوبة رائعة!',
          extracted_context: {
            occasion: 'خطوبة',
            budget: '25000',
            currency: 'YER',
          },
          plan: {
            occasion: 'خطوبة',
            summary: 'باقة خطوبة متكاملة',
            budget: '25000',
            currency: 'YER',
            total_price: '20000',
            total_original_price: '22000',
            total_savings: '2000',
            remaining_budget: '5000',
            within_budget: true,
            stores_count: 1,
            same_district_count: 1,
            items: [],
            unfilled_slots: [],
            source: 'gemini',
          },
          source: 'gemini',
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ message: 'Service Unavailable' }, 503),
      );

    const chatRes = await chatCoordinator({
      message: 'السلام عليكم كيف الحال',
      history: [],
    });
    expect(chatRes.action).toBe('chat');
    expect(chatRes.plan).toBeNull();
    expect(String(fetchSpy.mock.calls[0][0])).toContain(
      '/api/v1/coordinator/chat',
    );

    const planRes = await chatCoordinator({
      message: 'أريد تنسيق خطوبة بـ 25000 ريال يمني',
      history: [{ role: 'user', content: 'السلام عليكم كيف الحال' }],
      clear_location: true,
    });
    expect(planRes.action).toBe('plan');
    expect(planRes.plan?.occasion).toBe('خطوبة');

    await expect(
      chatCoordinator({ message: 'مرحبا' }),
    ).rejects.toThrowError(
      expect.objectContaining({
        status: 503,
        message: expect.stringContaining('خدمة المنسّق الذكي غير متاحة مؤقتًا'),
      }) as ApiClientError,
    );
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

  it('يدعم إدارة الجلسات المحفوظة (list / get / delete) عبر /api/v1/coordinator/sessions', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse({
          count: 1,
          results: [
            {
              id: 7,
              title: 'تنسيق خطوبة',
              occasion: 'خطوبة',
              budget: '30000',
              currency: 'YER',
              created_at: '2026-12-23T10:00:00Z',
              updated_at: '2026-12-23T10:05:00Z',
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          id: 7,
          title: 'تنسيق خطوبة',
          occasion: 'خطوبة',
          messages: [],
          created_at: '2026-12-23T10:00:00Z',
          updated_at: '2026-12-23T10:05:00Z',
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const list = await listCoordinatorSessions();
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(7);

    const detail = await getCoordinatorSession(7);
    expect(detail.title).toBe('تنسيق خطوبة');

    await deleteCoordinatorSession(7);
    expect(fetchSpy.mock.calls[2][1]?.method).toBe('DELETE');
    expect(String(fetchSpy.mock.calls[2][0])).toContain(
      '/api/v1/coordinator/sessions/7',
    );
  });
});
