import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ActionConfirmModal } from '../components/ActionConfirmModal';
import {
  BlockUserIcon,
  ChatIcon,
  FollowPersonIcon,
  HeartIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCornerDecor } from '../components/BotanicalDecor';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { listMyProducts } from '../services/catalogService';
import {
  blockStoreUser,
  listStoreBlocks,
  listStoreFollowers,
  removeStoreFollower,
  unblockStoreUser,
} from '../services/storeManagementService';
import type { StoreBlockedUser, StoreFollower } from '../types/stores';
import { extractSubmissionError } from '../utils/formErrors';
import { useActiveStore } from './useActiveStore';
import './storeManagement.css';
import './promotionsPages.css';

export function StoreFollowersBlocksPage() {
  const { storeId } = useParams();
  const activeStoreId = Number(storeId);
  const queryClient = useQueryClient();
  const { isOwner } = useActiveStore();

  const [activeTab, setActiveTab] = useState<
    'followers' | 'blocked' | 'likes' | 'comments'
  >('followers');
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [followerToRemove, setFollowerToRemove] =
    useState<StoreFollower | null>(null);
  const [userToUnblock, setUserToUnblock] = useState<StoreBlockedUser | null>(
    null,
  );

  const followersQuery = useQuery({
    queryKey: ['store-followers', activeStoreId],
    queryFn: () => listStoreFollowers(activeStoreId),
    enabled: Number.isInteger(activeStoreId) && activeStoreId > 0 && isOwner,
  });

  const blocksQuery = useQuery({
    queryKey: ['store-blocks', activeStoreId],
    queryFn: () => listStoreBlocks(activeStoreId),
    enabled: Number.isInteger(activeStoreId) && activeStoreId > 0 && isOwner,
  });

  const storeProductsQuery = useQuery({
    queryKey: ['catalog', 'store-products', activeStoreId, 'engagement'],
    queryFn: () => listMyProducts({ store_id: activeStoreId }),
    enabled:
      Number.isInteger(activeStoreId) &&
      activeStoreId > 0 &&
      (activeTab === 'likes' || activeTab === 'comments'),
    retry: false,
  });

  const removeFollowerMutation = useMutation({
    mutationFn: (userId: number) => removeStoreFollower(activeStoreId, userId),
    onSuccess: () => {
      setFollowerToRemove(null);
      setActionSuccess('تمت إزالة المتابع من المتجر بنجاح.');
      void queryClient.invalidateQueries({
        queryKey: ['store-followers', activeStoreId],
      });
    },
    onError: (err) => {
      setActionError(
        extractSubmissionError(err, 'تعذر إزالة المتابع حاليًا.').message,
      );
      setFollowerToRemove(null);
    },
  });

  const blockUserMutation = useMutation({
    mutationFn: (payload: { user_id: number; reason?: string }) =>
      blockStoreUser(activeStoreId, payload),
    onSuccess: () => {
      setActionError(null);
      setActionSuccess('تم حظر المستخدم بنجاح وإلغاء متابعته للمتجر.');
      void queryClient.invalidateQueries({
        queryKey: ['store-blocks', activeStoreId],
      });
      void queryClient.invalidateQueries({
        queryKey: ['store-followers', activeStoreId],
      });
    },
    onError: (err) => {
      setActionError(
        extractSubmissionError(err, 'تعذر حظر المستخدم حاليًا.').message,
      );
    },
  });

  const unblockMutation = useMutation({
    mutationFn: (userId: number) => unblockStoreUser(activeStoreId, userId),
    onSuccess: () => {
      setUserToUnblock(null);
      setActionSuccess('تم إلغاء حظر المستخدم بنجاح.');
      void queryClient.invalidateQueries({
        queryKey: ['store-blocks', activeStoreId],
      });
    },
    onError: (err) => {
      setActionError(
        extractSubmissionError(err, 'تعذر فك الحظر حاليًا.').message,
      );
      setUserToUnblock(null);
    },
  });

  if (!isOwner) {
    return (
      <div className="nataj-subpage-shell">
        <div className="nataj-subpage-container">
          <EmptyState
            title="إدارة المتابعين والمحظورين متاحة لمالك المتجر فقط"
            description="يمكنك العودة إلى لوحة تحكم المتجر."
          />
          <div className="nataj-empty-action-row">
            <Link to={`/store/${activeStoreId}`} className="btn-primary">
              العودة للوحة المتجر
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const followers = followersQuery.data ?? [];
  const blockedUsers = blocksQuery.data ?? [];

  return (
    <div className="nataj-subpage-shell">
      <BotanicalCornerDecor />

      <main className="nataj-subpage-container">
        <div className="nataj-subpage-title-bar">
          <div className="nataj-product-card-meta">
            <FollowPersonIcon size={26} />
            <h1>تفاعل المتجر</h1>
          </div>
          <BackButton to={`/store/${activeStoreId}`} />
        </div>

        <div
          role="tablist"
          aria-label="تبويبات تفاعل المتجر"
          className="nataj-status-tabs-row"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'likes'}
            className={`nataj-status-tab-btn${activeTab === 'likes' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('likes')}
          >
            <HeartIcon size={16} />
            <span>الإعجابات</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'comments'}
            className={`nataj-status-tab-btn${activeTab === 'comments' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('comments')}
          >
            <ChatIcon size={16} />
            <span>التعليقات</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'followers'}
            className={`nataj-status-tab-btn${activeTab === 'followers' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('followers')}
          >
            <FollowPersonIcon size={16} />
            <span>المتابعون ({followers.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'blocked'}
            className={`nataj-status-tab-btn${activeTab === 'blocked' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('blocked')}
          >
            <BlockUserIcon size={16} />
            <span>المحظورون ({blockedUsers.length})</span>
          </button>
        </div>

        {actionSuccess ? (
          <div className="form-banner-success" role="status">
            {actionSuccess}
          </div>
        ) : null}

        {actionError ? (
          <div className="form-banner-error" role="alert">
            {actionError}
          </div>
        ) : null}

        {activeTab === 'likes' ? (
          storeProductsQuery.isPending ? (
            <LoadingState label="جارٍ تحميل إعجابات منتجات المتجر..." />
          ) : (storeProductsQuery.data?.results ?? []).length === 0 ? (
            <EmptyState
              title="لا توجد منتجات بعد"
              description="أضف منتجات لمتجرك لتظهر إحصائيات الإعجابات هنا."
            />
          ) : (
            <div className="nataj-emp-cards-col">
              {(storeProductsQuery.data?.results ?? [])
                .slice()
                .sort((a, b) => (b.likes_count ?? 0) - (a.likes_count ?? 0))
                .map((prod) => (
                  <article key={prod.id} className="nataj-user-row-card">
                    <div className="nataj-user-row-info">
                      <strong>{prod.name}</strong>
                      <span>عدد الإعجابات: {prod.likes_count ?? 0}</span>
                    </div>
                    <Link
                      to={`/products/${prod.id}`}
                      className="nataj-sage-pill"
                      style={{ padding: '0.3rem 0.75rem', fontSize: '0.84rem' }}
                    >
                      عرض المنتج
                    </Link>
                  </article>
                ))}
            </div>
          )
        ) : activeTab === 'comments' ? (
          storeProductsQuery.isPending ? (
            <LoadingState label="جارٍ تحميل منتجات المتجر لاستعراض التعليقات..." />
          ) : (storeProductsQuery.data?.results ?? []).length === 0 ? (
            <EmptyState
              title="لا توجد منتجات بعد"
              description="عند إضافة تعليقات المشترين على منتجاتك يمكنك متابعتها من هنا."
            />
          ) : (
            <div className="nataj-emp-cards-col">
              {(storeProductsQuery.data?.results ?? []).map((prod) => (
                <article key={prod.id} className="nataj-user-row-card">
                  <div className="nataj-user-row-info">
                    <strong>{prod.name}</strong>
                    <span>متابعة وإدارة تعليقات المشترين على هذا المنتج</span>
                  </div>
                  <Link
                    to={`/products/${prod.id}`}
                    className="nataj-olive-pill"
                    style={{ padding: '0.3rem 0.75rem', fontSize: '0.84rem' }}
                  >
                    فتح التعليقات
                  </Link>
                </article>
              ))}
            </div>
          )
        ) : activeTab === 'followers' ? (
          followersQuery.isPending ? (
            <LoadingState label="جاري تحميل قائمة المتابعين..." />
          ) : followersQuery.isError ? (
            <ErrorState
              message="تعذر تحميل قائمة المتابعين حاليًا."
              onRetry={() => void followersQuery.refetch()}
            />
          ) : followers.length === 0 ? (
            <EmptyState
              title="لا يوجد متابعون معروضون حاليًا"
              description="عند متابعة العملاء لمتجرك سيظهرون هنا مع خيارات الإدارة."
            />
          ) : (
            <div className="nataj-emp-cards-col">
              {followers.map((follower) => (
                <article key={follower.user_id} className="nataj-user-row-card">
                  <div className="nataj-user-row-info">
                    <strong>{follower.user_name || 'مستخدم نتاج'}</strong>
                    <span>{follower.user_email ?? `#${follower.user_id}`}</span>
                  </div>

                  <div className="nataj-user-row-actions">
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setFollowerToRemove(follower)}
                    >
                      إزالة متابع
                    </button>
                    <button
                      type="button"
                      className="nataj-comment-action-btn is-danger"
                      onClick={() => {
                        setActionError(null);
                        blockUserMutation.mutate({
                          user_id: follower.user_id,
                          reason: 'حظر من قائمة المتابعين',
                        });
                      }}
                    >
                      <BlockUserIcon size={15} />
                      <span>حظر من المتجر</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )
        ) : (
          <>
            {blocksQuery.isPending ? (
              <LoadingState label="جاري تحميل قائمة المحظورين..." />
            ) : blocksQuery.isError ? (
              <ErrorState
                message="تعذر تحميل قائمة المحظورين."
                onRetry={() => void blocksQuery.refetch()}
              />
            ) : blockedUsers.length === 0 ? (
              <EmptyState
                title="لا يوجد مستخدمون محظورون"
                description="قائمة الحظر نظيفة حاليًا."
              />
            ) : (
              <div className="nataj-emp-cards-col">
                {blockedUsers.map((entry) => (
                  <article key={entry.id} className="nataj-user-row-card">
                    <div className="nataj-user-row-info">
                      <strong>{entry.user_name || entry.user_email}</strong>
                      <span>
                        {entry.user_email}
                        {entry.reason ? ` • السبب: ${entry.reason}` : ''}
                      </span>
                    </div>

                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setUserToUnblock(entry)}
                    >
                      إلغاء الحظر
                    </button>
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </main>

      <ActionConfirmModal
        isOpen={Boolean(followerToRemove)}
        title="إزالة متابع"
        description={`هل تريد إزالة «${followerToRemove?.user_name || followerToRemove?.user_email || ''}» من قائمة متابعي المتجر؟`}
        danger
        confirmLabel="إزالة"
        cancelLabel="تراجع"
        isPending={removeFollowerMutation.isPending}
        onConfirm={() => {
          if (followerToRemove) {
            removeFollowerMutation.mutate(followerToRemove.user_id);
          }
        }}
        onClose={() => setFollowerToRemove(null)}
      />

      <ActionConfirmModal
        isOpen={Boolean(userToUnblock)}
        title="إلغاء حظر مستخدم"
        description={`هل تريد فك الحظر عن «${userToUnblock?.user_name || userToUnblock?.user_email || ''}»؟`}
        confirmLabel="فك الحظر"
        cancelLabel="تراجع"
        isPending={unblockMutation.isPending}
        onConfirm={() => {
          if (userToUnblock) {
            unblockMutation.mutate(userToUnblock.user_id);
          }
        }}
        onClose={() => setUserToUnblock(null)}
      />
    </div>
  );
}
