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

describe('Admin 2FA & Admin Dashboard pages', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('يمرر المشرف عبر بوابة 2FA ويمنع الدخول المباشر قبل التحقق الثنائي', async () => {
    tokenStorage.setAccess('supervisor-initial-jwt');

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (url.endsWith('/api/v1/auth/me')) {
        return Promise.resolve(
          jsonResponse({
            id: 3,
            email: 'sup@example.com',
            full_name: 'مشرف المتاجر',
            district_id: 10,
            is_superuser: false,
            admin_permissions: ['manage_stores'],
            has_two_factor_enabled: true,
            admin_two_factor_verified: false,
          }),
        );
      }

      if (url.endsWith('/api/v1/admin/2fa/challenge') && method === 'POST') {
        return Promise.resolve(
          jsonResponse({
            challenge_id: 77,
            expires_at: '2026-12-08T23:55:00Z',
          }, 201),
        );
      }

      if (url.endsWith('/api/v1/admin/2fa/verify') && method === 'POST') {
        return Promise.resolve(
          jsonResponse({
            admin_two_factor_verified: true,
            access: 'supervisor-verified-jwt',
            refresh: 'supervisor-refresh-jwt',
            user: {
              id: 3,
              email: 'sup@example.com',
              full_name: 'مشرف المتاجر',
              district_id: 10,
              is_superuser: false,
              admin_permissions: ['manage_stores'],
              has_two_factor_enabled: true,
              admin_two_factor_verified: true,
            },
          }),
        );
      }

      if (url.includes('/api/v1/admin/stores')) {
        return Promise.resolve(jsonResponse([]));
      }

      return Promise.resolve(jsonResponse({}));
    });

    // دخول مباشر إلى /admin بدون التحقق الثنائي يتم صده إلى الرئيسية
    renderApp('/admin?tab=stores');
    expect(
      await screen.findByRole('heading', { name: 'منصة سوق الأسر المنتجة' }),
    ).toBeTruthy();

    cleanup();

    renderApp('/admin/2fa');
    expect(
      await screen.findByRole('heading', { name: 'التحقق من الهوية الثنائي' }),
    ).toBeTruthy();

    fireEvent.change(screen.getByLabelText('رمز المصادقة (6 أرقام)'), {
      target: { value: '123456' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'تأكيد والدخول للوحة الإدارة' }),
    );

    expect(
      await screen.findByRole('heading', { name: 'نظرة عامة على المنصة' }),
    ).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'المشرفون والصلاحيات' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'سجل التدقيق' })).toBeNull();
    expect(tokenStorage.getAccess()).toBe('supervisor-verified-jwt');
  });

  it('يجبر المدير على إدخال review_note عند الرفض ويدير الوثائق وصلاحيات المشرفين', async () => {
    tokenStorage.setAccess('superuser-verified-jwt');

    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:admin-doc-preview');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    let stores = [
      {
        id: 10,
        owner_id: 2,
        owner_name: 'أم سارة',
        name: 'مطبخ أم سارة',
        description: 'مخبوزات منزلية',
        district_id: 10,
        district_name: 'الظهار',
        governorate_name: 'إب',
        status: 'pending',
        updated_at: '2026-12-08T00:00:00Z',
      },
      {
        id: 11,
        owner_id: 5,
        owner_name: 'ندى',
        name: 'ورود الجوري',
        description: 'تنسيق هدايا',
        district_id: 10,
        district_name: 'الظهار',
        governorate_name: 'إب',
        status: 'approved',
        updated_at: '2026-12-08T00:00:00Z',
      },
    ];

    let permissions = [
      {
        id: 5,
        user_id: 3,
        user_email: 'sup@example.com',
        user_name: 'أمل المشرفة',
        permission_code: 'manage_stores',
        granted_by_id: 1,
        is_active: true,
      },
    ];

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';

        if (url.endsWith('/api/v1/auth/me')) {
          return Promise.resolve(
            jsonResponse({
              id: 1,
              email: 'admin@example.com',
              full_name: 'المدير الرئيسي',
              district_id: 10,
              is_superuser: true,
              admin_permissions: [],
              has_two_factor_enabled: true,
              admin_two_factor_verified: true,
            }),
          );
        }

        if (url.includes('/api/v1/admin/stores') && method === 'GET') {
          const parsedUrl = new URL(url, 'http://localhost');
          const status = parsedUrl.searchParams.get('status');
          const filtered = status
            ? stores.filter((item) => item.status === status)
            : stores;
          return Promise.resolve(jsonResponse(filtered));
        }

        if (url.endsWith('/api/v1/admin/stores/10/review') && method === 'POST') {
          const body = JSON.parse(String(init?.body)) as {
            status: string;
            review_note?: string;
          };
          stores = [
            {
              ...stores[0],
              status: body.status,
              updated_at: '2026-12-08T01:00:00Z',
            },
            ...stores.slice(1),
          ];
          return Promise.resolve(jsonResponse(stores[0]));
        }

        if (url.includes('/api/v1/admin/verification-documents') && method === 'GET') {
          return Promise.resolve(
            jsonResponse([
              {
                id: 4,
                store_id: 10,
                store_name: 'مطبخ أم سارة',
                document_type: 'identity',
                file: '/api/v1/verification-documents/4/file',
                status: 'pending',
                review_note: null,
              },
            ]),
          );
        }

        if (url.endsWith('/api/v1/verification-documents/4/file')) {
          return Promise.resolve(
            new Response('doc-bytes', {
              status: 200,
              headers: { 'Content-Type': 'application/pdf' },
            }),
          );
        }

        if (
          url.endsWith('/api/v1/admin/verification-documents/4/review') &&
          method === 'POST'
        ) {
          return Promise.resolve(
            jsonResponse({
              id: 4,
              store_id: 10,
              store_name: 'مطبخ أم سارة',
              document_type: 'identity',
              file: '/api/v1/verification-documents/4/file',
              status: 'approved',
              review_note: '',
            }),
          );
        }

        if (url.endsWith('/api/v1/admin/supervisor-permissions') && method === 'GET') {
          return Promise.resolve(jsonResponse(permissions));
        }

        if (url.endsWith('/api/v1/admin/supervisor-permissions') && method === 'POST') {
          const body = JSON.parse(String(init?.body)) as {
            email: string;
            permission_code: string;
          };
          const created = {
            id: 6,
            user_id: 4,
            user_email: body.email,
            user_name: 'مشرف جديد',
            permission_code: body.permission_code,
            granted_by_id: 1,
            is_active: true,
          };
          permissions = [...permissions, created];
          return Promise.resolve(jsonResponse(created, 201));
        }

        return Promise.resolve(jsonResponse([]));
      });

    renderApp('/admin?tab=stores');

    expect(await screen.findByText('مطبخ أم سارة')).toBeTruthy();
    await waitFor(() => {
      const kpiSection = screen.getByLabelText('ملخص الحالة الحية');
      expect(kpiSection.textContent).toContain('1متجر معتمد');
      expect(kpiSection.textContent).toContain('1متجر قيد المراجعة');
    });

    // فتح نافذة المراجعة ومحاولة رفض المتجر بدون ملاحظة
    fireEvent.click(screen.getByRole('button', { name: 'مراجعة' }));
    fireEvent.click(await screen.findByRole('button', { name: 'رفض المتجر' }));
    expect(
      await screen.findByText('ملاحظة المراجعة إجبارية عند الرفض'),
    ).toBeTruthy();

    // إدخال ملاحظة الرفض ثم الإرسال
    fireEvent.change(
      screen.getByLabelText('ملاحظة المراجعة (إجبارية عند الرفض)'),
      { target: { value: 'اسم المتجر غير مكتمل' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'رفض المتجر' }));

    await waitFor(() => {
      const reviewCall = fetchSpy.mock.calls.find(([reqUrl]) =>
        String(reqUrl).endsWith('/api/v1/admin/stores/10/review'),
      );
      expect(reviewCall).toBeTruthy();
      expect(JSON.parse(String(reviewCall?.[1]?.body))).toEqual({
        status: 'rejected',
        review_note: 'اسم المتجر غير مكتمل',
      });
    });

    // الانتقال لتبويب وثائق التحقق ومعاينة الملف المحمي ثم الاعتماد
    fireEvent.click(screen.getByRole('tab', { name: /وثائق التحقق والملفات/ }));
    expect(await screen.findByText(/هوية وطنية — مطبخ أم سارة/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'مراجعة' }));
    fireEvent.click(await screen.findByRole('button', { name: 'معاينة الملف المحمي' }));
    expect(
      await screen.findByText('معاينة الوثيقة المحمية #4'),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'اعتماد الوثيقة' }));
    expect(
      await screen.findByText(/تم تحديث حالة الوثيقة/),
    ).toBeTruthy();

    // الانتقال لتبويب صلاحيات المشرفين وإضافة مشرف جديد بالبريد الإلكتروني
    fireEvent.click(screen.getByRole('tab', { name: 'المشرفون والصلاحيات' }));
    expect(await screen.findByText('أمل المشرفة')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'إضافة مشرف جديد' }));
    fireEvent.change(
      await screen.findByLabelText('البريد الإلكتروني للمشرف'),
      { target: { value: 'new-sup@example.com' } },
    );
    fireEvent.change(
      screen.getByLabelText('الصلاحية الإدارية'),
      { target: { value: 'manage_verification_documents' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'منح الصلاحية' }));

    expect(
      await screen.findByText('تم منح الصلاحية للمشرف بنجاح.'),
    ).toBeTruthy();
    expect(await screen.findByText('مشرف جديد')).toBeTruthy();
  });
});