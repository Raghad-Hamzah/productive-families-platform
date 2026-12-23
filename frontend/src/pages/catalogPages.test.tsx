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

const SAMPLE_PRODUCT = {
  id: 42,
  store_id: 7,
  store_name: 'مطبخ البركة',
  store_is_verified: true,
  store_district_id: 2,
  store_district_name: 'الظهار',
  store_governorate_id: 1,
  store_governorate_name: 'إب',
  category_id: 3,
  category_name: 'معجنات',
  name: 'معجنات بالعسل والحبة السوداء',
  description: 'وصف طازج للمنتج',
  price: '3500.00',
  currency: 'YER',
  quantity: 12,
  availability_status: 'active',
  is_active: true,
  primary_image: '/images/hero-banner.jpg',
  primary_thumbnail: '/images/hero-banner.jpg',
  payment_options: 'cash_on_delivery',
  created_at: '2026-12-10T00:00:00Z',
  updated_at: '2026-12-10T00:00:00Z',
};

describe('v0.3 Catalog, Search, ProductDetails, StoreProducts & Categories', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
    tokenStorage.clear();
  });

  it('يعرض /products بدون خلط العروض ويفصل /search بالترتيب الجغرافي وفلاتر السعر بالعملة أولًا', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v1/categories')) {
        return jsonResponse({
          count: 1,
          next: null,
          previous: null,
          results: [
            {
              id: 3,
              name: 'معجنات',
              description: '',
              is_active: true,
              created_at: '2026-12-10T00:00:00Z',
              updated_at: '2026-12-10T00:00:00Z',
            },
          ],
        });
      }
      if (url.includes('/api/v1/governorates')) {
        return jsonResponse([]);
      }
      if (url.includes('/api/v1/products') || url.includes('/api/v1/search')) {
        return jsonResponse({
          count: 1,
          next: null,
          previous: null,
          results: [SAMPLE_PRODUCT],
        });
      }
      return jsonResponse({});
    });

    renderApp('/products');

    expect(await screen.findByText('معجنات بالعسل والحبة السوداء')).toBeTruthy();
    expect(screen.queryByText('عرض خاص')).toBeNull();
    expect(screen.getByRole('button', { name: 'معجنات' })).toBeTruthy();

    cleanup();
    renderApp('/search?q=عسل');

    expect(
      await screen.findByText('معجنات بالعسل والحبة السوداء'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'نطاق السعر' }));
    const minInput = screen.getByLabelText('من') as HTMLInputElement;
    expect(minInput.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'ريال يمني YER' }));
    expect(minInput.disabled).toBe(false);
  });

  it('يعرض تفاصيل المنتج مع طرق الدفع الحقيقية ويفتح Lightbox بدون زر المفضلة', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v1/products/42/images')) {
        return jsonResponse([]);
      }
      if (url.includes('/api/v1/products/42')) {
        return jsonResponse(SAMPLE_PRODUCT);
      }
      if (url.includes('/api/v1/stores/7')) {
        return jsonResponse({
          id: 7,
          owner_id: 1,
          name: 'مطبخ البركة',
          district_id: 2,
          status: 'approved',
          is_active: true,
          has_bank_transfer: false,
          created_at: '2026-12-10T00:00:00Z',
          updated_at: '2026-12-10T00:00:00Z',
        });
      }
      return jsonResponse({});
    });

    renderApp('/products/42');

    expect(
      await screen.findByText(/طريقة الدفع \( عند الاستلام \)/),
    ).toBeTruthy();
    expect(screen.queryByText(/دفع نص مقدم/)).toBeNull();

    const fullImgBtn = screen.getByRole('button', {
      name: 'عرض الصورة بالحجم الكامل',
    });
    fireEvent.click(fullImgBtn);

    const lightbox = await screen.findByRole('dialog', {
      name: 'عرض صورة المنتج مكبرة',
    });
    expect(lightbox).toBeTruthy();
    expect(
      lightbox.querySelector('[aria-label="إضافة إلى المفضلة"]'),
    ).toBeNull();
  });

  it('يتيح للأدمن إدارة التصنيفات وإنشاء تصنيف جديد مع معالجة 409', async () => {
    tokenStorage.setAccess('admin-token');

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.includes('/api/v1/auth/me')) {
        return jsonResponse({
          id: 1,
          email: 'admin@nataj.local',
          full_name: 'مدير',
          district_id: 1,
          is_active: true,
          is_verified: true,
          is_superuser: false,
          admin_permissions: ['manage_products'],
          admin_two_factor_verified: true,
          owned_store_ids: [],
          owned_stores: [],
          employee_stores: [],
        });
      }
      if (url.includes('/api/v1/categories') && method === 'GET') {
        return jsonResponse({
          count: 1,
          next: null,
          previous: null,
          results: [
            {
              id: 1,
              name: 'مخبوزات',
              description: 'مخبوزات طازجة',
              is_active: true,
              created_at: '2026-12-10T00:00:00Z',
              updated_at: '2026-12-10T00:00:00Z',
            },
          ],
        });
      }
      if (url.includes('/api/v1/categories') && method === 'POST') {
        return jsonResponse(
          { message: 'يوجد تصنيف مسجل بهذا الاسم مسبقًا.' },
          409,
        );
      }
      return jsonResponse({});
    });

    renderApp('/admin?tab=categories');

    expect(await screen.findByText('مخبوزات')).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: '+ إضافة تصنيف جديد' }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeTruthy();

    fireEvent.change(screen.getByLabelText('اسم التصنيف *'), {
      target: { value: 'مخبوزات' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ التصنيف' }));

    await waitFor(() => {
      expect(
        screen.getByText('يوجد تصنيف مسجل بهذا الاسم مسبقًا.'),
      ).toBeTruthy();
    });
  });
});
