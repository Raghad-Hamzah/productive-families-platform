import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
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

describe('HomePage exact design & behavior', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('يخفي السلة والإشعارات للزائر، ولا يبحث عند الضغط بدون نص، ويبحث عن المنتجات بالنص وبالصورة', async () => {
    renderApp('/');

    expect(screen.queryByRole('button', { name: 'الإشعارات' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'سلة التسوق' })).toBeNull();

    expect(screen.getByRole('link', { name: 'اكتشف' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'العروض' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'المفضلة' })).toBeTruthy();

    // بحث فارغ لا يفعل شيئًا ولا ينتقل
    fireEvent.click(screen.getByRole('button', { name: 'بحث' }));
    expect(screen.getByText('نسق مناسبتك')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'نتائج البحث عن المنتجات' })).toBeNull();

    // بحث نصي عن منتج يفتح صفحة البحث الجغرافي
    fireEvent.change(screen.getByLabelText('ابحث عن منتج'), {
      target: { value: 'ورق عنب' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'بحث' }));

    expect(
      await screen.findByRole('heading', { name: 'نتائج البحث عن المنتجات' }),
    ).toBeTruthy();
    expect(screen.getByText('نتائج البحث عن: «ورق عنب»')).toBeTruthy();
    expect(screen.getByRole('button', { name: /المحافظة/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /نطاق السعر/ })).toBeTruthy();

    cleanup();

    // اختيار صورة من المعرض يفتح نتائج البحث بالصورة
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:gallery-sample');
    renderApp('/');
    const galleryInput = screen.getByLabelText('اختيار صورة للبحث');
    const photo = new File(['img'], 'cake.jpg', { type: 'image/jpeg' });
    fireEvent.change(galleryInput, { target: { files: [photo] } });

    expect(
      await screen.findByRole('heading', { name: 'نتائج البحث بالصورة' }),
    ).toBeTruthy();
    expect(screen.getByText('الصورة المختارة: cake.jpg')).toBeTruthy();
  });

  it('يظهر السلة والإشعارات معطلتين للمستخدم المسجل دخوله فقط', async () => {
    tokenStorage.setAccess('member-token');
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/api/v1/auth/me')) {
        return Promise.resolve(
          jsonResponse({
            id: 11,
            email: 'user@example.com',
            full_name: 'سارة',
            district_id: 1,
            district_name: 'الظهار',
            governorate_name: 'إب',
          }),
        );
      }
      if (url.includes('/api/v1/campaigns/active')) {
        return Promise.resolve(jsonResponse({ detail: 'not found' }, 404));
      }
      return Promise.resolve(jsonResponse({ count: 0, results: [] }));
    });

    renderApp('/');

    const bellButtons = await screen.findAllByRole('button', { name: 'الإشعارات' });
    const cartButtons = await screen.findAllByRole('button', { name: 'سلة التسوق' });
    expect(bellButtons.length).toBeGreaterThan(0);
    expect(cartButtons.length).toBeGreaterThan(0);
    expect((bellButtons[0] as HTMLButtonElement).disabled).toBe(true);
    expect((cartButtons[0] as HTMLButtonElement).disabled).toBe(true);
  });

  it('يفعّل بانر نسق مناسبتك والاقتراحات الذكية لتفتح صفحة المنسّق الذكي /coordinator', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse({ count: 0, results: [] }),
    );

    renderApp('/');

    const bannerBtn = screen.getByRole('button', {
      name: 'نسق مناسبتك',
    }) as HTMLButtonElement;
    expect(bannerBtn.disabled).toBe(false);
    fireEvent.click(bannerBtn);

    expect(
      await screen.findByRole('heading', { name: 'المُنسّق الذكي — نتاج AI' }),
    ).toBeTruthy();

    cleanup();
    renderApp('/');

    const engagementSuggestion = screen.getByRole('button', {
      name: 'أريد منسق قريب لحفلة الخطوبة',
    }) as HTMLButtonElement;
    expect(engagementSuggestion.disabled).toBe(false);
    fireEvent.click(engagementSuggestion);

    expect(
      await screen.findByRole('heading', { name: 'المُنسّق الذكي — نتاج AI' }),
    ).toBeTruthy();
    expect(screen.getByText('أريد تنسيق مناسبة خطوبة')).toBeTruthy();
    expect(screen.getByText(/كم الميزانية التقريبية وبأي عملة/)).toBeTruthy();
  });
});