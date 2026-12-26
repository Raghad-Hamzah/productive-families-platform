import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tokenStorage } from '../api/tokenStorage';
import { AuthProvider } from '../app/auth';
import { AppRoutes } from '../routes/AppRoutes';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderApp(initialPath: string) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const SAMPLE_PLAN_RESPONSE = {
  occasion: 'خطوبة',
  summary: 'تم تنسيق باقة خطوبة متكاملة من أسر منتجة قريبة.',
  budget: '25000',
  currency: 'YER',
  total_price: '18000.00',
  total_original_price: '20000.00',
  total_savings: '2000.00',
  remaining_budget: '7000.00',
  within_budget: true,
  stores_count: 1,
  same_district_count: 1,
  items: [
    {
      slot_key: 'sweets',
      slot_label: 'حلويات الضيافة',
      product: {
        id: 101,
        store_id: 5,
        store_name: 'مطبخ أم سارة',
        store_is_verified: true,
        store_governorate_id: 1,
        store_governorate_name: 'إب',
        store_district_id: 10,
        store_district_name: 'الظهار',
        category_id: 2,
        category_name: 'حلويات',
        name: 'صينية بقلاوة فاخرة',
        description: 'بقلاوة منزلية طازجة',
        price: '20000.00',
        currency: 'YER',
        quantity: 5,
        availability_status: 'active',
        is_active: true,
        primary_image: null,
        primary_thumbnail: null,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      },
      effective_price: '18000.00',
      original_price: '20000.00',
      has_active_offer: true,
      savings: '2000.00',
      match_reason: 'عرض خاص نشط في نفس مديريتك',
      geo_priority: 'same_district',
    },
  ],
  unfilled_slots: [
    {
      slot_key: 'flowers',
      slot_label: 'تنسيق ورد',
      reason: 'لا يوجد صنف مناسب ضمن المتبقي من الميزانية',
    },
  ],
  source: 'ai',
};

