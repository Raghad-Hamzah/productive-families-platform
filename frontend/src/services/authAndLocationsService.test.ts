import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError, apiClient } from '../api/apiClient';
import { tokenStorage } from '../api/tokenStorage';
import {
  getMe,
  login,
  logout,
  register,
  updateMe,
} from './authService';
import {
  getDistrictsByGovernorate,
  getGovernorates,
} from './locationsService';

function createJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('locationsService and authService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('يجلب المحافظات الفعالة سواء رجعت كمصفوفة أو بصيغة PaginatedResponse', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        createJsonResponse({
          count: 2,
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
            {
              id: 2,
              name: 'محافظة معطلة',
              is_active: false,
              created_at: '2026-12-01T00:00:00Z',
              updated_at: '2026-12-01T00:00:00Z',
            },
          ],
        }),
      );

    const governorates = await getGovernorates();

    expect(fetchSpy).toHaveBeenCalledWith(
      'http://localhost:8000/api/v1/governorates',
      expect.any(Object),
    );
    expect(governorates).toHaveLength(1);
    expect(governorates[0].name).toBe('إب');
  });

  it('يجلب المديريات الفعالة التابعة للمحافظة ويرفض المعرف غير الصالح', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      createJsonResponse([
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

    const districts = await getDistrictsByGovernorate(1);
    expect(districts).toHaveLength(1);
    expect(districts[0].name).toBe('الظهار');

    await expect(getDistrictsByGovernorate(0)).rejects.toThrow(
      'معرّف المحافظة غير صالح',
    );
  });

  it('يرسل بيانات التسجيل المعتمدة فقط بدون role أو governorate_id', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(createJsonResponse({ access: 'tok-reg' }, 201));

    const result = await register({
      email: '  USER@Example.com ',
      full_name: '  عذاري عصام  ',
      password: 'StrongPassword123!',
      district_id: 10,
    });

    const [, init] = fetchSpy.mock.calls[0];
    const sentPayload = JSON.parse(String(init?.body)) as Record<
      string,
      unknown
    >;

    expect(sentPayload).toEqual({
      email: 'user@example.com',
      full_name: 'عذاري عصام',
      password: 'StrongPassword123!',
      district_id: 10,
    });
    expect('role' in sentPayload).toBe(false);
    expect('governorate_id' in sentPayload).toBe(false);
    expect(result.accessToken).toBe('tok-reg');
    expect(tokenStorage.getAccess()).toBe('tok-reg');
  });

  it('يحفظ التوكن عند login ويحوّل استجابة auth/me إلى SessionUser بدقة', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        createJsonResponse({
          access: 'jwt-access-123',
          refresh: 'jwt-refresh-456',
        }),
      )
      .mockResolvedValueOnce(
        createJsonResponse({
          id: 5,
          email: 'athari@example.com',
          full_name: 'عذاري',
          district: {
            id: 10,
            name: 'الظهار',
            governorate: { id: 1, name: 'إب' },
          },
          is_superuser: false,
          admin_permissions: ['manage_stores', 'invalid_perm'],
          owned_stores: [{ id: 101, name: 'مطبخ الخير', status: 'approved' }],
          employee_stores: [
            {
              store_id: 202,
              employment_status: 'active',
              permissions: ['manage_products', 'manage_employees'],
            },
            {
              store_id: 303,
              employment_status: 'pending',
              permissions: ['manage_orders'],
            },
          ],
          has_two_factor_enabled: true,
          admin_two_factor_verified: false,
          last_login: '2026-12-08T19:00:00Z',
          created_at: '2026-12-01T10:00:00Z',
          updated_at: '2026-12-08T19:00:00Z',
        }),
      );

    const authResult = await login({
      email: 'Athari@Example.com',
      password: 'Password123!',
    });
    expect(authResult.accessToken).toBe('jwt-access-123');
    expect(tokenStorage.getAccess()).toBe('jwt-access-123');

    const me = await getMe();
    expect(me.districtId).toBe(10);
    expect(me.districtName).toBe('الظهار');
    expect(me.governorateId).toBe(1);
    expect(me.governorateName).toBe('إب');
    expect(me.hasTwoFactorEnabled).toBe(true);
    expect(me.lastLogin).toBe('2026-12-08T19:00:00Z');
    expect(me.createdAt).toBe('2026-12-01T10:00:00Z');
    expect(me.updatedAt).toBe('2026-12-08T19:00:00Z');
    expect(me.sessionUser).toEqual({
      id: 5,
      name: 'عذاري',
      isSuperuser: false,
      adminPermissions: ['manage_stores'],
      ownedStoreIds: [101],
      employeeStores: [
        {
          storeId: 202,
          employmentStatus: 'active',
          permissions: ['manage_products'],
        },
      ],
      adminTwoFactorVerified: false,
      adminPasswordVerified: false,
      hasAdminPassword: false,
      mustChangeAdminPassword: false,
    });

    logout();
    expect(tokenStorage.getAccess()).toBeNull();
  });

  it('يدعم updateMe عبر PATCH ويستخرج أخطاء الحقول من ApiClientError', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        createJsonResponse({
          id: 5,
          email: 'athari@example.com',
          full_name: 'عذاري المحدّثة',
          district_id: 12,
        }),
      )
      .mockResolvedValueOnce(
        createJsonResponse(
          {
            code: 'validation_error',
            message: 'بيانات غير صالحة',
            details: {
              email: ['البريد مستخدم مسبقًا'],
            },
          },
          400,
        ),
      );

    const updated = await updateMe({
      full_name: ' عذاري المحدّثة ',
      district_id: 12,
    });
    expect(updated.fullName).toBe('عذاري المحدّثة');
    expect(updated.districtId).toBe(12);

    await expect(apiClient('/api/v1/auth/register')).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 400,
      code: 'validation_error',
      message: 'بيانات غير صالحة',
      fieldErrors: {
        email: ['البريد مستخدم مسبقًا'],
      },
    } satisfies Partial<ApiClientError>);

    tokenStorage.clear();
  });
});