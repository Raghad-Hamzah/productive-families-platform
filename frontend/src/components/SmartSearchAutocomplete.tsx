import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { formatCurrencyArabic, searchProducts } from '../services/catalogService';
import { listStores, type StoreDetails } from '../services/storesService';
import type { Product } from '../types/catalog';
import { SearchIcon, StoreIcon } from './AppIcons';

type SmartSearchAutocompleteProps = {
  query: string;
  open: boolean;
  onClose: () => void;
  onSelectProduct?: (product: Product) => void;
  onSelectStore?: (store: StoreDetails) => void;
  includeProducts?: boolean;
  includeStores?: boolean;
};

export function SmartSearchAutocomplete({
  query,
  open,
  onClose,
  onSelectProduct,
  onSelectStore,
  includeProducts = true,
  includeStores = true,
}: SmartSearchAutocompleteProps) {
  const navigate = useNavigate();
  const [debounced, setDebounced] = useState('');

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      const clearTimer = window.setTimeout(() => setDebounced(''), 0);
      return () => window.clearTimeout(clearTimer);
    }
    const timer = window.setTimeout(() => {
      setDebounced(trimmed);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  const enabled = open && debounced.length >= 2;

  const productsQuery = useQuery({
    queryKey: ['autocomplete', 'products', debounced],
    queryFn: () => searchProducts({ q: debounced }),
    enabled: enabled && includeProducts,
    staleTime: 30_000,
    retry: false,
  });

  const storesQuery = useQuery({
    queryKey: ['autocomplete', 'stores', debounced],
    queryFn: () => listStores({ search: debounced.replace(/^@/, '') }),
    enabled: enabled && includeStores,
    staleTime: 30_000,
    retry: false,
  });

  if (!enabled) return null;

  const products = (productsQuery.data?.results ?? []).slice(0, 5);
  const stores = (storesQuery.data?.results ?? []).slice(0, 4);
  const isLoading = productsQuery.isPending || storesQuery.isPending;

  if (!isLoading && products.length === 0 && stores.length === 0) {
    return null;
  }

  return (
    <div
      role="listbox"
      aria-label="اقتراحات البحث الفورية"
      style={{
        position: 'absolute',
        top: 'calc(100% + 6px)',
        insetInlineStart: 0,
        insetInlineEnd: 0,
        zIndex: 60,
        backgroundColor: '#ffffff',
        border: '1px solid #d9d3c3',
        borderRadius: '16px',
        boxShadow: '0 14px 30px rgba(34, 48, 28, 0.14)',
        padding: '0.45rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.25rem',
        maxHeight: '320px',
        overflowY: 'auto',
      }}
    >
      {isLoading ? (
        <div style={{ padding: '0.5rem 0.7rem', fontSize: '0.84rem', color: '#6b7166' }}>
          جارٍ جلب الاقتراحات...
        </div>
      ) : null}

      {products.length > 0 ? (
        <>
          <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#6e7469', padding: '0.2rem 0.6rem' }}>
            منتجات مقترحة
          </div>
          {products.map((prod) => (
            <button
              key={`ac-prod-${prod.id}`}
              type="button"
              role="option"
              aria-selected={false}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onClose();
                if (onSelectProduct) {
                  onSelectProduct(prod);
                } else {
                  navigate(`/products/${prod.id}`);
                }
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.6rem',
                width: '100%',
                border: 'none',
                background: 'transparent',
                borderRadius: '10px',
                padding: '0.45rem 0.65rem',
                cursor: 'pointer',
                textAlign: 'right',
                fontFamily: 'inherit',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
                <SearchIcon size={14} />
                <strong style={{ color: '#2f4329', fontSize: '0.88rem' }}>{prod.name}</strong>
                <span style={{ fontSize: '0.78rem', color: '#6b7166' }}>— {prod.store_name}</span>
              </span>
              <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#3e6b36', flexShrink: 0 }}>
                {prod.price} {formatCurrencyArabic(prod.currency)}
              </span>
            </button>
          ))}
        </>
      ) : null}

      {stores.length > 0 ? (
        <>
          <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#6e7469', padding: '0.2rem 0.6rem' }}>
            متاجر مقترحة
          </div>
          {stores.map((st) => (
            <button
              key={`ac-store-${st.id}`}
              type="button"
              role="option"
              aria-selected={false}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onClose();
                if (onSelectStore) {
                  onSelectStore(st);
                } else {
                  navigate(
                    st.username
                      ? `/stores/@${st.username.replace(/^@/, '')}`
                      : `/stores/${st.id}`,
                  );
                }
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.6rem',
                width: '100%',
                border: 'none',
                background: 'transparent',
                borderRadius: '10px',
                padding: '0.45rem 0.65rem',
                cursor: 'pointer',
                textAlign: 'right',
                fontFamily: 'inherit',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                <StoreIcon size={15} />
                <strong style={{ color: '#2f4329', fontSize: '0.88rem' }}>{st.name}</strong>
              </span>
              {st.username ? (
                <span dir="ltr" style={{ fontSize: '0.78rem', color: '#5b6157' }}>
                  @{st.username.replace(/^@/, '')}
                </span>
              ) : null}
            </button>
          ))}
        </>
      ) : null}
    </div>
  );
}
