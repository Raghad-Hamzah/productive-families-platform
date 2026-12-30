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

describe('v0.6 UI fixes, clean analytics, Google auth & store support chat', () => {
  afterEach(() => {
    cleanup();
    tokenStorage.clear();
    vi.restoreAllMocks();
  });

  it('يعرض شعار جوجل بألوانه الأربعة ورسالة عربية لطيفة بدون اسم المتغير التقني عند غياب client_id', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/google/config')) {
        return Promise.resolve(jsonResponse({ client_id: '', enabled: false }));
      }
      return Promise.resolve(jsonResponse({ count: 0, results: [] }));
    });

    const { container } = renderApp('/login');

    const googleBtn = await screen.findByRole('button', {
      name: 'المتابعة مع جوجل',
    });
    const fills = Array.from(container.querySelectorAll('svg path')).map((p) =>
      p.getAttribute('fill'),
    );
    expect(fills).toContain('#4285F4');
    expect(fills).toContain('#34A853');
    expect(fills).toContain('#FBBC05');
    expect(fills).toContain('#EA4335');

    fireEvent.click(googleBtn);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('خدمة الدخول عبر جوجل قيد التفعيل');
    expect(alert.textContent).not.toContain('VITE_GOOGLE_CLIENT_ID');
  });

  it('يعرض العنوان الصحيح لتبويب التقارير والإحصائيات وأقسامه الأربعة بدون بطاقات مبيعات', async () => {
    tokenStorage.setAccess('admin-token');

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        return Promise.resolve(
          jsonResponse({
            id: 1,
            email: 'admin@lamma.local',
            full_name: 'مدير النظام',
            district_id: 1,
            is_superuser: true,
            admin_permissions: [],
            owned_store_ids: [],
            employee_stores: [],
            admin_two_factor_verified: true,
            admin_password_verified: true,
            has_admin_password: true,
          }),
        );
      }
      if (url.endsWith('/api/v1/admin/analytics')) {
        return Promise.resolve(
          jsonResponse({
            summary: {
              total_users: 42,
              total_stores: 10,
              approved_stores: 7,
              pending_stores: 2,
              rejected_stores: 1,
              verified_stores: 5,
              total_products: 85,
              active_offers: 12,
              active_campaigns: 1,
              open_reports: 2,
              total_likes: 120,
              total_follows: 64,
              total_orders: 35,
              total_coordinator_sessions: 18,
            },
            stores_by_governorate: [
              { governorate_name: 'إب', stores_count: 5 },
              { governorate_name: 'صنعاء', stores_count: 5 },
            ],
            products_by_category: [{ category_name: 'حلويات', products_count: 30 }],
            top_stores: [{ store_name: 'مطبخ أم سارة', score: 90 }],
            insights: {
              summary: 'نمو مستقر هذا الشهر',
              recommendations: [
                {
                  id: 1,
                  title: 'دعم متاجر إب',
                  recommendation: 'نشاط مرتفع في محافظة إب.',
                  priority: 'high',
                },
              ],
            },
          }),
        );
      }
      return Promise.resolve(jsonResponse({ count: 0, results: [] }));
    });

    renderApp('/admin?tab=analytics');

    expect(
      await screen.findByRole('heading', { name: 'التقارير والإحصائيات' }),
    ).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'مراجعة المتاجر والوثائق المعلّقة' })).toBeNull();

    expect(await screen.findByRole('tab', { name: 'إحصائيات المنصة' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'إحصائيات المستخدمين' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'إحصائيات المتاجر' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'المنتجات والعروض' })).toBeTruthy();
    expect(screen.getByText('دعم متاجر إب')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'إحصائيات المتاجر' }));
    expect(
      await screen.findByText('خريطة توزيع المتاجر بالمحافظات اليمنية'),
    ).toBeTruthy();
  });

  it('يعرض تحليلات المتجر بدون بطاقات المبيعات أو التوصيات ويفعّل محادثة دعم المتجر المباشرة', async () => {
    tokenStorage.setAccess('owner-token');

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.endsWith('/api/v1/auth/me')) {
        return Promise.resolve(
          jsonResponse({
            id: 2,
            email: 'owner@example.com',
            full_name: 'أم سارة',
            district_id: 1,
            is_superuser: false,
            admin_permissions: [],
            owned_store_ids: [15],
            employee_stores: [],
            admin_two_factor_verified: false,
          }),
        );
      }
      if (url.endsWith('/api/v1/stores/15')) {
        return Promise.resolve(
          jsonResponse({
            id: 15,
            name: 'مطبخ أم سارة',
            owner_id: 2,
            status: 'approved',
            district_id: 1,
            is_active: true,
          }),
        );
      }
      if (url.endsWith('/api/v1/stores/15/analytics')) {
        return Promise.resolve(
          jsonResponse({
            metrics: {
              store_id: 15,
              active_products: 14,
              followers_count: 25,
              total_likes: 60,
              active_offers: 3,
              participating_campaigns: 1,
              total_orders: 12,
              completed_orders: 9,
              rejected_orders: 1,
            },
            top_products: [{ product_name: 'ورق عنب', orders_count: 8 }],
            top_liked_products: [{ product_name: 'معمول', likes_count: 22 }],
            insights: {
              recommendations: [
                { id: 1, title: 'توصية لا تظهر هنا', description: 'نص', priority: 'high' },
              ],
            },
          }),
        );
      }
      if (url.endsWith('/api/v1/stores/15/support-chat') && method === 'GET') {
        return Promise.resolve(
          jsonResponse([
            {
              id: 101,
              sender_role: 'admin',
              sender_name: 'فريق دعم نتاج',
              body: 'أهلاً بك، كيف نساعد متجرك؟',
              created_at: '2026-12-26T18:00:00Z',
            },
          ]),
        );
      }
      if (url.endsWith('/api/v1/stores/15/support-chat') && method === 'POST') {
        return Promise.resolve(
          jsonResponse(
            {
              id: 102,
              sender_role: 'store',
              sender_name: 'مطبخ أم سارة',
              body: 'نرجو مراجعة وثيقة التوثيق',
              created_at: '2026-12-26T18:05:00Z',
            },
            201,
          ),
        );
      }
      return Promise.resolve(jsonResponse({ count: 0, results: [] }));
    });

    renderApp('/store/15/analytics');

    expect(await screen.findByText('نمو طلبات المتجر')).toBeTruthy();
    expect(screen.queryByText(/إجمالي المبيعات/)).toBeNull();
    expect(screen.getByRole('tab', { name: 'نظرة عامة والتوصيات الذكية' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'أداء المنتجات والعروض' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'تفاعل الجمهور والطلبات' })).toBeTruthy();

    cleanup();

    renderApp('/store/15/support');
    expect(await screen.findByText('أهلاً بك، كيف نساعد متجرك؟')).toBeTruthy();

    fireEvent.change(
      screen.getByLabelText('اكتب رسالتك لفريق دعم الإدارة'),
      { target: { value: 'نرجو مراجعة وثيقة التوثيق' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'إرسال' }));

    await waitFor(() => {
      const postCalls = fetchSpy.mock.calls.filter(
        ([u, init]) =>
          String(u).endsWith('/api/v1/stores/15/support-chat') &&
          init?.method === 'POST',
      );
      expect(postCalls.length).toBe(1);
    });
  });

  it('يعرض نظرة عامة كصفحة افتراضية للوحة الإدارة والقائمة الجانبية الكاملة للمتجر', async () => {
    tokenStorage.setAccess('admin-token');

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/me')) {
        return Promise.resolve(
          jsonResponse({
            id: 1,
            email: 'admin@lamma.local',
            full_name: 'مدير النظام',
            district_id: 1,
            is_superuser: true,
            admin_permissions: [],
            owned_store_ids: [15],
            employee_stores: [],
            admin_two_factor_verified: true,
            admin_password_verified: true,
            has_admin_password: true,
          }),
        );
      }
      if (url.endsWith('/api/v1/admin/analytics')) {
        return Promise.resolve(
          jsonResponse({
            summary: { total_users: 10, total_stores: 4, total_products: 20, total_orders: 5 },
          }),
        );
      }
      if (url.endsWith('/api/v1/stores/15')) {
        return Promise.resolve(
          jsonResponse({
            id: 15,
            name: 'مطبخ أم سارة',
            owner_id: 1,
            status: 'approved',
            district_id: 1,
            is_active: true,
          }),
        );
      }
      return Promise.resolve(jsonResponse([]));
    });

    renderApp('/admin');

    expect(
      await screen.findByRole('heading', { name: 'نظرة عامة على المنصة' }),
    ).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'إدارة الطلبات' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /الإشعارات/ })).toBeTruthy();
    expect(screen.getByText('الإعلانات')).toBeTruthy();

    cleanup();

    renderApp('/store/15');
    expect(await screen.findByText('لوحة المتجر: مطبخ أم سارة')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'لوحة التحكم (نظرة عامة)' }),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'إعدادات المتجر' })).toBeTruthy();
    expect(screen.queryByText('حذف المتجر')).toBeNull();
  });
});
