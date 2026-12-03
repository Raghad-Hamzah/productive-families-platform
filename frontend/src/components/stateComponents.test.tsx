import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { LoadingState } from './LoadingState';

describe('مكونات الحالات المشتركة', () => {
  it('يعرض حالة التحميل باللغة العربية', () => {
    render(<LoadingState />);

    const loadingState = screen.getByRole('status');

    expect(loadingState.textContent).toContain('جارٍ التحميل...');
  });

  it('يعرض الحالة الفارغة بالعنوان والوصف الافتراضيين', () => {
    render(<EmptyState />);

    const title = screen.getByRole('heading', {
      name: 'لا توجد بيانات',
    });

    const description = screen.getByText('لا توجد نتائج لعرضها حاليًا.');

    expect(title).toBeTruthy();
    expect(description).toBeTruthy();
  });

  it('يعرض الخطأ ويستدعي إعادة المحاولة', () => {
    const onRetry = vi.fn();

    render(
      <ErrorState
        message="حدث خطأ في الاتصال بالخادم"
        onRetry={onRetry}
      />,
    );

    const errorState = screen.getByRole('alert');
    expect(errorState.textContent).toContain(
      'حدث خطأ في الاتصال بالخادم',
    );

    const retryButton = screen.getByRole('button', {
      name: 'إعادة المحاولة',
    });

    fireEvent.click(retryButton);

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
