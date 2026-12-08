import { afterEach, describe, expect, it, vi } from 'vitest';
import { tokenStorage } from '../api/tokenStorage';
import {
  createAdminTwoFactorChallenge,
  enableAdminTwoFactor,
  grantSupervisorPermission,
  listAdminStores,
  listAdminVerificationDocuments,
  listAuditLogs,
  listSupervisorPermissions,
  reviewAdminStore,
  reviewAdminVerificationDocument,
  setupAdminTwoFactor,
  updateSupervisorPermission,
  verifyAdminTwoFactorChallenge,
} from './adminService';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('adminService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('يدير دورة 2FA الكاملة (setup / enable / challenge / verify) ويحدّث التوكن والجلسة', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse({
          provisioning_uri: 'otpauth://totp/Lamma:admin@example.com?secret=ABC',
          manual_secret: 'ABCDEF123456',
          is_enabled: false,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          is_enabled: true,
          admin_two_factor_verified: true,
          access: 'enable-verified-jwt',
          refresh: 'enable-refresh-jwt',
          user: {
            id: 1,
            email: 'admin@example.com',
            full_name: 'المدير العام',
            district_id: 10,
            is_superuser: true,
            admin_permissions: [],
            has_two_factor_enabled: true,
            admin_two_factor_verified: true,
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          challenge_id: 55,
          expires_at: '2026-12-08T20:10:00Z',
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          admin_two_factor_verified: true,
          access: 'upgraded-admin-jwt',
          refresh: 'upgraded-refresh-jwt',
          user: {
            id: 1,
            email: 'admin@example.com',
            full_name: 'المدير العام',
            district_id: 10,
            is_superuser: true,
            admin_permissions: [],
            has_two_factor_enabled: true,
            admin_two_factor_verified: true,
          },
        }),
      );

    const setup = await setupAdminTwoFactor();
    expect(setup.manual_secret).toBe('ABCDEF123456');

    const enabled = await enableAdminTwoFactor('123456');
    expect(enabled.isEnabled).toBe(true);
    expect(enabled.verified).toBe(true);
    expect(tokenStorage.getAccess()).toBe('enable-verified-jwt');

    const challenge = await createAdminTwoFactorChallenge();
    expect(challenge.challenge_id).toBe(55);

    const verified = await verifyAdminTwoFactorChallenge(55, '654321');
    expect(verified.verified).toBe(true);
    expect(verified.me?.sessionUser.adminTwoFactorVerified).toBe(true);
    expect(tokenStorage.getAccess()).toBe('upgraded-admin-jwt');
    expect(tokenStorage.getRefresh()).toBe('upgraded-refresh-jwt');
    expect(JSON.parse(String(fetchSpy.mock.calls[2][1]?.body))).toEqual({
      purpose: 'admin_panel',
    });
  });

  it('يجلب ويراجع المتاجر والوثائق وصلاحيات المشرفين وسجل التدقيق بحقل status', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse([
          {
            id: 10,
            owner_id: 2,
            name: 'مطبخ أم سارة',
            district_id: 10,
            status: 'pending',
          },
        ]),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          id: 10,
          owner_id: 2,
          name: 'مطبخ أم سارة',
          district_id: 10,
          status: 'rejected',
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse([
          {
            id: 4,
            store_id: 10,
            document_type: 'identity',
            status: 'pending',
            file: 'private/id.pdf',
          },
        ]),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          id: 4,
          store_id: 10,
          document_type: 'identity',
          status: 'approved',
          file: 'private/id.pdf',
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse([
          {
            id: 7,
            user_id: 3,
            user_email: 'sup@example.com',
            permission_code: 'manage_stores',
            granted_by_id: 1,
            is_active: true,
          },
        ]),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          {
            id: 8,
            user_id: 4,
            user_email: 'new-sup@example.com',
            permission_code: 'manage_verification_documents',
            granted_by_id: 1,
            is_active: true,
          },
          201,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          id: 8,
          user_id: 4,
          permission_code: 'manage_verification_documents',
          granted_by_id: 1,
          is_active: false,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse([
          {
            id: 99,
            actor_id: 1,
            action: 'store_reviewed',
            target_type: 'Store',
            target_id: 10,
            created_at: '2026-12-08T20:00:00Z',
          },
        ]),
      );

    const stores = await listAdminStores('pending');
    expect(stores).toHaveLength(1);

    const reviewedStore = await reviewAdminStore(10, {
      status: 'rejected',
      review_note: 'بيانات المتجر ناقصة',
    });
    expect(reviewedStore.status).toBe('rejected');
    expect(JSON.parse(String(fetchSpy.mock.calls[1][1]?.body))).toEqual({
      status: 'rejected',
      review_note: 'بيانات المتجر ناقصة',
    });

    const docs = await listAdminVerificationDocuments('pending');
    expect(docs).toHaveLength(1);

    const reviewedDoc = await reviewAdminVerificationDocument(4, {
      status: 'approved',
    });
    expect(reviewedDoc.status).toBe('approved');
    expect(JSON.parse(String(fetchSpy.mock.calls[3][1]?.body))).toEqual({
      status: 'approved',
    });

    const perms = await listSupervisorPermissions();
    expect(perms[0].permission_code).toBe('manage_stores');

    const granted = await grantSupervisorPermission({
      email: 'NEW-SUP@Example.com',
      permission_code: 'manage_verification_documents',
    });
    expect(granted.permission_code).toBe('manage_verification_documents');

    const toggled = await updateSupervisorPermission(8, false);
    expect(toggled.is_active).toBe(false);

    const logs = await listAuditLogs();
    expect(logs[0].action).toBe('store_reviewed');
  });
});