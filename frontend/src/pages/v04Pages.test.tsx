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
import { setGuestFavoriteIds } from '../app/favoritesStorage';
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

const SAMPLE_MEMBER_PROFILE = {
  id: 10,
  email: 'user@example.com',
  full_name: 'عميل نتاج',
  district_id: 2,
  district_name: 'الظهار',
  governorate_id: 1,
  governorate_name: 'إب',
  is_active: true,
  is_verified: true,
  is_superuser: false,
  is_staff: false,
  owned_store_ids: [],
  employee_stores: [],
  admin_permissions: [],
};

describe('v0.4 Interactions, Promotions, Store Upgrades & Admin Moderation UI', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    tokenStorage.clear();
    localStorage.clear();
  });

  it('يزامن مفضلة الزائر تلقائيًا بعد تسجيل الدخول ويفرغ المخزن المحلي', async () => {
    setGuestFavoriteIds([101, 202]);

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes('/api/v1/auth/login')) {
          return jsonResponse({
            access: 'acc-1',
            refresh: 'ref-1',
            user: SAMPLE_MEMBER_PROFILE,
          });
        }
        if (url.includes('/api/v1/favorites/sync')) {
          return jsonResponse({
            synced_count: 2,
            skipped_count: 0,
            total_favorites: 2,
          });
        }
        if (url.includes('/api/v1/favorites')) {
          return jsonResponse({ count: 0, results: [] });
        }
        return jsonResponse({});
      });

    renderApp('/login');

    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), {
      target: { value: 'user@example.com' },
    });
    fireEvent.change(screen.getByLabelText('كلمة المرور'), {
      target: { value: 'StrongPass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل الدخول' }));

    await waitFor(() => {
      const syncCall = fetchMock.mock.calls.find(([reqUrl]) =>
        String(reqUrl).includes('/api/v1/favorites/sync'),
      );
      expect(syncCall).toBeTruthy();
      expect(localStorage.getItem('nataj_guest_favorites')).toBeNull();
    });
  });

  it('يعرض صفحة /favorites مع شريط المزامنة للزائر وصفحة /campaign بألوان Hex آمنة', async () => {
    setGuestFavoriteIds([11]);

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v1/products/11')) {
        return jsonResponse({
          id: 11,
          store_id: 2,
          store_name: 'مطبخ أم سارة',
          store_governorate_id: 1,
          store_governorate_name: 'إب',
          store_district_id: 2,
          store_district_name: 'الظهار',
          category_id: 1,
          category_name: 'مأكولات',
          name: 'ورق عنب بالزيت',
          description: '',
          price: '2000',
          currency: 'YER',
          quantity: 4,
          availability_status: 'active',
          is_active: true,
          created_at: '2026-12-18T00:00:00Z',
          updated_at: '2026-12-18T00:00:00Z',
        });
      }
      if (url.includes('/api/v1/campaigns/1/products')) {
        return jsonResponse({ count: 0, results: [] });
      }
      if (url.includes('/api/v1/campaigns/active')) {
        return jsonResponse({
          id: 1,
          name: 'حملة الشتاء',
          description: 'تشكيلة دافئة',
          primary_color: 'expression(alert(1))',
          secondary_color: '#C9A76A',
          card_color: '#FAF5EE',
          text_color: '#1C1C18',
          home_banner_image: null,
          page_banner_image: null,
          starts_at: '2026-12-01T00:00:00Z',
          ends_at: '2027-01-30T23:59:59Z',
          status: 'active',
          created_by_id: 1,
          created_at: '2026-12-01T00:00:00Z',
          updated_at: '2026-12-01T00:00:00Z',
        });
      }
      return jsonResponse({ count: 0, results: [] });
    });

    renderApp('/favorites');
    expect(await screen.findByText('ورق عنب بالزيت')).toBeTruthy();
    expect(
      screen.getByText(
        /مفضلتك محفوظة على هذا الجهاز مؤقتًا — سجّل دخولك لمزامنتها/,
      ),
    ).toBeTruthy();

    cleanup();
    const { container } = renderApp('/campaign');
    expect(await screen.findByRole('heading', { name: 'حملة الشتاء' })).toBeTruthy();
    const campWrapper = container.querySelector('.nataj-campaign-page') as HTMLElement;
    expect(campWrapper.style.getPropertyValue('--campaign-primary')).toBe('#55674d');
  });

  it('يتعامل مع التعليقات والبلاغات وتكرار 409 في صفحة تفاصيل المنتج', async () => {
    tokenStorage.setAccess('acc-1');
    tokenStorage.setRefresh('ref-1');

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v1/auth/me')) {
        return jsonResponse(SAMPLE_MEMBER_PROFILE);
      }
      if (url.includes('/api/v1/favorites')) {
        return jsonResponse({ count: 0, results: [] });
      }
      if (url.includes('/api/v1/products/55/images')) {
        return jsonResponse([]);
      }
      if (url.includes('/api/v1/products/55/comments') && init?.method === 'POST') {
        return jsonResponse(
          { detail: 'تم حظرك من التفاعل مع هذا المتجر.' },
          403,
        );
      }
      if (url.includes('/api/v1/products/55/comments')) {
        return jsonResponse({
          count: 1,
          results: [
            {
              id: 8,
              product_id: 55,
              user_id: 44,
              user_name: 'سلمى',
              is_verified_buyer: true,
              comment: 'طعم ممتاز ومغلف بعناية',
              created_at: '2026-12-18T10:00:00Z',
              updated_at: '2026-12-18T10:00:00Z',
            },
          ],
        });
      }
      if (url.includes('/api/v1/products/55')) {
        return jsonResponse({
          id: 55,
          store_id: 4,
          store_name: 'مطبخ الأصالة',
          store_governorate_id: 1,
          store_governorate_name: 'إب',
          store_district_id: 2,
          store_district_name: 'الظهار',
          category_id: 1,
          category_name: 'حلويات',
          name: 'معمول بالتمر',
          description: 'معمول طازج',
          price: '3500',
          currency: 'YER',
          quantity: 12,
          availability_status: 'active',
          is_active: true,
          likes_count: 4,
          created_at: '2026-12-18T00:00:00Z',
          updated_at: '2026-12-18T00:00:00Z',
        });
      }
      if (url.includes('/api/v1/stores/4')) {
        return jsonResponse({
          id: 4,
          owner_id: 77,
          name: 'مطبخ الأصالة',
          description: '',
          district_id: 2,
          address: '',
          status: 'approved',
          is_active: true,
          created_at: '2026-12-18T00:00:00Z',
          updated_at: '2026-12-18T00:00:00Z',
        });
      }
      if (url.includes('/api/v1/reports')) {
        return jsonResponse(
          { detail: 'لديك بلاغ مفتوح مسبقًا.' },
          409,
        );
      }
      return jsonResponse({});
    });

    renderApp('/products/55');

    expect(await screen.findByText('معمول بالتمر')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'التعليقات' }));
    expect(await screen.findByText('طعم ممتاز ومغلف بعناية')).toBeTruthy();
    expect(screen.getByText('مشتري موثق')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('أضف تعليقك'), {
      target: { value: 'تعليق تجريبي' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'إرسال' }));
    expect(
      await screen.findByText('تم حظرك من التفاعل مع هذا المتجر.'),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'إغلاق التعليقات' }));
    fireEvent.click(screen.getByRole('button', { name: 'إبلاغ' }));
    fireEvent.click(screen.getByRole('button', { name: 'إرسال البلاغ' }));
    expect(
      await screen.findByText(
        'لقد أرسلت بلاغًا مفتوحًا مسبقًا حول هذا العنصر، وهو قيد المراجعة حاليًا.',
      ),
    ).toBeTruthy();
  });

  it('يدعم إدارة العروض والمتابعين والوثائق 5/5 وحسابات الدفع وخروج الموظف وإعادة تفعيل الحملة الإدارية', async () => {
    tokenStorage.setAccess('acc-admin');
    tokenStorage.setRefresh('ref-admin');

    const adminUser = {
      ...SAMPLE_MEMBER_PROFILE,
      id: 1,
      is_superuser: true,
      is_staff: true,
      owned_store_ids: [4],
      employee_stores: [
        { store_id: 9, store_name: 'متجر آخر', permissions: ['manage_products'] },
      ],
      admin_permissions: ['manage_reports', 'manage_campaigns'],
      has_two_factor_enabled: true,
      admin_two_factor_verified: true,
    };

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (input, init) => {
        const url = String(input);
        if (url.includes('/api/v1/auth/me')) {
          return jsonResponse(adminUser);
        }
        if (url.includes('/api/v1/admin/reports')) {
          return jsonResponse({
            count: 5,
            results: Array.from({ length: 5 }, (_, idx) => ({
              id: idx + 1,
              reporter_id: 20 + idx,
              reporter_name: 'مبلغ',
              product_id: 55,
              product_name: 'معمول',
              store_id: 4,
              store_name: 'مطبخ الأصالة',
              comment_id: null,
              reason: 'abusive_behavior',
              description: '',
              status: 'pending',
              reviewed_by_id: null,
              review_note: '',
              reviewed_at: null,
              created_at: '2026-12-18T00:00:00Z',
              updated_at: '2026-12-18T00:00:00Z',
            })),
          });
        }
        if (url.includes('/api/v1/admin/campaigns') && init?.method === 'PATCH') {
          return jsonResponse({
            id: 2,
            name: 'حملة الصيف',
            description: '',
            primary_color: '#55674D',
            secondary_color: '#C9A76A',
            card_color: '#FAF5EE',
            text_color: '#1C1C18',
            home_banner_image: null,
            page_banner_image: null,
            starts_at: '2025-06-01T00:00:00Z',
            ends_at: '2027-07-01T23:59:59Z',
            status: 'active',
            created_by_id: 1,
            created_at: '2025-06-01T00:00:00Z',
            updated_at: '2026-12-19T00:00:00Z',
          });
        }
        if (url.includes('/api/v1/admin/campaigns')) {
          return jsonResponse({
            count: 1,
            results: [
              {
                id: 2,
                name: 'حملة الصيف',
                description: '',
                primary_color: '#55674D',
                secondary_color: '#C9A76A',
                card_color: '#FAF5EE',
                text_color: '#1C1C18',
                home_banner_image: null,
                page_banner_image: null,
                starts_at: '2025-06-01T00:00:00Z',
                ends_at: '2025-07-01T23:59:59Z',
                status: 'ended',
                created_by_id: 1,
                created_at: '2025-06-01T00:00:00Z',
                updated_at: '2025-06-01T00:00:00Z',
              },
            ],
          });
        }
        if (url.includes('/api/v1/stores/9/employees/leave')) {
          return jsonResponse({ detail: 'ok' });
        }
        if (url.includes('/api/v1/employee-invitations')) {
          return jsonResponse([]);
        }
        if (url.includes('/api/v1/stores/my')) {
          return jsonResponse([]);
        }
        if (url.includes('/api/v1/stores/4/followers')) {
          return jsonResponse([]);
        }
        if (url.includes('/api/v1/stores/4/blocks')) {
          return jsonResponse([]);
        }
        return jsonResponse({ count: 0, results: [] });
      });

    // 1. Admin Reports shows 5-report warning banner
    renderApp('/admin?tab=reports');
    expect(
      await screen.findByText(/تنبيه رقابي: يوجد متجر أو أكثر لديه 5 بلاغات مفتوحة/),
    ).toBeTruthy();

    // 2. Admin Campaigns opens new end_date modal on expired campaign reactivation
    cleanup();
    renderApp('/admin?tab=campaigns');
    expect(await screen.findByText('حملة الصيف')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'تفعيل' }));
    expect(
      await screen.findByRole('heading', { name: 'تحديد تاريخ انتهاء جديد للحملة' }),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText('تاريخ الانتهاء الجديد *'), {
      target: { value: '2027-08-01' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ وتفعيل الحملة' }));
    await waitFor(() => {
      const patchCall = fetchMock.mock.calls.find(
        ([u, init]) =>
          String(u).includes('/api/v1/admin/campaigns/2') &&
          init?.method === 'PATCH',
      );
      expect(patchCall).toBeTruthy();
    });

    // 3. Employee Leave triggers POST /employees/leave
    cleanup();
    renderApp('/store/my-work');
    expect(await screen.findByText('متجر آخر')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'الخروج من العمل' }));
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الخروج' }));
    await waitFor(() => {
      const leaveCall = fetchMock.mock.calls.find(([u]) =>
        String(u).includes('/api/v1/stores/9/employees/leave'),
      );
      expect(leaveCall).toBeTruthy();
    });
  });

  it('يعرض صفحة /offers بالترويسة الوردية وفلاتر الكل والمحافظة والمديرية بدون العملات', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v1/locations/governorates')) {
        return jsonResponse([{ id: 1, name: 'إب' }]);
      }
      if (url.includes('/api/v1/offers')) {
        return jsonResponse({ count: 0, results: [] });
      }
      return jsonResponse({ count: 0, results: [] });
    });

    renderApp('/offers');

    expect(
      await screen.findByRole('heading', { name: 'العروض الخاصة' }),
    ).toBeTruthy();
    expect(screen.getByText('فرصتك للتسوق بأفضل الأسعار')).toBeTruthy();
    expect(screen.getByPlaceholderText('ابحث عن عرض...')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'الكل' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'المحافظة' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'المديرية' })).toBeTruthy();
    expect(screen.queryByText('جميع العملات')).toBeNull();
  });

  it('يعرض إدارة عروض المتجر ونموذج إضافة عرض بتصميم نتاج', async () => {
    tokenStorage.setAccess('acc-merchant');
    tokenStorage.setRefresh('ref-merchant');

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v1/auth/me')) {
        return jsonResponse({
          ...SAMPLE_MEMBER_PROFILE,
          owned_store_ids: [4],
        });
      }
      if (url.includes('/api/v1/offers/my')) {
        return jsonResponse({ count: 0, results: [] });
      }
      if (url.includes('/api/v1/campaigns/active')) {
        return jsonResponse({ detail: 'Not found' }, 404);
      }
      if (url.includes('/api/v1/products/my')) {
        return jsonResponse({ count: 0, results: [] });
      }
      return jsonResponse({ count: 0, results: [] });
    });

    renderApp('/store/4/offers');
    expect(await screen.findByRole('tab', { name: 'الكل' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'مسودة' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'منتهية' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'مفعلة' })).toBeTruthy();

    cleanup();
    renderApp('/store/4/offers/new');
    expect(
      await screen.findByRole('heading', { name: 'إضافة عرض جديد' }),
    ).toBeTruthy();
    expect(screen.getByLabelText('اختر منتج من المتجر')).toBeTruthy();
    expect(screen.getByPlaceholderText('عرض خاص على المعجنات')).toBeTruthy();
    expect(screen.getByPlaceholderText('خصم مميز لفترة محدودة')).toBeTruthy();
    expect(screen.getByText('إضافة لمنتجات رمضان')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'حفظ العرض' })).toBeTruthy();
  });
});
