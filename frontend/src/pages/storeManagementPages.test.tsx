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

describe('Store management & employee invitations pages', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('يتيح لمالك المتجر رفع وثيقة تحقق ومعاينتها بالتوكن المحمي ودعوة موظف', async () => {
    tokenStorage.setAccess('owner-token');

    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:protected-preview');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    let docsList: Array<{
      id: number;
      store_id: number;
      document_type: string;
      file: string;
      status: string;
      review_note: string | null;
      created_at: string;
      reviewed_at: string | null;
    }> = [
      {
        id: 4,
        store_id: 10,
        document_type: 'identity',
        file: 'private/id.pdf',
        status: 'rejected',
        review_note: 'الصورة غير واضحة',
        created_at: '2026-12-07T00:00:00Z',
        reviewed_at: '2026-12-07T01:00:00Z',
      },
    ];

    let employeesList: Array<Record<string, unknown>> = [];

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) => {
        const url = String(input);
        const method = init?.method ?? 'GET';

        if (url.endsWith('/api/v1/auth/me')) {
          return Promise.resolve(
            jsonResponse({
              id: 2,
              email: 'owner@example.com',
              full_name: 'أم سارة',
              district_id: 10,
              district_name: 'الظهار',
              governorate_id: 1,
              governorate_name: 'إب',
              owned_stores: [{ id: 10, name: 'مطبخ أم سارة', status: 'pending' }],
              employee_stores: [],
            }),
          );
        }

        if (url.endsWith('/api/v1/stores/my')) {
          return Promise.resolve(
            jsonResponse([
              {
                id: 10,
                owner_id: 2,
                name: 'مطبخ أم سارة',
                description: 'مخبوزات منزلية',
                district_id: 10,
                district_name: 'الظهار',
                governorate_id: 1,
                governorate_name: 'إب',
                status: 'pending',
                is_active: true,
              },
            ]),
          );
        }

        if (url.endsWith('/api/v1/stores/10') && method === 'GET') {
          return Promise.resolve(
            jsonResponse({
              id: 10,
              owner_id: 2,
              name: 'مطبخ أم سارة',
              description: 'مخبوزات منزلية',
              district_id: 10,
              district_name: 'الظهار',
              governorate_id: 1,
              governorate_name: 'إب',
              status: 'pending',
              is_active: true,
              updated_at: '2026-12-07T00:00:00Z',
            }),
          );
        }

        if (url.endsWith('/api/v1/governorates')) {
          return Promise.resolve(
            jsonResponse([{ id: 1, name: 'إب', is_active: true }]),
          );
        }

        if (url.includes('/districts')) {
          return Promise.resolve(
            jsonResponse([
              { id: 10, governorate_id: 1, name: 'الظهار', is_active: true },
            ]),
          );
        }

        if (
          url.endsWith('/api/v1/stores/10/verification-documents') &&
          method === 'GET'
        ) {
          return Promise.resolve(jsonResponse(docsList));
        }

        if (
          url.endsWith('/api/v1/stores/10/verification-documents') &&
          method === 'POST'
        ) {
          const createdDoc = {
            id: 5,
            store_id: 10,
            document_type: 'license',
            file: 'private/license.pdf',
            status: 'pending',
            review_note: null,
            created_at: '2026-12-07T02:00:00Z',
            reviewed_at: null,
          };
          docsList = [createdDoc, ...docsList];
          return Promise.resolve(jsonResponse(createdDoc, 201));
        }

        if (url.endsWith('/api/v1/verification-documents/4/file')) {
          return Promise.resolve(
            new Response('pdf-bytes', {
              status: 200,
              headers: { 'Content-Type': 'application/pdf' },
            }),
          );
        }

        if (url.endsWith('/api/v1/stores/10/employees') && method === 'GET') {
          return Promise.resolve(jsonResponse(employeesList));
        }

        if (url.endsWith('/api/v1/stores/10/employees') && method === 'POST') {
          const body = JSON.parse(String(init?.body)) as {
            email: string;
            permissions: string[];
          };
          const invited = {
            id: 30,
            user_id: 15,
            store_id: 10,
            user_email: body.email,
            employment_status: 'pending',
            permissions: body.permissions,
            updated_at: '2026-12-07T02:00:00Z',
          };
          employeesList = [invited];
          return Promise.resolve(jsonResponse(invited, 201));
        }

        return Promise.resolve(jsonResponse({}));
      });

    renderApp('/store');

    expect(await screen.findByText('لوحة المتجر: مطبخ أم سارة')).toBeTruthy();

    fireEvent.click(screen.getByRole('link', { name: 'التوثيق والحسابات البنكية' }));
    fireEvent.click(await screen.findByRole('tab', { name: /الوثائق المرفوضة/ }));
    expect(await screen.findByText('ملاحظة المراجعة: الصورة غير واضحة')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'معاينة الوثيقة' }));
    expect(
      await screen.findByText('معاينة الوثيقة المحمية #4'),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'رفع وثيقة تحقق' }));
    const fileInput = screen.getByLabelText('ملف الوثيقة');
    const pdfFile = new File(['%PDF-1.4'], 'license.pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(fileInput, { target: { files: [pdfFile] } });
    fireEvent.change(screen.getByLabelText('نوع الوثيقة'), {
      target: { value: 'license' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'رفع الوثيقة' }));

    expect(
      await screen.findByText('تم رفع وثيقة التحقق بنجاح وهي الآن قيد المراجعة.'),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('link', { name: 'العودة' }));
    fireEvent.click(await screen.findByRole('link', { name: 'الفريق والصلاحيات' }));
    fireEvent.click(await screen.findByRole('button', { name: 'إضافة موظف' }));

    expect(screen.queryByText('manage_employees')).toBeNull();
    expect(screen.queryByText('حذف المتجر')).toBeNull();

    fireEvent.change(
      screen.getByLabelText(/البريد الإلكتروني للموظف/),
      {
        target: { value: 'worker@example.com' },
      },
    );
    fireEvent.click(screen.getByRole('button', { name: 'إرسال الدعوة' }));

    expect(
      await screen.findByText('تم إرسال دعوة العمل للموظف بنجاح.'),
    ).toBeTruthy();
    expect(await screen.findByText('worker@example.com')).toBeTruthy();

    const docCall = fetchSpy.mock.calls.find(([reqUrl]) =>
      String(reqUrl).endsWith('/api/v1/verification-documents/4/file'),
    );
    expect((docCall?.[1]?.headers as Headers).get('Authorization')).toBe(
      'Bearer owner-token',
    );
  });

  it('يعزل صلاحيات الموظف لكل متجر ويخفي تبويبات المالك عن الموظف', async () => {
    tokenStorage.setAccess('worker-token');

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);

      if (url.endsWith('/api/v1/auth/me')) {
        return Promise.resolve(
          jsonResponse({
            id: 8,
            email: 'worker@example.com',
            full_name: 'أحمد الموظف',
            district_id: 10,
            owned_stores: [],
            employee_stores: [
              {
                store_id: 10,
                store_name: 'لمّة للهدايا',
                permissions: ['manage_orders'],
                employment_status: 'active',
              },
            ],
          }),
        );
      }

      if (url.endsWith('/api/v1/stores/my')) {
        return Promise.resolve(
          jsonResponse([
            {
              id: 10,
              owner_id: 2,
              name: 'لمّة للهدايا',
              district_id: 10,
              status: 'approved',
              is_active: true,
            },
          ]),
        );
      }

      if (url.endsWith('/api/v1/stores/10')) {
        return Promise.resolve(
          jsonResponse({
            id: 10,
            owner_id: 2,
            name: 'لمّة للهدايا',
            district_id: 10,
            status: 'approved',
            is_active: true,
          }),
        );
      }

      return Promise.resolve(jsonResponse({}));
    });

    renderApp('/store/10');

    expect(await screen.findByText('لوحة المتجر: لمّة للهدايا')).toBeTruthy();
    expect(await screen.findByText('صلاحياتي في هذا المتجر')).toBeTruthy();
    expect(screen.getByText('إدارة الطلبات')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'موظفو المتجر' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'وثائق التحقق' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'بيانات المتجر' })).toBeNull();
  });

  it('يعرض دعوات العمل للمستخدم ويتيح قبول الدعوة وتحديث الجلسة', async () => {
    tokenStorage.setAccess('invitee-token');
    let respondedAction: string | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (url.endsWith('/api/v1/auth/me')) {
        return Promise.resolve(
          jsonResponse({
            id: 9,
            email: 'invitee@example.com',
            full_name: 'هدى',
            district_id: 10,
            owned_stores: [],
            employee_stores:
              respondedAction === 'accept'
                ? [
                    {
                      store_id: 10,
                      store_name: 'لمّة للهدايا',
                      permissions: ['manage_products'],
                      employment_status: 'active',
                    },
                  ]
                : [],
          }),
        );
      }

      if (url.endsWith('/api/v1/employee-invitations')) {
        return Promise.resolve(
          jsonResponse([
            {
              id: 21,
              user_id: 9,
              store_id: 10,
              store_name: 'لمّة للهدايا',
              owner_name: 'سارة',
              employment_status:
                respondedAction === 'accept' ? 'active' : 'pending',
              permissions: ['manage_products'],
            },
          ]),
        );
      }

      if (
        url.endsWith('/api/v1/employee-invitations/21/respond') &&
        method === 'POST'
      ) {
        const body = JSON.parse(String(init?.body)) as {
          action: 'accept' | 'reject';
        };
        respondedAction = body.action;
        return Promise.resolve(
          jsonResponse({
            id: 21,
            user_id: 9,
            store_id: 10,
            store_name: 'لمّة للهدايا',
            employment_status: 'active',
            permissions: ['manage_products'],
          }),
        );
      }

      return Promise.resolve(jsonResponse({}));
    });

    renderApp('/store/invitations');

    expect(await screen.findByText('دعوة عمل بالمتجر')).toBeTruthy();
    expect(await screen.findByText('سارة')).toBeTruthy();
    expect(screen.getByText('إدارة المنتجات')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'قبول الدعوة' }));

    await waitFor(() => {
      expect(respondedAction).toBe('accept');
    });

    expect(
      await screen.findByText('تم قبول دعوة العمل في لمّة للهدايا بنجاح.'),
    ).toBeTruthy();
    expect(
      screen.getAllByRole('link', { name: 'فتح لوحة المتجر' }).length,
    ).toBeGreaterThan(0);
  });

  it('يتيح لمالك المتجر تعطيل المتجر مؤقتًا عبر نافذة التأكيد دون حذفه نهائيًا', async () => {
    tokenStorage.setAccess('owner-token');
    let patchBody: Record<string, unknown> | null = null;
    let isActive = true;

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';

      if (url.endsWith('/api/v1/auth/me')) {
        return Promise.resolve(
          jsonResponse({
            id: 2,
            email: 'owner@example.com',
            full_name: 'أم سارة',
            district_id: 10,
            owned_stores: [{ id: 10, name: 'مطبخ أم سارة', status: 'approved', is_active: isActive }],
            employee_stores: [],
          }),
        );
      }

      if (url.endsWith('/api/v1/stores/my')) {
        return Promise.resolve(
          jsonResponse([
            {
              id: 10,
              owner_id: 2,
              name: 'مطبخ أم سارة',
              district_id: 10,
              status: 'approved',
              is_active: isActive,
            },
          ]),
        );
      }

      if (url.endsWith('/api/v1/stores/10') && method === 'GET') {
        return Promise.resolve(
          jsonResponse({
            id: 10,
            owner_id: 2,
            name: 'مطبخ أم سارة',
            district_id: 10,
            status: 'approved',
            is_active: isActive,
          }),
        );
      }

      if (url.endsWith('/api/v1/stores/10') && method === 'PATCH') {
        patchBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        isActive = Boolean(patchBody.is_active);
        return Promise.resolve(
          jsonResponse({
            id: 10,
            owner_id: 2,
            name: 'مطبخ أم سارة',
            district_id: 10,
            status: 'approved',
            is_active: isActive,
          }),
        );
      }

      return Promise.resolve(jsonResponse({}));
    });

    renderApp('/store/10/details');

    expect(await screen.findByRole('heading', { name: 'تعديل بيانات المتجر' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'تعطيل المتجر مؤقتًا' }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(screen.getByText('تعطيل المتجر')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'تأكيد التعطيل' }));

    await waitFor(() => {
      expect(patchBody).toEqual({ is_active: false });
    });

    expect(
      await screen.findByText(/تم تعطيل المتجر وإخفاؤه مؤقتًا/),
    ).toBeTruthy();
  });
});