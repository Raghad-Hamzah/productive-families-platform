import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../app/auth';
import { AppRoutes } from './AppRoutes';

afterEach(() => {
  cleanup();
});

function renderRoutes(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </MemoryRouter>,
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

  it('يحمي مسار المتجر من المستخدم غير المسجل', () => {
    renderRoutes('/store');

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
