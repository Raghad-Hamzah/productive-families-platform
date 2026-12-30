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

describe('Store pages (List, Details, Create)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('يعرض قائمة المتاجر بصيغة PaginatedResponse ويدعم التصفية بالمحافظة والبحث', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input) => {
        const url = String(input);
        if (url.includes('/api/v1/governorates')) {
          return Promise.resolve(
            jsonResponse({
              count: 1,
              next: null,
              previous: null,
              results: [
                {
                  id: 1,
                  name: 'إب',
                  is_active: true,
                  created_at: '2026-12-01T00:00:00Z',
                  updated_at: '2026-12-01T00:00:00Z',
                },
              ],
            }),
          );
        }

        return Promise.resolve(
          jsonResponse({
            count: 1,
            next: null,
            previous: null,
            results: [
              {
                id: 10,
                owner_id: 2,
                name: 'مطبخ أم سارة',
                description: 'أكلات منزلية لذيذة',
                district_id: 10,
                district_name: 'الظهار',
                governorate_id: 1,
                governorate_name: 'إب',
                status: 'approved',
                is_active: true,
                created_at: '2026-12-05T00:00:00Z',
                updated_at: '2026-12-05T00:00:00Z',
              },
            ],
          }),
        );
      });

    renderApp('/stores');

    expect(await screen.findByText('مطبخ أم سارة')).toBeTruthy();

    const ibbChip = await screen.findByRole('button', { name: 'إب' });
    fireEvent.click(ibbChip);

    await waitFor(() => {
      expect(
        fetchSpy.mock.calls.some(([url]) =>
          String(url).includes('governorate_id=1'),
        ),
      ).toBe(true);
    });
  });

  it('يعرض تفاصيل المتجر العامة وتبويبات المنتجات والعروض', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/api/v1/stores/25')) {
        return Promise.resolve(
          jsonResponse({
            id: 25,
            owner_id: 4,
            name: 'لمسة للهدايا والتوزيعات',
            description: 'هدايا وتوزيعات بكل حب',
            district_id: 10,
            district_name: 'الظهار',
            governorate_name: 'إب',
            address: 'شارع تعز',
            status: 'approved',
            is_active: true,
            created_at: '2026-12-05T00:00:00Z',
            updated_at: '2026-12-05T00:00:00Z',
          }),
        );
      }
      return Promise.resolve(jsonResponse({ count: 0, results: [] }));
    });

    renderApp('/stores/25');

    expect(
      await screen.findByRole('heading', { name: 'لمسة للهدايا والتوزيعات' }),
    ).toBeTruthy();
    expect(screen.queryByText('متجر معتمد')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'العروض' }));
    expect(await screen.findByText('لا توجد عروض نشطة لهذا المتجر')).toBeTruthy();
  });

  it('ينشئ متجرًا جديدًا ويحدّث الجلسة ليسمح للمالك بدخول /store', async () => {
    tokenStorage.setAccess('owner-token');

    let meCallCount = 0;
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((input, init) => {
        const url = String(input);

        if (url.endsWith('/api/v1/auth/me')) {
          meCallCount += 1;
          return Promise.resolve(
            jsonResponse({
              id: 7,
              email: 'owner@example.com',
              full_name: 'سارة محمد',
              district_id: 10,
              is_superuser: false,
              admin_permissions: [],
              owned_store_ids: meCallCount > 1 ? [33] : [],
              employee_stores: [],
              admin_two_factor_verified: false,
            }),
          );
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

        if (url.endsWith('/api/v1/stores/my')) {
          return Promise.resolve(
            jsonResponse([
              {
                id: 33,
                owner_id: 7,
                name: 'مخبز سارة',
                description: 'مخبوزات طازجة',
                district_id: 10,
                address: 'الظهار',
                status: 'pending',
                is_active: true,
                created_at: '2026-12-06T00:00:00Z',
                updated_at: '2026-12-06T00:00:00Z',
              },
            ]),
          );
        }

        if (url.endsWith('/api/v1/stores/33')) {
          return Promise.resolve(
            jsonResponse({
              id: 33,
              owner_id: 7,
              name: 'مخبز سارة',
              description: 'مخبوزات طازجة',
              district_id: 10,
              address: 'الظهار',
              status: 'pending',
              is_active: true,
              created_at: '2026-12-06T00:00:00Z',
              updated_at: '2026-12-06T00:00:00Z',
            }),
          );
        }

        if (
          url.includes('/verification-documents') ||
          url.includes('/employees')
        ) {
          return Promise.resolve(jsonResponse([]));
        }

        if (url.endsWith('/api/v1/stores') && init?.method === 'POST') {
          return Promise.resolve(
            jsonResponse(
              {
                id: 33,
                owner_id: 7,
                name: 'مخبز سارة',
                description: 'مخبوزات طازجة',
                district_id: 10,
                address: 'الظهار',
                status: 'pending',
                is_active: true,
                created_at: '2026-12-06T00:00:00Z',
                updated_at: '2026-12-06T00:00:00Z',
              },
              201,
            ),
          );
        }

        return Promise.resolve(jsonResponse({}));
      });

    renderApp('/stores/new');

    const nameInput = await screen.findByLabelText('اسم المتجر *');
    fireEvent.change(nameInput, { target: { value: 'مخبز سارة' } });
    fireEvent.change(screen.getByLabelText('وصف المتجر'), {
      target: { value: 'مخبوزات طازجة' },
    });

    const govSelect = await screen.findByLabelText('المحافظة');
    fireEvent.change(govSelect, { target: { value: '1' } });

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'الظهار' })).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('المديرية'), {
      target: { value: '10' },
    });

    fireEvent.click(screen.getByRole('checkbox'));

    fireEvent.click(
      screen.getByRole('button', { name: 'إرسال طلب فتح المتجر' }),
    );

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'مخبز سارة' }),
      ).toBeTruthy();
      expect(
        screen.getByRole('link', { name: 'لوحة المتجر' }),
      ).toBeTruthy();
    });

    const postCall = fetchSpy.mock.calls.find(
      ([u, reqInit]) =>
        String(u).endsWith('/api/v1/stores') && reqInit?.method === 'POST',
    );
    expect(postCall).toBeTruthy();
    expect(meCallCount).toBeGreaterThanOrEqual(2);
  });
});