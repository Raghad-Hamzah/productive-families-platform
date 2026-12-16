import { afterEach, describe, expect, it, vi } from 'vitest';
import { tokenStorage } from '../api/tokenStorage';
import {
  fetchProtectedDocumentBlob,
  inviteStoreEmployee,
  listEmployeeInvitations,
  listStoreEmployees,
  listVerificationDocuments,
  respondToEmployeeInvitation,
  updateStoreEmployee,
  uploadVerificationDocument,
} from './storeManagementService';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('storeManagementService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('يرفع وثيقة تحقق باستخدام FormData ويعرض الوثائق مع ملاحظة المراجعة', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse(
          {
            id: 4,
            store_id: 10,
            document_type: 'identity',
            file: 'private/doc.pdf',
            status: 'pending',
            review_note: null,
            created_at: '2026-12-07T00:00:00Z',
          },
          201,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          count: 1,
          next: null,
          previous: null,
          results: [
            {
              id: 4,
              store_id: 10,
              document_type: 'identity',
              file: 'private/doc.pdf',
              status: 'rejected',
              review_note: 'الصورة غير واضحة',
              created_at: '2026-12-07T00:00:00Z',
            },
          ],
        }),
      );

    const file = new File(['pdf'], 'id.pdf', { type: 'application/pdf' });
    const uploaded = await uploadVerificationDocument(10, {
      document_type: 'identity',
      file,
    });
    expect(uploaded.status).toBe('pending');
    expect(fetchSpy.mock.calls[0][1]?.body instanceof FormData).toBe(true);

    const docs = await listVerificationDocuments(10);
    expect(docs).toHaveLength(1);
    expect(docs[0].review_note).toBe('الصورة غير واضحة');
  });

  it('يجلب ملف الوثيقة المحمي مع ترويسة Bearer', async () => {
    tokenStorage.setAccess('secret-jwt');
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('binary-content', { status: 200 }));

    const blob = await fetchProtectedDocumentBlob(9);
    expect(blob).toBeInstanceOf(Blob);

    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toBe(
      'http://localhost:8000/api/v1/verification-documents/9/file',
    );
    expect((init?.headers as Headers).get('Authorization')).toBe(
      'Bearer secret-jwt',
    );
  });

  it('يدير دعوات وموظفي المتجر ويرد على الدعوة بالقبول أو الرفض', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse(
          {
            id: 21,
            user_id: 8,
            store_id: 10,
            user_email: 'worker@example.com',
            employment_status: 'pending',
            permissions: ['manage_products'],
          },
          201,
        ),
      )
      .mockResolvedValueOnce(jsonResponse([{ id: 21, store_id: 10, permissions: ['manage_products'] }]))
      .mockResolvedValueOnce(
        jsonResponse({
          id: 21,
          store_id: 10,
          employment_status: 'suspended',
          permissions: ['manage_orders'],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse([
          {
            id: 21,
            store_id: 10,
            store_name: 'لمّة للهدايا',
            owner_name: 'سارة',
            employment_status: 'pending',
            permissions: ['manage_products'],
          },
        ]),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          id: 21,
          store_id: 10,
          employment_status: 'active',
          permissions: ['manage_products'],
        }),
      );

    const invited = await inviteStoreEmployee(10, {
      email: ' WORKER@Example.com ',
      permissions: ['manage_products'],
    });
    expect(invited.employment_status).toBe('pending');
    expect(JSON.parse(String(fetchSpy.mock.calls[0][1]?.body))).toEqual({
      email: 'worker@example.com',
      permissions: ['manage_products'],
    });

    const employees = await listStoreEmployees(10);
    expect(employees).toHaveLength(1);

    const updated = await updateStoreEmployee(10, 21, {
      employment_status: 'suspended',
      permissions: ['manage_orders'],
    });
    expect(updated.employment_status).toBe('suspended');

    const invitations = await listEmployeeInvitations();
    expect(invitations[0].store_name).toBe('لمّة للهدايا');

    const accepted = await respondToEmployeeInvitation(21, 'accept');
    expect(accepted.employment_status).toBe('active');
  });
});