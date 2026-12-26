import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import {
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
import { listMapStores, type StoreDetails } from '../services/storesService';
import {
  attachResilientTileLayer,
  type MapLayerMode,
} from '../utils/leafletTiles';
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

function createStorePinIcon(isVerified: boolean, isSelected: boolean): L.DivIcon {
  const cls = [
    'nataj-map-store-pin',
    isVerified ? 'is-verified' : '',
    isSelected ? 'is-selected' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return L.divIcon({
    className: 'nataj-leaflet-pin-wrap',
    html: `<div class="${cls}">${isVerified ? '✓' : '🏪'}</div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 34],
  });
}

type MapStoreWithDistance = StoreDetails & {
  latNum: number;
  lngNum: number;
  distanceKm: number | null;
};

export function StoresMapPage() {
  const [searchParams] = useSearchParams();
  const initialStoreIdParam = Number(searchParams.get('storeId'));
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const [searchText, setSearchText] = useState('');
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
  const [layerMode, setLayerMode] = useState<MapLayerMode>('streets');
  const [tilesUnavailable, setTilesUnavailable] = useState(false);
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

  const filteredStores = useMemo<MapStoreWithDistance[]>(() => {
    const raw = storesMapQuery.data ?? [];
    const q = searchText.trim().toLowerCase().replace(/^@/, '');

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
        if (q) {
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
  ]);

  const selectedStore = useMemo(
    () => filteredStores.find((s) => s.id === selectedStoreId) ?? null,
    [filteredStores, selectedStoreId],
  );

  // تهيئة خريطة Leaflet مرة واحدة
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 7,
      zoomControl: true,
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
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // ربط طبقة البلاطات مع تبديل تلقائي بين CARTO / Esri / OSM أو وضع القمر الصناعي
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    return attachResilientTileLayer(map, layerMode, {
      onTileLoaded: () => setTilesUnavailable(false),
      onAllFailed: () => setTilesUnavailable(true),
    });
  }, [layerMode]);

  // تحديث الدبابيس عند تغيّر المتاجر أو التحديد أو موقع المستخدم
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
              تصفحي متاجر الأسر المنتجة القريبة منك على الخريطة التفاعلية
            </p>
          </div>
          <BackButton to="/stores" label="العودة للمتاجر" />
        </header>

        <section
          className="nataj-stores-map-toolbar"
          aria-label="البحث والتصفية على الخريطة"
        >
          <div className="nataj-map-search-box">
            <SearchIcon size={18} />
            <input
              type="search"
              aria-label="ابحث باسم المتجر أو @username"
              placeholder="ابحث باسم المتجر أو @username..."
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
            />
          </div>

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
            onClick={() => {
              setTilesUnavailable(false);
              setLayerMode((prev) =>
                prev === 'streets' ? 'satellite' : 'streets',
              );
            }}
          >
            <span>
              {layerMode === 'streets' ? '🛰️ قمر صناعي' : '🗺️ خريطة شوارع'}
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

        {storesMapQuery.isPending ? (
          <LoadingState label="جارٍ تحميل خريطة المتاجر..." />
        ) : storesMapQuery.isError ? (
          <ErrorState
            message="تعذر تحميل بيانات خريطة المتاجر حاليًا."
            onRetry={() => void storesMapQuery.refetch()}
          />
        ) : (
          <div className="nataj-stores-map-grid">
            <div className="nataj-stores-map-stage">
              <div
                ref={mapContainerRef}
                className="nataj-stores-map-canvas"
                style={{ width: '100%', minHeight: '420px' }}
                aria-label="خريطة المتاجر التفاعلية"
              />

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
                    <span>• {selectedStore.followers_count ?? 0} متابع</span>
                    <span>• {selectedStore.likes_count ?? 0} إعجاب</span>
                  </div>

                  <Link
                    to={
                      selectedStore.username
                        ? `/stores/@${selectedStore.username.replace(/^@/, '')}`
                        : `/stores/${selectedStore.id}`
                    }
                    state={{ backTo: '/stores/map' }}
                    className="nataj-olive-pill nataj-map-open-store-btn"
                  >
                    عرض المتجر
                  </Link>
                </article>
              ) : null}
            </div>

            <aside
              className="nataj-stores-map-sidebar"
              aria-label="قائمة المتاجر على الخريطة"
            >
              <div className="nataj-map-sidebar-head">
                <strong>المتاجر الظاهرة ({filteredStores.length})</strong>
                {userCoords ? (
                  <span className="nataj-map-sorted-badge">مرتبة بالأقرب</span>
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
        )}
      </main>
    </div>
  );
}
