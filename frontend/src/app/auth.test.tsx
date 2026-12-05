import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tokenStorage } from '../api/tokenStorage';
import { AuthProvider } from './auth';
import { useAuth } from './useAuth';

function AuthProbe() {
  const { user, profile, isAuthenticated, isInitializing, signOut } =
    useAuth();

  if (isInitializing) {
    return <div>loading-session</div>;
  }

  return (
    <div>
      <span data-testid="status">
        {isAuthenticated ? 'authenticated' : 'guest'}
      </span>
      <span data-testid="name">{user?.name ?? ''}</span>
      <span data-testid="email">{profile?.email ?? ''}</span>
      <button type="button" onClick={signOut}>
        logout
      </button>
    </div>
  );
}

describe('AuthProvider session lifecycle', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('يبدأ كزائر فورًا عند عدم وجود access_token', () => {
    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );

    expect(screen.getByTestId('status').textContent).toBe('guest');
  });

  it('يجلب auth/me تلقائيًا عند وجود access_token ويمسح التوكن عند الخروج', async () => {
    tokenStorage.setAccess('valid-token');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 7,
          email: 'athari@example.com',
          full_name: 'عذاري',
          district_id: 10,
          is_superuser: false,
          admin_permissions: [],
          owned_store_ids: [11],
          employee_stores: [],
          admin_two_factor_verified: false,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('status').textContent).toBe('authenticated');
    });
    expect(screen.getByTestId('name').textContent).toBe('عذاري');
    expect(screen.getByTestId('email').textContent).toBe('athari@example.com');

    act(() => {
      screen.getByRole('button', { name: 'logout' }).click();
    });

    expect(screen.getByTestId('status').textContent).toBe('guest');
    expect(tokenStorage.getAccess()).toBeNull();
  });

  it('يمسح التوكن الفاسد إذا فشل طلب auth/me عند البدء', async () => {
    tokenStorage.setAccess('expired-token');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: 'Invalid token' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('status').textContent).toBe('guest');
    });
    expect(tokenStorage.getAccess()).toBeNull();
  });
});