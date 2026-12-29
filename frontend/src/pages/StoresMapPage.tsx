import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CameraIcon,
  CloseIcon,
  PinIcon,
  SearchIcon,
  StoreIcon,
  VerifiedBadgeIcon,
} from '../components/AppIcons';
import { BackButton } from '../components/BackButton';
import { BotanicalCorners } from '../components/BotanicalCorners';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { LoadingState } from '../components/LoadingState';
import { LocationFilterPopover } from '../components/LocationFilterPopover';
import { SmartSearchAutocomplete } from '../components/SmartSearchAutocomplete';
import {
  formatCurrencyArabic,
  getProduct,
  searchProducts,
  searchProductsByImage,
} from '../services/catalogService';
import { listMapStores, type StoreDetails } from '../services/storesService';
import type { Product } from '../types/catalog';
import { attachResilientTileLayer } from '../utils/leafletTiles';
import './storesMap.css';

const DEFAULT_CENTER: [number, number] = [14.5, 44.2];

function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function createStorePinIcon(
  isVerified: boolean,
  isSelected: boolean,
  isProductMatch: boolean,
): L.DivIcon {
  const cls = [
    'nataj-map-store-pin',
    isVerified ? 'is-verified' : '',
    isSelected ? 'is-selected' : '',
    isProductMatch ? 'is-product-match' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return L.divIcon({
    className: 'nataj-leaflet-pin-wrap',
    html: `<div class="${cls}">${isProductMatch ? '🛍️' : isVerified ? '✓' : '🏪'}</div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 34],
  });
}

type MapStoreWithDistance = StoreDetails & {
  latNum: number;
  lngNum: number;
  distanceKm: number | null;
  matchedProduct: Product | null;
};

export function StoresMapPage() {
  const [searchParams] = useSearchParams();
  const initialStoreIdParam = Number(searchParams.get('storeId'));
  const initialProductIdParam = Number(searchParams.get('productId'));
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const [searchText, setSearchText] = useState('');
  const [acOpen, setAcOpen] = useState(false);
  const [locFilter, setLocFilter] = useState<{
    governorateId?: number;
    governorateName?: string;
    districtId?: number;
    districtName?: string;
  }>({});
  const [userCoords, setUserCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [tilesUnavailable, setTilesUnavailable] = useState(false);
  const [unlocatedNotice, setUnlocatedNotice] = useState<string | null>(null);
  const [matchedProducts, setMatchedProducts] = useState<Product[]>([]);
  const [productSearchLabel, setProductSearchLabel] = useState<string | null>(null);
  const [selectedStoreId, setSelectedStoreId] = useState<number | null>(() =>
    Number.isInteger(initialStoreIdParam) && initialStoreIdParam > 0
      ? initialStoreIdParam
      : null,
  );

  const storesMapQuery = useQuery({
    queryKey: ['stores', 'map'],
    queryFn: () => listMapStores(),
    staleTime: 60 * 1000,
  });

  const focusedProductQuery = useQuery({
    queryKey: ['catalog', 'product', initialProductIdParam],
    queryFn: () => getProduct(initialProductIdParam),
    enabled: Number.isInteger(initialProductIdParam) && initialProductIdParam > 0,
    retry: false,
  });

  const productTextSearchMutation = useMutation({
    mutationFn: (q: string) => searchProducts({ q }),
    onSuccess: (res, q) => {
      const items = res.results ?? [];
      setMatchedProducts(items);
      setProductSearchLabel(items.length > 0 ? `نتائج المنتج: «${q}»` : null);
      setUnlocatedNotice(null);
    },
  });

  const productImageSearchMutation = useMutation({
    mutationFn: (file: File) => searchProductsByImage({ image: file }),
    onSuccess: (res) => {
      const items = (res.results ?? []).filter(
        (item) =>
          typeof item.similarity_score !== 'number' || item.similarity_score > 0.3,
      );
      setMatchedProducts(items);
      setProductSearchLabel('نتائج البحث بالصورة على الخريطة');
      setUnlocatedNotice(
        items.length === 0
          ? 'لم يتم العثور على منتجات مشابهة في متاجر محددة الموقع.'
          : null,
      );
    },
    onError: () => {
      setUnlocatedNotice('تعذر تنفيذ البحث بالصورة حاليًا.');
    },
  });

  const productByStoreMap = useMemo(() => {
    const map = new Map<number, Product>();
    if (focusedProductQuery.data) {
      map.set(focusedProductQuery.data.store_id, focusedProductQuery.data);
    }
    for (const prod of matchedProducts) {
      if (!map.has(prod.store_id)) {
        map.set(prod.store_id, prod);
      }
    }
    return map;
  }, [focusedProductQuery.data, matchedProducts]);

  const filteredStores = useMemo<MapStoreWithDistance[]>(() => {
    const raw = storesMapQuery.data ?? [];
    const q = searchText.trim().toLowerCase().replace(/^@/, '');
    const hasProductFilter = matchedProducts.length > 0;

    const valid = raw
      .map((store) => {
        const latNum = Number(store.latitude);
        const lngNum = Number(store.longitude);
        if (
          !Number.isFinite(latNum) ||
          !Number.isFinite(lngNum) ||
          store.latitude === null ||
          store.longitude === null ||
          store.latitude === undefined ||
          store.longitude === undefined ||
          String(store.latitude).trim() === '' ||
          String(store.longitude).trim() === ''
        ) {
          return null;
        }

        if (
          locFilter.governorateId &&
          store.governorate_id !== locFilter.governorateId
        ) {
          return null;
        }
        if (
          locFilter.districtId &&
          store.district_id !== locFilter.districtId
        ) {
          return null;
        }

        const matchedProduct = productByStoreMap.get(store.id) ?? null;

        if (hasProductFilter) {
          if (!matchedProduct) return null;
        } else if (q) {
          const hay = `${store.name} ${store.username ?? ''} ${store.governorate_name ?? ''} ${store.district_name ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return null;
        }

        const distanceKm = userCoords
          ? haversineKm(userCoords.lat, userCoords.lng, latNum, lngNum)
          : null;

        return {
          ...store,
          latNum,
          lngNum,
          distanceKm,
          matchedProduct,
        };
      })
      .filter((item): item is MapStoreWithDistance => item !== null);

    if (userCoords) {
      valid.sort(
        (a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity),
      );
    }

    return valid;
  }, [
    storesMapQuery.data,
    searchText,
    locFilter.governorateId,
    locFilter.districtId,
    userCoords,
    matchedProducts.length,
    productByStoreMap,
  ]);

  const selectedStore = useMemo(
    () => filteredStores.find((s) => s.id === selectedStoreId) ?? null,
    [filteredStores, selectedStoreId],
  );

  // تهيئة خريطة Leaflet مرة واحدة مع طبقة القمر الصناعي فقط
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 7,
      zoomControl: true,
    });

    const detachTiles = attachResilientTileLayer(map, 'satellite', {
      onTileLoaded: () => setTilesUnavailable(false),
      onAllFailed: () => setTilesUnavailable(true),
    });

    markersLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    const handleResize = () => {
      map.invalidateSize();
    };
    window.addEventListener('resize', handleResize);

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 200);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && mapContainerRef.current) {
      resizeObserver = new ResizeObserver(() => {
        map.invalidateSize();
      });
      resizeObserver.observe(mapContainerRef.current);
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      window.clearTimeout(resizeTimer);
      resizeObserver?.disconnect();
      detachTiles();
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // تحديث الدبابيس
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    if (userCoords) {
      L.circleMarker([userCoords.lat, userCoords.lng], {
        radius: 8,
        color: '#1d4ed8',
        fillColor: '#3b82f6',
        fillOpacity: 0.9,
      })
        .bindTooltip('موقعك الحالي')
        .addTo(layer);
    }

    const bounds: [number, number][] = [];

    for (const store of filteredStores) {
      bounds.push([store.latNum, store.lngNum]);
      const marker = L.marker([store.latNum, store.lngNum], {
        icon: createStorePinIcon(
          Boolean(store.is_verified_store),
          store.id === selectedStoreId,
          Boolean(store.matchedProduct),
        ),
      });
      marker.on('click', () => {
        setSelectedStoreId(store.id);
      });
      marker.addTo(layer);
    }

    if (selectedStore) {
      map.setView([selectedStore.latNum, selectedStore.lngNum], 13, {
        animate: true,
      });
    } else if (userCoords && bounds.length > 0) {
      map.fitBounds([...bounds, [userCoords.lat, userCoords.lng]], {
        padding: [40, 40],
        maxZoom: 13,
      });
    } else if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 13 });
    }
  }, [filteredStores, selectedStore, selectedStoreId, userCoords]);

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAcOpen(false);
    const trimmed = searchText.trim();
    if (!trimmed) {
      setMatchedProducts([]);
      setProductSearchLabel(null);
      setUnlocatedNotice(null);
      return;
    }
    productTextSearchMutation.mutate(trimmed);
  }

  function handleImageSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    productImageSearchMutation.mutate(file);
  }

  function handleClearProductSearch() {
    setMatchedProducts([]);
    setProductSearchLabel(null);
    setUnlocatedNotice(null);
    setSearchText('');
  }

  function handleRecenterMap() {
    const map = mapInstanceRef.current;
    if (!map) return;
    setSelectedStoreId(null);
    if (filteredStores.length > 0) {
      const bounds: [number, number][] = filteredStores.map((s) => [
        s.latNum,
        s.lngNum,
      ]);
      if (userCoords) {
        bounds.push([userCoords.lat, userCoords.lng]);
      }
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 13 });
    } else if (userCoords) {
      map.setView([userCoords.lat, userCoords.lng], 12);
    } else {
      map.setView(DEFAULT_CENTER, 7);
    }
    map.invalidateSize();
  }

  function handleNearestToMe() {
    setGeoError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('متصفحك لا يدعم تحديد الموقع الجغرافي.');
      return;
    }

    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setGeoLoading(false);
      },
      () => {
        setGeoLoading(false);
        setGeoError('تعذر الحصول على موقعك. تأكدي من السماح بالوصول للموقع.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  return (
    <div className="nataj-botanical-page">
      <BotanicalCorners />

      <main className="nataj-page-container nataj-stores-map-container">
        <header className="nataj-stores-map-header">
          <div>
            <h1>خريطة متاجر نتاج 🗺️</h1>
            <p>
              تصفحي متاجر الأسر المنتجة أو ابحثي عن منتج بالنص أو الصورة لتحديد أقرب متجر على الخريطة
            </p>
          </div>
          <BackButton to="/stores" label="العودة للمتاجر" />
        </header>

        <section
          className="nataj-stores-map-toolbar"
          aria-label="البحث والتصفية على الخريطة"
        >
          <form
            onSubmit={handleSearchSubmit}
            className="nataj-map-search-box"
            style={{ position: 'relative' }}
          >
            <SearchIcon size={18} />
            <input
              type="search"
              aria-label="ابحث باسم المتجر أو @username أو اسم منتج"
              placeholder="ابحث عن منتج أو متجر أو @username..."
              value={searchText}
              onFocus={() => setAcOpen(true)}
              onBlur={() => window.setTimeout(() => setAcOpen(false), 180)}
              onChange={(event) => {
                setSearchText(event.target.value);
                setAcOpen(true);
                if (!event.target.value.trim()) {
                  setMatchedProducts([]);
                  setProductSearchLabel(null);
                  setUnlocatedNotice(null);
                }
              }}
            />

            <button
              type="button"
              aria-label="البحث بصورة منتج على الخريطة"
              title="البحث بصورة منتج على الخريطة"
              onClick={() => imageInputRef.current?.click()}
              style={{
                border: 'none',
                background: 'transparent',
                color: '#3e6b36',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                padding: '0.2rem',
              }}
            >
              <CameraIcon size={20} />
            </button>

            <input
              ref={imageInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="visually-hidden"
              aria-label="رفع صورة للبحث على الخريطة"
              onChange={handleImageSelect}
            />

            <SmartSearchAutocomplete
              query={searchText}
              open={acOpen}
              onClose={() => setAcOpen(false)}
              onSelectProduct={(prod) => {
                setSearchText(prod.name);
                setMatchedProducts([prod]);
                setProductSearchLabel(`نتائج المنتج: «${prod.name}»`);
                const matchOnMap = (storesMapQuery.data ?? []).find(
                  (s) => s.id === prod.store_id && s.latitude && s.longitude,
                );
                if (matchOnMap) {
                  setSelectedStoreId(matchOnMap.id);
                  setUnlocatedNotice(null);
                } else {
                  setUnlocatedNotice('هذا المتجر لم يحدد موقعه على الخريطة بعد');
                }
              }}
              onSelectStore={(st) => {
                setSearchText(st.name);
                setMatchedProducts([]);
                setProductSearchLabel(null);
                const matchOnMap = (storesMapQuery.data ?? []).find(
                  (s) => s.id === st.id && s.latitude && s.longitude,
                );
                if (matchOnMap) {
                  setSelectedStoreId(matchOnMap.id);
                  setUnlocatedNotice(null);
                } else {
                  setUnlocatedNotice('هذا المتجر لم يحدد موقعه على الخريطة بعد');
                }
              }}
            />
          </form>

          <LocationFilterPopover
            governorateId={locFilter.governorateId}
            governorateName={locFilter.governorateName}
            districtId={locFilter.districtId}
            districtName={locFilter.districtName}
            onChange={setLocFilter}
          />

          <button
            type="button"
            className={`nataj-olive-pill nataj-nearest-btn${userCoords ? ' is-active' : ''}`}
            disabled={geoLoading}
            onClick={handleNearestToMe}
          >
            <PinIcon size={16} />
            <span>
              {geoLoading ? 'جارٍ تحديد موقعك...' : 'الأقرب لموقعي 📍'}
            </span>
          </button>

          <button
            type="button"
            className="nataj-sage-pill"
            onClick={handleRecenterMap}
          >
            <span>🎯 إعادة التوسيط</span>
          </button>
        </section>

        {productSearchLabel ? (
          <div
            className="form-banner-info"
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <span>
              {productSearchLabel} ({filteredStores.length} متجر على الخريطة)
            </span>
            <button
              type="button"
              className="btn-secondary"
              style={{ padding: '0.25rem 0.65rem', fontSize: '0.8rem' }}
              onClick={handleClearProductSearch}
            >
              <CloseIcon size={14} /> إلغاء فلتر المنتج
            </button>
          </div>
        ) : null}

        {unlocatedNotice ? (
          <p className="form-banner-info" role="status">
            {unlocatedNotice}
          </p>
        ) : null}

        {geoError ? (
          <p className="field-error" role="alert">
            {geoError}
          </p>
        ) : null}

        {tilesUnavailable ? (
          <p className="field-error" role="status">
            تعذر الاتصال بخوادم صور الخريطة حاليًا. يرجى التحقق من اتصال الإنترنت ثم إعادة المحاولة.
          </p>
        ) : null}

        {storesMapQuery.isError ? (
          <ErrorState
            message="تعذر تحميل بيانات خريطة المتاجر حاليًا."
            onRetry={() => void storesMapQuery.refetch()}
          />
        ) : null}

        <div className="nataj-stores-map-grid">
          <div
            className="nataj-stores-map-stage"
            style={{ position: 'relative' }}
          >
            <div
              ref={mapContainerRef}
              className="nataj-stores-map-canvas"
              style={{ width: '100%', minHeight: '420px' }}
              aria-label="خريطة المتاجر التفاعلية"
            />

            {storesMapQuery.isPending || productImageSearchMutation.isPending ? (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 500,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: 'rgba(252, 250, 245, 0.78)',
                  backdropFilter: 'blur(2px)',
                  borderRadius: 'inherit',
                }}
              >
                <LoadingState
                  label={
                    productImageSearchMutation.isPending
                      ? 'جارٍ البحث بالصورة عن المتاجر...'
                      : 'جارٍ تحميل خريطة المتاجر...'
                  }
                />
              </div>
            ) : null}

            {selectedStore ? (
              <article
                className="nataj-map-preview-card"
                aria-label="معاينة المتجر المختار"
              >
                <div className="nataj-map-preview-head">
                  <div className="nataj-map-preview-avatar">
                    {selectedStore.logo ? (
                      <img src={selectedStore.logo} alt={selectedStore.name} />
                    ) : (
                      <StoreIcon size={24} />
                    )}
                  </div>
                  <div className="nataj-map-preview-title">
                    <div className="nataj-map-preview-name-row">
                      <h2>{selectedStore.name}</h2>
                      {selectedStore.is_verified_store ? (
                        <span
                          className="nataj-verified-inline"
                          title="متجر موثق"
                        >
                          <VerifiedBadgeIcon size={16} />
                        </span>
                      ) : null}
                    </div>
                    {selectedStore.username ? (
                      <span dir="ltr" className="nataj-store-handle">
                        @{selectedStore.username.replace(/^@/, '')}
                      </span>
                    ) : null}
                  </div>
                </div>

                {selectedStore.matchedProduct ? (
                  <Link
                    to={`/products/${selectedStore.matchedProduct.id}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.6rem',
                      padding: '0.5rem',
                      borderRadius: '12px',
                      backgroundColor: '#f3f8ef',
                      border: '1px solid #c6dab9',
                      textDecoration: 'none',
                      color: 'inherit',
                      marginBottom: '0.55rem',
                    }}
                  >
                    <img
                      src={
                        selectedStore.matchedProduct.primary_thumbnail ||
                        selectedStore.matchedProduct.primary_image ||
                        '/images/hero-banner.jpg'
                      }
                      alt={selectedStore.matchedProduct.name}
                      style={{
                        width: '48px',
                        height: '48px',
                        borderRadius: '10px',
                        objectFit: 'cover',
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: 'block', color: '#244b22', fontSize: '0.9rem' }}>
                        {selectedStore.matchedProduct.name}
                      </strong>
                      <span style={{ fontSize: '0.84rem', fontWeight: 700, color: '#3e6b36' }}>
                        {selectedStore.matchedProduct.price}{' '}
                        {formatCurrencyArabic(selectedStore.matchedProduct.currency)}
                      </span>
                    </div>
                  </Link>
                ) : null}

                <div className="nataj-map-preview-meta">
                  <span>
                    <PinIcon size={14} />{' '}
                    {[
                      selectedStore.governorate_name,
                      selectedStore.district_name,
                    ]
                      .filter(Boolean)
                      .join(' - ') || 'اليمن'}
                  </span>
                  {typeof selectedStore.distanceKm === 'number' ? (
                    <span className="nataj-map-distance-pill">
                      يبعد {selectedStore.distanceKm.toFixed(1)} كم
                    </span>
                  ) : null}
                </div>

                <div className="nataj-map-preview-actions">
                  {selectedStore.matchedProduct ? (
                    <Link
                      to={`/products/${selectedStore.matchedProduct.id}`}
                      className="nataj-olive-pill"
                    >
                      عرض تفاصيل المنتج
                    </Link>
                  ) : null}
                  <Link
                    to={
                      selectedStore.username
                        ? `/stores/@${selectedStore.username.replace(/^@/, '')}`
                        : `/stores/${selectedStore.id}`
                    }
                    className={
                      selectedStore.matchedProduct
                        ? 'nataj-sage-pill'
                        : 'nataj-olive-pill'
                    }
                  >
                    زيارة المتجر
                  </Link>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setSelectedStoreId(null)}
                  >
                    إغلاق
                  </button>
                </div>
              </article>
            ) : null}
          </div>

          <aside className="nataj-stores-map-sidebar" aria-label="قائمة المتاجر على الخريطة">
            <div className="nataj-map-sidebar-head">
              <strong>المتاجر الظاهرة ({filteredStores.length})</strong>
              {userCoords ? (
                <span className="nataj-map-sorted-badge">مرتّبة بالأقرب</span>
              ) : null}
            </div>

            {filteredStores.length === 0 ? (
              <EmptyState
                title={
                  (storesMapQuery.data?.length ?? 0) === 0
                    ? 'لا توجد متاجر مثبّتة الإحداثيات على الخريطة بعد'
                    : 'لا توجد متاجر مطابقة على الخريطة'
                }
                description={
                  (storesMapQuery.data?.length ?? 0) === 0
                    ? 'ستظهر المتاجر هنا تلقائيًا بمجرد قيام أصحابها بتحديد موقع المتجر وتفعيل الظهور على الخريطة.'
                    : 'جرّبي تغيير البحث أو المحافظة لعرض المزيد من المتاجر.'
                }
              />
            ) : (
              <div className="nataj-map-sidebar-list">
                {filteredStores.map((store) => (
                  <button
                    key={store.id}
                    type="button"
                    className={`nataj-map-store-row${store.id === selectedStoreId ? ' is-selected' : ''}`}
                    onClick={() => setSelectedStoreId(store.id)}
                  >
                    <div className="nataj-map-store-row-top">
                      <strong>{store.name}</strong>
                      {store.is_verified_store ? (
                        <VerifiedBadgeIcon size={14} />
                      ) : null}
                    </div>
                    {store.matchedProduct ? (
                      <span style={{ fontSize: '0.8rem', color: '#2e6b34', fontWeight: 700 }}>
                        🛍️ {store.matchedProduct.name}
                      </span>
                    ) : null}
                    <span className="nataj-map-store-row-loc">
                      {[store.governorate_name, store.district_name]
                        .filter(Boolean)
                        .join(' - ')}
                    </span>
                    <div className="nataj-map-store-row-stats">
                      <span>{store.followers_count ?? 0} متابع</span>
                      <span>• {store.likes_count ?? 0} إعجاب</span>
                      {typeof store.distanceKm === 'number' ? (
                        <strong className="nataj-map-distance-text">
                          {store.distanceKm.toFixed(1)} كم
                        </strong>
                      ) : null}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </aside>
        </div>
      </main>
    </div>
  );
}
