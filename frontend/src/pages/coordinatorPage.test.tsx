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

  it('يدير تدفق المحادثة الكامل (سؤال الميزانية ← استخلاص الأرقام والموقع ← فقاعة الباقة ← الاستبدال وتأكيده)', async () => {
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

        if (url.endsWith('/api/v1/coordinator/plan') && method === 'POST') {
          return Promise.resolve(jsonResponse(SAMPLE_PLAN_RESPONSE));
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

    // 1) إرسال رسالة بدون ميزانية ← يرد المنسّق بسؤال توضيحي
    fireEvent.change(chatInput, { target: { value: 'أريد تنسيق حفلة خطوبة' } });
    fireEvent.click(screen.getByRole('button', { name: 'إرسال' }));

    expect(
      await screen.findByText(/كم الميزانية التقريبية وبأي عملة/),
    ).toBeTruthy();

    // التأكد من عدم استدعاء /plan قبل توفر الميزانية
    expect(
      fetchSpy.mock.calls.some(([reqUrl]) =>
        String(reqUrl).endsWith('/api/v1/coordinator/plan'),
      ),
    ).toBe(false);

    // 2) إرسال الميزانية بالأرقام العربية والعملة والموقع ← دمج السياق واستدعاء /plan
    fireEvent.change(chatInput, {
      target: { value: '٢٥٠٠٠ ريال يمني في إب الظهار' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'إرسال' }));

    expect(
      await screen.findByText('تم تنسيق باقة خطوبة متكاملة من أسر منتجة قريبة.'),
    ).toBeTruthy();
    expect(screen.getByText('صينية بقلاوة فاخرة')).toBeTruthy();
    expect(screen.getByText('نفس المديرية')).toBeTruthy();
    expect(screen.getByText(/تنسيق ورد:/)).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'إضافة للطلب' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    const planCall = fetchSpy.mock.calls.find(([reqUrl]) =>
      String(reqUrl).endsWith('/api/v1/coordinator/plan'),
    );
    expect(planCall).toBeTruthy();
    expect(JSON.parse(String(planCall?.[1]?.body))).toMatchObject({
      occasion: 'خطوبة',
      budget: '25000',
      currency: 'YER',
      governorate_id: 1,
      district_id: 10,
    });

    // 3) استبدال العنصر داخل فقاعة المحادثة وتأكيد الاستبدال
    fireEvent.click(screen.getByRole('button', { name: /استبدل بديل/ }));
    expect(await screen.findByText('علبة كعك خطوبة فاخر')).toBeTruthy();

    const swapCall = fetchSpy.mock.calls.find(([reqUrl]) =>
      String(reqUrl).endsWith('/api/v1/coordinator/swap'),
    );
    expect(swapCall).toBeTruthy();
    expect(JSON.parse(String(swapCall?.[1]?.body))).toMatchObject({
      target_product_id: 101,
      remaining_budget: '25000',
      excluded_product_ids: [101],
    });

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

  it('يبدأ المحادثة تلقائيًا عند القدوم من بطاقات الرئيسية ويعرض فقاعة خطأ وإعادة المحاولة عند 503', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/governorates')) {
        return Promise.resolve(jsonResponse([]));
      }
      if (
        url.endsWith('/api/v1/coordinator/plan') &&
        init?.method === 'POST'
      ) {
        return Promise.resolve(
          jsonResponse({ message: 'Service unavailable' }, 503),
        );
      }
      return Promise.resolve(jsonResponse({ count: 0, results: [] }));
    });

    renderApp('/coordinator?occasion=%D8%AE%D8%B7%D9%88%D8%A8%D8%A9');

    // يبدأ تلقائيًا برسالة العميل وسؤال المنسّق عن الميزانية
    expect(screen.getByText('أريد تنسيق مناسبة خطوبة')).toBeTruthy();
    expect(screen.getByText(/كم الميزانية التقريبية وبأي عملة/)).toBeTruthy();

    // إرسال الميزانية يواجه 503 فيظهر رد الخطأ مع زر إعادة المحاولة
    const chatInput = screen.getByLabelText('رسالتك إلى المنسّق الذكي');
    fireEvent.change(chatInput, { target: { value: '12000 ريال يمني' } });
    fireEvent.click(screen.getByRole('button', { name: 'إرسال' }));

    expect(
      await screen.findByText(/خدمة المنسّق الذكي غير متاحة مؤقتًا/),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'إعادة المحاولة' }),
    ).toBeTruthy();
  });

  it('يدعم كلمة ألف وأولوية الميزانية ويتجنب تطابق إب داخل الكلمات وينظف السياق عند تغيير المناسبة', async () => {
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

        if (url.endsWith('/api/v1/coordinator/plan') && method === 'POST') {
          return Promise.resolve(jsonResponse(SAMPLE_PLAN_RESPONSE));
        }

        return Promise.resolve(jsonResponse({ count: 0, results: [] }));
      });

    renderApp('/coordinator');

    const chatInput = screen.getByLabelText('رسالتك إلى المنسّق الذكي');

    // رسالة تحتوي كلمات بها "اب" (ألعاب، شباب) + عدد أشخاص (30) + ميزانية (50 ألف)
    fireEvent.change(chatInput, {
      target: { value: 'أريد هدية ألعاب شباب لـ 30 شخص بميزانية 50 ألف ريال يمني' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'إرسال' }));

    await waitFor(() => {
      const planCalls = fetchSpy.mock.calls.filter(([reqUrl]) =>
        String(reqUrl).endsWith('/api/v1/coordinator/plan'),
      );
      expect(planCalls.length).toBe(1);
      const body = JSON.parse(String(planCalls[0][1]?.body));
      expect(body.budget).toBe('50000');
      expect(body.currency).toBe('YER');
      expect(body.occasion).toBe('هدية');
      expect(body.governorate_id).toBeUndefined();
    });

    // تغيير المناسبة داخل نفس المحادثة ← يجب تنظيف كلمات الرسالة القديمة
    fireEvent.change(chatInput, {
      target: { value: 'حفلة تخرج بـ 25 الف' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'إرسال' }));

    await waitFor(() => {
      const planCalls = fetchSpy.mock.calls.filter(([reqUrl]) =>
        String(reqUrl).endsWith('/api/v1/coordinator/plan'),
      );
      expect(planCalls.length).toBe(2);
      const secondBody = JSON.parse(String(planCalls[1][1]?.body));
      expect(secondBody.occasion).toBe('تخرج');
      expect(secondBody.budget).toBe('25000');
      expect(secondBody.message).toBe('حفلة تخرج بـ 25 الف');
    });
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
