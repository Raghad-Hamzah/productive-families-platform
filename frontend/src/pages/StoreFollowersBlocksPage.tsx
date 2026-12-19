import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ActionConfirmModal } from '../components/ActionConfirmModal';
import { BlockUserIcon, FollowPersonIcon } from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCornerDecor } from '../components/BotanicalDecor';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { storeBlockCreateSchema } from '../schemas/storeManagementSchemas';
import {
  blockStoreUser,
  listStoreBlocks,
  listStoreFollowers,
  removeStoreFollower,
  unblockStoreUser,
} from '../services/storeManagementService';
import type { StoreBlockedUser, StoreFollower } from '../types/stores';
import {
  extractSubmissionError,
  mapZodErrorToFieldErrors,
  type FieldErrorMap,
} from '../utils/formErrors';
import { useActiveStore } from './useActiveStore';
import './storeManagement.css';
import './promotionsPages.css';

export function StoreFollowersBlocksPage() {
  const { storeId } = useParams();
  const activeStoreId = Number(storeId);
  const queryClient = useQueryClient();
  const { isOwner } = useActiveStore();

  const [activeTab, setActiveTab] = useState<'followers' | 'blocked'>(
    'followers',
  );
  const [blockEmail, setBlockEmail] = useState('');
  const [blockReason, setBlockReason] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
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
    mutationFn: (payload: { email?: string; user_id?: number; reason?: string }) =>
      blockStoreUser(activeStoreId, payload),
    onSuccess: () => {
      setBlockEmail('');
      setBlockReason('');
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
      const extracted = extractSubmissionError(
        err,
        'تعذر حظر المستخدم حاليًا.',
      );
      setActionError(extracted.message);
      setFieldErrors(extracted.fieldErrors);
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

  function handleBlockByEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionError(null);
    setActionSuccess(null);

    const parsed = storeBlockCreateSchema.safeParse({
      email: blockEmail,
      reason: blockReason.trim() || undefined,
    });

    if (!parsed.success) {
      setFieldErrors(mapZodErrorToFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});
    blockUserMutation.mutate({
      email: parsed.data.email,
      ...(parsed.data.reason ? { reason: parsed.data.reason } : {}),
    });
  }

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
            <h1>المتابعون والمحظورون</h1>
          </div>
          <BackButton fallbackTo={`/store/${activeStoreId}`} />
        </div>

        <div
          role="tablist"
          aria-label="تبويبات المتابعين والمحظورين"
          className="nataj-status-tabs-row"
        >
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
            <span>قائمة المحظورين ({blockedUsers.length})</span>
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

        {activeTab === 'followers' ? (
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
            <form
              className="nataj-edit-card form-stack"
              onSubmit={handleBlockByEmailSubmit}
              noValidate
            >
              <h2>حظر مستخدم بالبريد الإلكتروني</h2>
              <div className="nataj-product-price-split">
                <div className="form-field">
                  <label htmlFor="block-email">البريد الإلكتروني للمستخدم *</label>
                  <input
                    id="block-email"
                    type="email"
                    dir="ltr"
                    className="nataj-pill-input"
                    placeholder="user@example.com"
                    value={blockEmail}
                    onChange={(event) => setBlockEmail(event.target.value)}
                  />
                  {fieldErrors.email ? (
                    <span className="field-error">{fieldErrors.email}</span>
                  ) : null}
                </div>

                <div className="form-field">
                  <label htmlFor="block-reason">سبب الحظر (اختياري)</label>
                  <input
                    id="block-reason"
                    type="text"
                    className="nataj-pill-input"
                    placeholder="مثال: تعليقات مسيئة متكررة"
                    value={blockReason}
                    onChange={(event) => setBlockReason(event.target.value)}
                  />
                </div>
              </div>

              <div>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={blockUserMutation.isPending}
                >
                  {blockUserMutation.isPending ? 'جاري الحظر...' : 'تأكيد الحظر'}
                </button>
              </div>
            </form>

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
