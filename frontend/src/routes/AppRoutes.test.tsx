import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { AuthProvider } from '../app/auth';
import { AppRoutes } from './AppRoutes';

afterEach(() => {
  cleanup();
});

function renderRoutes(initialEntry: string) {
  const testQueryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={testQueryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('App routes', () => {
  it('يعرض الصفحة الرئيسية للمسار الرئيسي', () => {
    renderRoutes('/');

    expect(
      screen.getByRole('heading', {
        name: 'منصة سوق الأسر المنتجة',
      }),
    ).toBeTruthy();
  });

  it('يعرض صفحة تسجيل الدخول للمسار العام', () => {
    renderRoutes('/login');

    expect(
      screen.getByRole('heading', {
        name: 'تسجيل الدخول',
      }),
    ).toBeTruthy();
  });

  it('يعرض صفحة إنشاء الحساب للمسار العام', () => {
    renderRoutes('/register');

    expect(
      screen.getByRole('heading', {
        name: 'إنشاء حساب جديد',
      }),
    ).toBeTruthy();
  });

  it('يحمي مسار المتجر والملف الشخصي من المستخدم غير المسجل', () => {
    renderRoutes('/store');

    expect(
      screen.getByRole('heading', {
        name: 'تسجيل الدخول',
      }),
    ).toBeTruthy();

    cleanup();
    renderRoutes('/profile');

    expect(
      screen.getByRole('heading', {
        name: 'تسجيل الدخول',
      }),
    ).toBeTruthy();
  });

  it('يعرض صفحة عدم العثور للمسار غير الموجود', () => {
    renderRoutes('/unknown-path');

    expect(
      screen.getByRole('heading', {
        name: 'الصفحة غير موجودة',
      }),
    ).toBeTruthy();
  });
});