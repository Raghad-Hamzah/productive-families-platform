import { afterEach, describe, expect, it, vi } from 'vitest';
import { tokenStorage } from '../api/tokenStorage';
import {
  createReport,
  followStore,
  likeProduct,
  listFavorites,
  syncFavorites,
} from './interactionsService';
import {
  getActiveCampaign,
  listMyOffers,
  listPublicOffers,
} from './promotionsService';
import { getStoreById } from './storesService';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Interactions & Promotions services (v0.4)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    tokenStorage.clear();
  });

  it('يدير المفضلة والإعجاب والمتابعة والبلاغات عبر المسارات المعتمدة', async () => {
    tokenStorage.setAccess('acc-1');
    tokenStorage.setRefresh('ref-1');
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ count: 1, results: [] }))
      .mockResolvedValueOnce(
        jsonResponse({ synced_count: 2, skipped_count: 0, total_favorites: 2 }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ product_id: 5, is_liked: true, likes_count: 8 }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ store_id: 9, is_following: true, followers_count: 14 }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          id: 99,
          reporter_id: 3,
          product_id: 5,
          comment_id: null,
          reason: 'abusive_behavior',
          description: '',
          status: 'pending',
          reviewed_by_id: null,
          review_note: '',
          reviewed_at: null,
          created_at: '2026-12-19T12:00:00Z',
          updated_at: '2026-12-19T12:00:00Z',
        }),
      );

    await listFavorites();
    const syncRes = await syncFavorites([5, 6]);
    expect(syncRes.synced_count).toBe(2);

    const likeRes = await likeProduct(5);
    expect(likeRes.likes_count).toBe(8);

    const followRes = await followStore(9);
    expect(followRes.followers_count).toBe(14);

    const reportRes = await createReport({
      product_id: 5,
      reason: 'abusive_behavior',
    });
    expect(reportRes.id).toBe(99);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('يتعامل بلطف مع 404 على العروض أو الحملة النشطة ويدعم slug @username للمتاجر', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ detail: 'Not found' }, 404))
      .mockResolvedValueOnce(jsonResponse({ detail: 'No active campaign' }, 404))
      .mockResolvedValueOnce(jsonResponse({ count: 0, results: [] }))
      .mockResolvedValueOnce(
        jsonResponse({
          id: 7,
          owner_id: 2,
          name: 'مطبخ الأصالة',
          username: 'asala_kitchen',
          description: '',
          district_id: 1,
          address: '',
          status: 'approved',
          is_active: true,
          created_at: '2026-12-19T12:00:00Z',
          updated_at: '2026-12-19T12:00:00Z',
        }),
      );

    const publicOffers = await listPublicOffers();
    expect(publicOffers.results).toEqual([]);

    const campaign = await getActiveCampaign();
    expect(campaign).toBeNull();

    const myOffers = await listMyOffers({ store_id: 7 });
    expect(myOffers.results).toEqual([]);

    const store = await getStoreById('@asala_kitchen');
    expect(store.username).toBe('asala_kitchen');
    expect(decodeURIComponent(String(fetchMock.mock.calls[3]?.[0]))).toContain(
      '/api/v1/stores/@asala_kitchen',
    );
  });
});
