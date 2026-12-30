import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import {
  ChevronDownIcon,
  FollowPersonIcon,
  SearchIcon,
} from '../components/AppIcons';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { SmartSearchAutocomplete } from '../components/SmartSearchAutocomplete';
import { StoreListRow } from '../components/StoreListRow';
import {
  followStore,
  listFollowingStores,
  unfollowStore,
} from '../services/interactionsService';
import { getGovernorates } from '../services/locationsService';
import { listStores } from '../services/storesService';
import { extractSubmissionError } from '../utils/formErrors';

export function StoresListPage() {
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [followNotice, setFollowNotice] = useState<string | null>(null);

  const initialSearch = searchParams.get('search') ?? '';
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [acOpen, setAcOpen] = useState(false);
  const [appliedSearch, setAppliedSearch] = useState(initialSearch);
  const [selectedGovernorateId, setSelectedGovernorateId] = useState<number>(0);
  const [isMoreGovOpen, setIsMoreGovOpen] = useState(false);
  const [page, setPage] = useState(1);

  const governoratesQuery = useQuery({
    queryKey: ['locations', 'governorates'],
    queryFn: getGovernorates,
  });

  const followingQuery = useQuery({
    queryKey: ['interactions', 'following-stores'],
    queryFn: listFollowingStores,
    enabled: isAuthenticated,
  });

  const followMutation = useMutation({
    mutationFn: async ({
      storeId,
      currentlyFollowing,
    }: {
      storeId: number;
      currentlyFollowing: boolean;
    }) => {
      if (currentlyFollowing) {
        return unfollowStore(storeId);
      }
      return followStore(storeId);
    },
    onSuccess: (res) => {
      setFollowNotice(null);
      if (res && typeof res.followers_count === 'number') {
        queryClient.setQueriesData(
          { queryKey: ['stores', 'list'] },
          (old: unknown) => {
            if (
              typeof old !== 'object' ||
              old === null ||
              !('results' in old) ||
              !Array.isArray((old as { results?: unknown }).results)
            ) {
              return old;
            }
            const paginatedOld = old as {
              results: Array<{ id: number; followers_count?: number }>;
            };
            return {
              ...paginatedOld,
              results: paginatedOld.results.map((item) =>
                item.id === res.store_id
                  ? { ...item, followers_count: res.followers_count }
                  : item,
              ),
            };
          },
        );
      }
      void queryClient.invalidateQueries({
        queryKey: ['interactions', 'following-stores'],
      });
      void queryClient.invalidateQueries({ queryKey: ['stores'] });
    },
    onError: (err) => {
      setFollowNotice(
        extractSubmissionError(err, 'تعذر تحديث حالة المتابعة حاليًا.').message,
      );
    },
  });

  const followedIds = new Set(
    (followingQuery.data?.results ?? []).map((s) => s.id),
  );

  const storesQuery = useQuery({
    queryKey: [
      'stores',
      'list',
      {
        page,
        search: appliedSearch,
        governorate_id: selectedGovernorateId,
      },
    ],
    queryFn: () =>
      listStores({
        page,
        search: appliedSearch || undefined,
        governorate_id: selectedGovernorateId > 0 ? selectedGovernorateId : undefined,
      }),
  });

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = searchInput.trim();
    setAppliedSearch(trimmed);
    setPage(1);

    if (trimmed) {
      setSearchParams({ search: trimmed });
    } else {
      setSearchParams({});
    }
  }

  function handleSelectGovernorate(governorateId: number) {
    setSelectedGovernorateId(governorateId);
    setPage(1);
    setIsMoreGovOpen(false);
  }

  const governorates = governoratesQuery.data ?? [];
  const primaryGovs = governorates.slice(0, 3);
  const extraGovs = governorates.slice(3);
  const selectedExtraGov = extraGovs.find((g) => g.id === selectedGovernorateId);

  const paginated = storesQuery.data;
  const stores = paginated?.results ?? [];

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />

      <div className="nataj-page-container">
        <section
          aria-label="البحث وتصفية المتاجر"
          className="nataj-stores-filter-section"
        >
          <div className="nataj-stores-search-row">
            <form
              className="nataj-stores-searchbar"
              style={{ position: 'relative' }}
              onSubmit={handleSearchSubmit}
            >
              <button
                type="submit"
                className="nataj-stores-search-btn"
                aria-label="بحث عن متجر"
              >
                <SearchIcon size={22} />
              </button>
              <input
                type="search"
                value={searchInput}
                onFocus={() => setAcOpen(true)}
                onBlur={() => window.setTimeout(() => setAcOpen(false), 180)}
                onChange={(event) => {
                  setSearchInput(event.target.value);
                  setAcOpen(true);
                }}
                placeholder="ابحث عن متجر أو @username..."
                aria-label="ابحث عن متجر"
              />
              <SmartSearchAutocomplete
                query={searchInput}
                open={acOpen}
                includeProducts={false}
                onClose={() => setAcOpen(false)}
              />
            </form>

            <Link to="/stores/map" className="nataj-olive-pill">
              <span aria-hidden="true">🗺️</span>
              <span>عرض على الخريطة</span>
            </Link>
          </div>

          <div
            className="nataj-gov-chips-bar"
            role="group"
            aria-label="تصفية حسب المحافظة"
          >
            <button
              type="button"
              className={`nataj-gov-chip${selectedGovernorateId === 0 ? ' active' : ''}`}
              onClick={() => handleSelectGovernorate(0)}
            >
              الكل
            </button>

            {primaryGovs.map((gov) => (
              <button
                key={gov.id}
                type="button"
                className={`nataj-gov-chip${selectedGovernorateId === gov.id ? ' active' : ''}`}
                onClick={() => handleSelectGovernorate(gov.id)}
              >
                {gov.name}
              </button>
            ))}

            {extraGovs.length > 0 ? (
              <div className="nataj-gov-more-wrap">
                <button
                  type="button"
                  aria-expanded={isMoreGovOpen}
                  aria-haspopup="listbox"
                  className={`nataj-gov-chip nataj-gov-more-btn${selectedExtraGov ? ' active' : ''}`}
                  onClick={() => setIsMoreGovOpen((prev) => !prev)}
                >
                  <span>
                    {selectedExtraGov ? selectedExtraGov.name : 'محافظات أخرى'}
                  </span>
                  <ChevronDownIcon size={18} />
                </button>

                {isMoreGovOpen ? (
                  <div className="nataj-gov-dropdown" role="listbox">
                    {extraGovs.map((gov) => (
                      <button
                        key={gov.id}
                        type="button"
                        role="option"
                        aria-selected={selectedGovernorateId === gov.id}
                        className="nataj-gov-dropdown-item"
                        onClick={() => handleSelectGovernorate(gov.id)}
                      >
                        {gov.name}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>

        {followNotice ? (
          <div role="alert" className="form-banner-error">
            {followNotice}
          </div>
        ) : null}

        {storesQuery.isLoading ? (
          <LoadingState label="جارٍ تحميل المتاجر..." />
        ) : storesQuery.isError ? (
          <ErrorState
            message="تعذر تحميل قائمة المتاجر."
            onRetry={() => {
              void storesQuery.refetch();
            }}
          />
        ) : stores.length === 0 ? (
          <EmptyState
            title="لا توجد متاجر مطابقة"
            description="جرّب تعديل عبارة البحث أو اختيار محافظة أخرى."
          />
        ) : (
          <>
            <section
              aria-label="قائمة المتاجر"
              className="nataj-stores-rows-list"
            >
              {stores.map((store) => {
                const locationText = store.district_name
                  ? `${store.governorate_name ? `${store.governorate_name} — ` : ''}${store.district_name}`
                  : undefined;
                const isOwner = Boolean(
                  user &&
                    (user.ownedStoreIds.includes(store.id) ||
                      store.owner_id === user.id),
                );
                const isFollowing = followedIds.has(store.id);
                const targetUrl = store.username
                  ? `/stores/@${store.username.replace(/^@/, '')}`
                  : `/stores/${store.id}`;

                return (
                  <StoreListRow
                    key={store.id}
                    name={store.name}
                    username={store.username}
                    isVerified={store.is_verified_store}
                    hasBankTransfer={store.has_bank_transfer}
                    followersCount={store.followers_count}
                    likesCount={store.likes_count}
                    description={store.description}
                    logo={store.logo}
                    locationText={locationText}
                    linkTo={targetUrl}
                    actions={
                      !isOwner ? (
                        <button
                          type="button"
                          disabled={followMutation.isPending}
                          className={`nataj-sage-pill${isFollowing ? ' is-following' : ''}`}
                          onClick={() => {
                            if (!isAuthenticated) {
                              navigate('/login?next=/stores');
                              return;
                            }
                            followMutation.mutate({
                              storeId: store.id,
                              currentlyFollowing: isFollowing,
                            });
                          }}
                        >
                          <FollowPersonIcon size={18} />
                          <span>{isFollowing ? 'إلغاء المتابعة' : 'متابعة'}</span>
                        </button>
                      ) : null
                    }
                  />
                );
              })}
            </section>

            {paginated && (paginated.previous || paginated.next) ? (
              <div className="pagination-row">
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={!paginated.previous}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  السابق
                </button>
                <span>صفحة {page}</span>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={!paginated.next}
                  onClick={() => setPage((current) => current + 1)}
                >
                  التالي
                </button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
