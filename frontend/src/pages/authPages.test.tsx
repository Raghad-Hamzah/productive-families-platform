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

describe('Auth pages (Register, Login, Profile)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('يحمل المحافظات ثم المديريات ديناميكيًا وينشئ حسابًا بدون role في صفحة التسجيل', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input) => {
        const url = String(input);
        if (url.endsWith('/api/v1/auth/google/config')) {
          return Promise.resolve(jsonResponse({ client_id: '', enabled: false }));
        }
        if (url.endsWith('/api/v1/governorates')) {
          return Promise.resolve(
            jsonResponse([
              {
                id: 1,
                name: 'إب',
                is_active: true,
                created_at: '2026-12-01T00:00:00Z',
                updated_at: '2026-12-01T00:00:00Z',
              },
            ]),
          );
        }
        if (url.includes('/api/v1/governorates/1/districts')) {
          return Promise.resolve(
            jsonResponse([
              {
                id: 10,
                governorate_id: 1,
                name: 'الظهار',
                is_active: true,
                created_at: '2026-12-01T00:00:00Z',
                updated_at: '2026-12-01T00:00:00Z',
              },
            ]),
          );
        }
        if (url.endsWith('/api/v1/auth/register')) {
          return Promise.resolve(
            jsonResponse({
              access: 'reg-token-1',
              user: {
                id: 2,
                email: 'newuser@example.com',
                full_name: 'أبرار محمد',
                district_id: 10,
                is_superuser: false,
                admin_permissions: [],
                owned_store_ids: [],
                employee_stores: [],
                admin_two_factor_verified: false,
              },
            }),
          );
        }
        return Promise.resolve(jsonResponse({ count: 0, results: [] }));
      });

    renderApp('/register');

    const governorateSelect = await screen.findByLabelText('المحافظة');
    fireEvent.change(governorateSelect, { target: { value: '1' } });

    const districtSelect = await screen.findByLabelText('المديرية');
    await waitFor(() => {
      expect(
        screen.getByRole('option', { name: 'الظهار' }),
      ).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText('الاسم الكامل'), {
      target: { value: 'أبرار محمد' },
    });
    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), {
      target: { value: 'NEWUSER@EXAMPLE.COM' },
    });
    fireEvent.change(screen.getByLabelText('كلمة المرور'), {
      target: { value: 'StrongPass123' },
    });
    fireEvent.change(screen.getByLabelText('تأكيد كلمة المرور'), {
      target: { value: 'StrongPass123' },
    });
    fireEvent.change(districtSelect, { target: { value: '10' } });

    fireEvent.click(screen.getByRole('button', { name: 'إنشاء الحساب' }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'منصة سوق الأسر المنتجة' }),
      ).toBeTruthy();
    });

    const registerCall = fetchSpy.mock.calls.find(([reqUrl]) =>
      String(reqUrl).endsWith('/api/v1/auth/register'),
    );
    expect(registerCall).toBeTruthy();
    const body = JSON.parse(String(registerCall?.[1]?.body)) as Record<
      string,
      unknown
    >;
    expect(body).toEqual({
      email: 'newuser@example.com',
      full_name: 'أبرار محمد',
      password: 'StrongPass123',
      district_id: 10,
    });
    expect('role' in body).toBe(false);
    expect('governorate_id' in body).toBe(false);
  });

  it('يسجل الدخول ويوجه المشرف غير المتحقق أمنيًا نحو /admin/security عند دخول الإدارة', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/google/config')) {
        return Promise.resolve(jsonResponse({ client_id: '', enabled: false }));
      }
      if (url.endsWith('/api/v1/auth/login')) {
        return Promise.resolve(jsonResponse({ access: 'login-token' }));
      }
      if (url.endsWith('/api/v1/auth/me')) {
        return Promise.resolve(
          jsonResponse({
            id: 9,
            email: 'admin@example.com',
            full_name: 'مشرف المنصة',
            district_id: 10,
            is_superuser: false,
            admin_permissions: ['manage_stores'],
            owned_store_ids: [],
            employee_stores: [],
            admin_two_factor_verified: false,
          }),
        );
      }
      return Promise.resolve(jsonResponse({ count: 0, results: [] }));
    });

    renderApp('/login');

    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), {
      target: { value: 'admin@example.com' },
    });
    fireEvent.change(screen.getByLabelText('كلمة المرور'), {
      target: { value: 'AdminPass123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'تسجيل الدخول' }));

    await waitFor(() => {
      expect(tokenStorage.getAccess()).toBe('login-token');
    });

    fireEvent.click(await screen.findByRole('link', { name: 'حسابي' }));
    expect(
      (await screen.findByRole('link', { name: 'لوحة الإدارة' })).getAttribute(
        'href',
      ),
    ).toBe('/admin/security');
  });

  it('يعرض خطأ مع زر إعادة المحاولة عند تعذر تحميل المحافظات في التسجيل', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({ message: 'خطأ مؤقت' }, 503),
    );

    renderApp('/register');

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain(
        'تعذر تحميل قائمة المحافظات.',
      );
    });
    expect(
      screen.getByRole('button', { name: 'إعادة المحاولة' }),
    ).toBeTruthy();
  });

  it('يتيح للمستخدم تعديل اسمه ومديريته في صفحة الملف الشخصي', async () => {
    tokenStorage.setAccess('profile-token');

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';

        if (url.endsWith('/api/v1/auth/me') && method === 'GET') {
          return Promise.resolve(
            jsonResponse({
              id: 5,
              email: 'athari@example.com',
              full_name: 'عذاري عصام',
              district_id: 10,
              district_name: 'الظهار',
              governorate_id: 1,
              governorate_name: 'إب',
              is_superuser: false,
              admin_permissions: [],
              owned_store_ids: [],
              employee_stores: [],
              admin_two_factor_verified: false,
            }),
          );
        }

        if (url.endsWith('/api/v1/stores/following')) {
          return Promise.resolve(jsonResponse({ count: 0, results: [] }));
        }

        if (url.endsWith('/api/v1/governorates')) {
          return Promise.resolve(
            jsonResponse([
              {
                id: 1,
                name: 'إب',
                is_active: true,
                created_at: '2026-12-01T00:00:00Z',
                updated_at: '2026-12-01T00:00:00Z',
              },
            ]),
          );
        }

        if (url.includes('/api/v1/governorates/1/districts')) {
          return Promise.resolve(
            jsonResponse([
              {
                id: 10,
                governorate_id: 1,
                name: 'الظهار',
                is_active: true,
                created_at: '2026-12-01T00:00:00Z',
                updated_at: '2026-12-01T00:00:00Z',
              },
              {
                id: 11,
                governorate_id: 1,
                name: 'المشنة',
                is_active: true,
                created_at: '2026-12-01T00:00:00Z',
                updated_at: '2026-12-01T00:00:00Z',
              },
            ]),
          );
        }

        if (url.endsWith('/api/v1/auth/me') && method === 'PATCH') {
          return Promise.resolve(
            jsonResponse({
              id: 5,
              email: 'athari@example.com',
              full_name: 'عذاري القفاف',
              district_id: 11,
              district_name: 'المشنة',
              governorate_id: 1,
              governorate_name: 'إب',
              is_superuser: false,
              admin_permissions: [],
              owned_store_ids: [],
              employee_stores: [],
              admin_two_factor_verified: false,
            }),
          );
        }

        return Promise.resolve(jsonResponse({}));
      });

    renderApp('/profile');

    const settingsGear = await screen.findByRole('link', {
      name: 'الإعدادات',
    });
    fireEvent.click(settingsGear);

    expect(
      await screen.findByRole('heading', { name: 'الإعدادات' }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole('link', { name: /تعديل بيانات الحساب/ }),
    );

    const nameInput = await screen.findByLabelText('الاسم الكامل');
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'المشنة' })).toBeTruthy();
    });

    fireEvent.change(nameInput, { target: { value: 'عذاري القفاف' } });
    fireEvent.change(screen.getByLabelText('المديرية'), {
      target: { value: '11' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ التعديلات' }));

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain(
        'تم تحديث بيانات الملف الشخصي بنجاح.',
      );
    });

    const patchCall = fetchSpy.mock.calls.find(
      ([reqUrl, reqInit]) =>
        String(reqUrl).endsWith('/api/v1/auth/me') &&
        reqInit?.method === 'PATCH',
    );
    expect(patchCall).toBeTruthy();
    expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({
      full_name: 'عذاري القفاف',
      district_id: 11,
    });
  });
});