describe('CoordinatorPage & campaign 409 regression', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('يدير المحادثة الطبيعية عبر /chat (حالة chat ثم plan + تحديث الموقع من السياق + الاستبدال)', async () => {
    let chatCallCount = 0;
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';

        if (url.endsWith('/api/v1/governorates')) {
          return Promise.resolve(
            jsonResponse([{ id: 1, name: 'إب', is_active: true }]),
          );
        }

        if (url.endsWith('/api/v1/governorates/1/districts')) {
          return Promise.resolve(
            jsonResponse([
              { id: 10, governorate_id: 1, name: 'الظهار', is_active: true },
            ]),
          );
        }

        if (url.endsWith('/api/v1/coordinator/chat') && method === 'POST') {
          chatCallCount += 1;
          if (chatCallCount === 1) {
            return Promise.resolve(
              jsonResponse({
                action: 'chat',
                reply: 'وعليكم السلام! أهلاً بك في نتاج AI، أخبرني بمناسبتك وميزانيتك.',
                extracted_context: {},
                plan: null,
                source: 'gemini',
              }),
            );
          }

          return Promise.resolve(
            jsonResponse({
              action: 'plan',
              reply: 'جهّزت لك باقة خطوبة مميزة من أسر قريبة!',
              extracted_context: {
                occasion: 'خطوبة',
                budget: '25000',
                currency: 'YER',
                governorate_id: 1,
                district_id: 10,
                governorate_name: 'إب',
                district_name: 'الظهار',
              },
              plan: SAMPLE_PLAN_RESPONSE,
              source: 'gemini',
            }),
          );
        }

        if (url.endsWith('/api/v1/coordinator/swap') && method === 'POST') {
          return Promise.resolve(
            jsonResponse({
              slot_key: 'sweets',
              source: 'ai',
              alternatives: [
                {
                  product: {
                    ...SAMPLE_PLAN_RESPONSE.items[0].product,
                    id: 102,
                    name: 'علبة كعك خطوبة فاخر',
                    price: '15000.00',
                  },
                  effective_price: '15000.00',
                  original_price: '15000.00',
                  has_active_offer: false,
                  savings: '0.00',
                  match_reason: 'أقل سعرًا ومناسب للميزانية',
                  geo_priority: 'same_district',
                },
              ],
            }),
          );
        }

        return Promise.resolve(jsonResponse({ count: 0, results: [] }));
      });

    renderApp('/coordinator');

    const chatInput = screen.getByLabelText('رسالتك إلى المنسّق الذكي');

    // 1) رسالة دردشة طبيعية بدون ميزانية ← تذهب فورًا إلى /chat وتعرض رد Gemini
    fireEvent.change(chatInput, { target: { value: 'السلام عليكم كيف الحال' } });
    fireEvent.click(screen.getByRole('button', { name: 'إرسال' }));

    expect(
      await screen.findByText(
        'وعليكم السلام! أهلاً بك في نتاج AI، أخبرني بمناسبتك وميزانيتك.',
      ),
    ).toBeTruthy();

    // 2) رسالة تنسيق ← /chat يعيد action: 'plan' ويحدّث الموقع من extracted_context
    fireEvent.change(chatInput, {
      target: { value: 'أريد تنسيق خطوبة بـ 25000 ريال يمني في إب الظهار' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'إرسال' }));

    expect(
      await screen.findByText('جهّزت لك باقة خطوبة مميزة من أسر قريبة!'),
    ).toBeTruthy();
    expect(screen.getByText('صينية بقلاوة فاخرة')).toBeTruthy();
    expect(screen.getByText('نفس المديرية')).toBeTruthy();
    expect(screen.getByText('إب - الظهار')).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'إضافة للطلب' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);

    // التأكد من إرسال history في الرسالة الثانية
    const chatCalls = fetchSpy.mock.calls.filter(([reqUrl]) =>
      String(reqUrl).endsWith('/api/v1/coordinator/chat'),
    );
    expect(chatCalls.length).toBe(2);
    const secondPayload = JSON.parse(String(chatCalls[1][1]?.body));
    expect(secondPayload.history).toEqual([
      { role: 'user', content: 'السلام عليكم كيف الحال' },
      {
        role: 'assistant',
        content: 'وعليكم السلام! أهلاً بك في نتاج AI، أخبرني بمناسبتك وميزانيتك.',
      },
    ]);

    // 3) استبدال العنصر داخل فقاعة المحادثة وتأكيد الاستبدال
    fireEvent.click(screen.getByRole('button', { name: /استبدل بديل/ }));
    expect(await screen.findByText('علبة كعك خطوبة فاخر')).toBeTruthy();

    fireEvent.click(
      screen.getByRole('button', { name: 'اختيار هذا البديل' }),
    );

    await waitFor(() => {
      expect(screen.getByText('علبة كعك خطوبة فاخر')).toBeTruthy();
      expect(screen.getByText('10,000 ر.ي')).toBeTruthy();
      expect(
        screen.getByText(
          /تم استبدال «صينية بقلاوة فاخرة» بالبديل «علبة كعك خطوبة فاخر»/,
        ),
      ).toBeTruthy();
    });
  });

  it('يرسل الطلب القادم من بطاقات الرئيسية تلقائيًا إلى /chat ويعرض فقاعة خطأ وإعادة المحاولة عند 503', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/governorates')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (
        url.endsWith('/api/v1/coordinator/chat') &&
        init?.method === 'POST'
      ) {
        return Promise.resolve(
          jsonResponse({ message: 'Service unavailable' }, 503),
        );
      }
      return Promise.resolve(jsonResponse({ count: 0, results: [] }));
    });

    renderApp('/coordinator?occasion=%D8%AE%D8%B7%D9%88%D8%A8%D8%A9');

    expect(
      screen.getAllByText('أريد تنسيق مناسبة خطوبة').length,
    ).toBeGreaterThan(0);
    expect(
      await screen.findByText(/خدمة المنسّق الذكي غير متاحة مؤقتًا/),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'إعادة المحاولة' }),
    ).toBeTruthy();
  });

  it('يرسل clear_location: true بدون governorate_id عند الضغط على مسح المنطقة', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';

        if (url.endsWith('/api/v1/governorates')) {
          return Promise.resolve(
            jsonResponse([{ id: 1, name: 'إب', is_active: true }]),
          );
        }

        if (url.endsWith('/api/v1/coordinator/chat') && method === 'POST') {
          return Promise.resolve(
            jsonResponse({
              action: 'chat',
              reply: 'تم! سأبحث لك في جميع المحافظات.',
              extracted_context: {},
              plan: null,
              source: 'gemini',
            }),
          );
        }

        return Promise.resolve(jsonResponse({ count: 0, results: [] }));
      });

    renderApp('/coordinator');

    fireEvent.click(screen.getByRole('button', { name: 'خيارات إضافية' }));
    fireEvent.click(
      screen.getByRole('menuitem', { name: 'اختيار المنطقة الجغرافية' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'مسح المنطقة' }));

    const chatInput = screen.getByLabelText('رسالتك إلى المنسّق الذكي');
    fireEvent.change(chatInput, { target: { value: 'ابحث في كل المحافظات' } });
    fireEvent.click(screen.getByRole('button', { name: 'إرسال' }));

    await waitFor(() => {
      const chatCall = fetchSpy.mock.calls.find(([reqUrl]) =>
        String(reqUrl).endsWith('/api/v1/coordinator/chat'),
      );
      expect(chatCall).toBeTruthy();
      const body = JSON.parse(String(chatCall?.[1]?.body));
      expect(body.clear_location).toBe(true);
      expect(body.governorate_id).toBeUndefined();
      expect(body.district_id).toBeUndefined();
      expect(body.context.currency).toBeNull();
    });
  });

  it('يدعم session_id والتثبيت والاستبعاد وحفظ الباقة والاقتراحات الذكية وتنسيقاتي السابقة', async () => {
    tokenStorage.setAccess('user-token');
    let chatCallIdx = 0;

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';

        if (url.endsWith('/api/v1/auth/me')) {
          return Promise.resolve(
            jsonResponse({
              id: 3,
              email: 'buyer@example.com',
              full_name: 'أمل',
              district_id: 10,
              is_superuser: false,
              admin_permissions: [],
              owned_store_ids: [],
              employee_stores: [],
              admin_two_factor_verified: false,
            }),
          );
        }

        if (url.endsWith('/api/v1/governorates')) {
          return Promise.resolve(jsonResponse([]));
        }

        if (url.endsWith('/api/v1/favorites') && method === 'GET') {
          return Promise.resolve(jsonResponse({ count: 0, results: [] }));
        }

        if (url.includes('/api/v1/favorites') && method === 'POST') {
          return Promise.resolve(jsonResponse({ is_favorited: true }));
        }

        if (url.endsWith('/api/v1/coordinator/chat') && method === 'POST') {
          chatCallIdx += 1;
          return Promise.resolve(
            jsonResponse({
              session_id: 42,
              action: 'plan',
              reply:
                chatCallIdx === 1
                  ? 'جهّزت لك باقة خطوبة متكاملة!'
                  : 'تم تعديل الباقة حسب طلبك!',
              extracted_context: {
                occasion: 'خطوبة',
                budget: '25000',
                currency: 'YER',
                ...(chatCallIdx === 2
                  ? {
                      single_store_preferred: true,
                      price_mode: 'cheaper',
                      locked_product_ids: [101],
                    }
                  : {}),
              },
              plan: SAMPLE_PLAN_RESPONSE,
              suggested_replies: ['جمّعها من متجر واحد', 'قلّل التكلفة'],
              source: 'gemini',
            }),
          );
        }

        if (url.endsWith('/api/v1/coordinator/sessions') && method === 'GET') {
          return Promise.resolve(
            jsonResponse([
              {
                id: 42,
                title: 'باقة خطوبة محفوظة',
                occasion: 'خطوبة',
                budget: '25000',
                currency: 'YER',
                created_at: '2026-12-23T10:00:00Z',
                updated_at: '2026-12-23T10:10:00Z',
              },
            ]),
          );
        }

        if (url.endsWith('/api/v1/coordinator/sessions/42') && method === 'GET') {
          return Promise.resolve(
            jsonResponse({
              id: 42,
              title: 'باقة خطوبة محفوظة',
              occasion: 'خطوبة',
              budget: '25000',
              currency: 'YER',
              context: {
                single_store_preferred: true,
                price_mode: 'cheaper',
              },
              messages: [
                { sender_type: 'user', message: 'أريد باقة خطوبة' },
                {
                  sender_type: 'assistant',
                  message: 'هذه باقتك المحفوظة!',
                  metadata: {
                    plan: SAMPLE_PLAN_RESPONSE,
                    suggested_replies: ['أضف هدية بسيطة'],
                  },
                },
              ],
              created_at: '2026-12-23T10:00:00Z',
              updated_at: '2026-12-23T10:10:00Z',
            }),
          );
        }

        if (
          url.endsWith('/api/v1/coordinator/sessions/42') &&
          method === 'DELETE'
        ) {
          return Promise.resolve(new Response(null, { status: 204 }));
        }

        return Promise.resolve(jsonResponse({ count: 0, results: [] }));
      });

    renderApp('/coordinator');

    // إرسال أول رسالة واستلام session_id=42 + suggested_replies + بطاقة الباقة
    const chatInput = screen.getByLabelText('رسالتك إلى المنسّق الذكي');
    fireEvent.change(chatInput, { target: { value: 'خطوبة بـ 25000 يمني' } });
    fireEvent.click(screen.getByRole('button', { name: 'إرسال' }));

    expect(await screen.findByText('جهّزت لك باقة خطوبة متكاملة!')).toBeTruthy();
    expect(screen.getByText('حلويات الضيافة')).toBeTruthy();
    expect(screen.getByText('عرض خاص نشط في نفس مديريتك')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /جمّعها من متجر واحد/ }),
    ).toBeTruthy();

    // تثبيت المنتج 🔒 ثم الضغط على اقتراح ذكي ← يرسل session_id + locked_product_ids + current_plan_items
    fireEvent.click(
      screen.getByRole('button', { name: 'تثبيت صينية بقلاوة فاخرة' }),
    );
    fireEvent.click(
      screen.getByRole('button', { name: /جمّعها من متجر واحد/ }),
    );

    await waitFor(() => {
      const chatCalls = fetchSpy.mock.calls.filter(([reqUrl]) =>
        String(reqUrl).endsWith('/api/v1/coordinator/chat'),
      );
      expect(chatCalls.length).toBe(2);
      const secondBody = JSON.parse(String(chatCalls[1][1]?.body));
      expect(secondBody.session_id).toBe(42);
      expect(secondBody.context.locked_product_ids).toEqual([101]);
      expect(secondBody.context.current_plan_items).toEqual([
        expect.objectContaining({
          slot_key: 'sweets',
          product_id: 101,
        }),
      ]);
    });

    // استبعاد المنتج ❌ ← يرسل excluded_product_ids تلقائيًا
    const excludeButtons = screen.getAllByRole('button', {
      name: 'استبعاد صينية بقلاوة فاخرة',
    });
    fireEvent.click(excludeButtons[excludeButtons.length - 1]);

    await waitFor(() => {
      const chatCalls = fetchSpy.mock.calls.filter(([reqUrl]) =>
        String(reqUrl).endsWith('/api/v1/coordinator/chat'),
      );
      expect(chatCalls.length).toBe(3);
      const thirdBody = JSON.parse(String(chatCalls[2][1]?.body));
      expect(thirdBody.context.excluded_product_ids).toEqual([101]);
      expect(thirdBody.context.single_store_preferred).toBe(true);
      expect(thirdBody.context.price_mode).toBe('cheaper');
    });

    // حفظ الباقة في المفضلة بضغطة واحدة
    const saveButtons = screen.getAllByRole('button', {
      name: /حفظ الباقة في المفضلة/,
    });
    fireEvent.click(saveButtons[0]);
    expect(
      await screen.findByText('تم حفظ الباقة في المفضلة'),
    ).toBeTruthy();

    // النقر على الجلسة المحفوظة مباشرة من الشريط الجانبي الدائم
    const savedSessionButton = await screen.findByRole('button', {
      name: /^باقة خطوبة محفوظة/,
    });
    fireEvent.click(savedSessionButton);
    expect(await screen.findByText('هذه باقتك المحفوظة!')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /أضف هدية بسيطة/ }),
    ).toBeTruthy();
  });

  it('لا يعيد إرسال POST إضافة للحملة عند تعديل منتج مشارك فيها أصلًا (منع 409)', async () => {
    tokenStorage.setAccess('merchant-token');

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';

        if (url.endsWith('/api/v1/auth/me')) {
          return Promise.resolve(
            jsonResponse({
              id: 7,
              email: 'owner@example.com',
              full_name: 'سارة',
              district_id: 10,
              is_superuser: false,
              admin_permissions: [],
              owned_store_ids: [4],
              employee_stores: [],
              admin_two_factor_verified: false,
            }),
          );
        }

        if (url.endsWith('/api/v1/stores/my')) {
          return Promise.resolve(
            jsonResponse([
              {
                id: 4,
                owner_id: 7,
                name: 'مطبخ سارة',
                district_id: 10,
                status: 'approved',
                is_active: true,
                has_bank_transfer: false,
                created_at: '2026-12-01T00:00:00Z',
                updated_at: '2026-12-01T00:00:00Z',
              },
            ]),
          );
        }

        if (url.endsWith('/api/v1/stores/4')) {
          return Promise.resolve(
            jsonResponse({
              id: 4,
              owner_id: 7,
              name: 'مطبخ سارة',
              district_id: 10,
              status: 'approved',
              is_active: true,
              has_bank_transfer: false,
              created_at: '2026-12-01T00:00:00Z',
              updated_at: '2026-12-01T00:00:00Z',
            }),
          );
        }

        if (url.includes('/api/v1/categories')) {
          return Promise.resolve(
            jsonResponse({
              count: 1,
              results: [
                {
                  id: 2,
                  name: 'حلويات',
                  description: '',
                  is_active: true,
                  created_at: '2026-12-01T00:00:00Z',
                  updated_at: '2026-12-01T00:00:00Z',
                },
              ],
            }),
          );
        }

        if (url.endsWith('/api/v1/products/99') && method === 'GET') {
          return Promise.resolve(
            jsonResponse({
              id: 99,
              store_id: 4,
              store_name: 'مطبخ سارة',
              store_governorate_id: 1,
              store_governorate_name: 'إب',
              store_district_id: 10,
              store_district_name: 'الظهار',
              category_id: 2,
              category_name: 'حلويات',
              name: 'كعكة رمضان',
              description: 'كعكة شهية',
              price: '5000.00',
              currency: 'YER',
              quantity: 10,
              availability_status: 'active',
              is_active: true,
              payment_options: 'cash_on_delivery',
              primary_image: null,
              primary_thumbnail: null,
              created_at: '2026-12-01T00:00:00Z',
              updated_at: '2026-12-01T00:00:00Z',
            }),
          );
        }

        if (url.endsWith('/api/v1/products/99') && method === 'PATCH') {
          return Promise.resolve(jsonResponse({ id: 99 }));
        }

        if (url.endsWith('/api/v1/products/99/images')) {
          return Promise.resolve(jsonResponse([]));
        }

        if (url.endsWith('/api/v1/campaigns/active')) {
          return Promise.resolve(
            jsonResponse({
              id: 12,
              name: 'حملة العيد',
              description: '',
              primary_color: '#2E5339',
              secondary_color: '#6C7362',
              card_color: '#FAF5EE',
              text_color: '#1C1C18',
              starts_at: '2026-12-20T00:00:00Z',
              ends_at: '2026-12-30T23:59:59Z',
              status: 'active',
              home_banner_image: null,
              page_banner_image: null,
              created_by_id: 1,
              created_at: '2026-12-01T00:00:00Z',
              updated_at: '2026-12-01T00:00:00Z',
            }),
          );
        }

        if (url.endsWith('/api/v1/campaigns/12/products')) {
          return Promise.resolve(
            jsonResponse({ count: 1, results: [{ id: 99 }] }),
          );
        }

        return Promise.resolve(jsonResponse({ count: 0, results: [] }));
      });

    renderApp('/store/4/products/99/edit');

    const nameInput = await screen.findByLabelText(/الاسم/);
    await waitFor(() => {
      expect((nameInput as HTMLInputElement).value).toBe('كعكة رمضان');
      expect(
        screen
          .getByRole('switch', { name: /المشاركة في إضافة لمنتجات حملة العيد/ })
          .getAttribute('aria-checked'),
      ).toBe('true');
    });

    fireEvent.change(nameInput, { target: { value: 'كعكة رمضان المميزة' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ التعديلات' }));

    await waitFor(() => {
      expect(
        fetchSpy.mock.calls.some(
          ([reqUrl, reqInit]) =>
            String(reqUrl).endsWith('/api/v1/products/99') &&
            reqInit?.method === 'PATCH',
        ),
      ).toBe(true);
    });

    const duplicateCampaignAdd = fetchSpy.mock.calls.find(
      ([reqUrl, reqInit]) =>
        String(reqUrl).includes('/campaigns/active/products') &&
        reqInit?.method === 'POST',
    );
    expect(duplicateCampaignAdd).toBeUndefined();
  });
});
