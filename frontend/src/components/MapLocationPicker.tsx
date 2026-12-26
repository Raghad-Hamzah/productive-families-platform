import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import '../pages/storesMap.css';
import { attachResilientTileLayer } from '../utils/leafletTiles';
import { CloseIcon, PinIcon } from './AppIcons';

const DEFAULT_YEMEN_CENTER: [number, number] = [13.9667, 44.1833]; // إب / وسط اليمن

function createPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'nataj-leaflet-pin-wrap',
    html: '<div class="nataj-leaflet-pin-dot is-selected">📍</div>',
    iconSize: [34, 34],
    iconAnchor: [17, 34],
  });
}

type MapLocationPickerProps = {
  open: boolean;
  latitude: string;
  longitude: string;
  onClose: () => void;
  onConfirm: (coords: { latitude: string; longitude: string }) => void;
};

export function MapLocationPicker({
  open,
  latitude,
  longitude,
  onClose,
  onConfirm,
}: MapLocationPickerProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  const initialLat = Number(latitude);
  const initialLng = Number(longitude);
  const hasValidInitial =
    Number.isFinite(initialLat) &&
    Number.isFinite(initialLng) &&
    latitude.trim() !== '' &&
    longitude.trim() !== '';

  const [picked, setPicked] = useState<{ lat: number; lng: number } | null>(
    () => (hasValidInitial ? { lat: initialLat, lng: initialLng } : null),
  );
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [tilesUnavailable, setTilesUnavailable] = useState(false);

  useEffect(() => {
    if (!open || !mapContainerRef.current) return;

    const startCenter: [number, number] = picked
      ? [picked.lat, picked.lng]
      : DEFAULT_YEMEN_CENTER;

    const map = L.map(mapContainerRef.current, {
      center: startCenter,
      zoom: picked ? 14 : 7,
      zoomControl: true,
    });

    const detachTiles = attachResilientTileLayer(map, 'satellite', {
      onTileLoaded: () => setTilesUnavailable(false),
      onAllFailed: () => setTilesUnavailable(true),
    });

    if (picked) {
      markerRef.current = L.marker([picked.lat, picked.lng], {
        icon: createPinIcon(),
      }).addTo(map);
    }

    map.on('click', (event: L.LeafletMouseEvent) => {
      const { lat, lng } = event.latlng;
      setPicked({ lat, lng });
      setGeoError(null);
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng]);
      } else {
        markerRef.current = L.marker([lat, lng], {
          icon: createPinIcon(),
        }).addTo(map);
      }
    });

    mapInstanceRef.current = map;

    const handleResize = () => {
      map.invalidateSize();
    };
    window.addEventListener('resize', handleResize);

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 250);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.clearTimeout(resizeTimer);
      detachTiles();
      map.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function handleLocateMe() {
    setGeoError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError('متصفحك لا يدعم تحديد الموقع الجغرافي.');
      return;
    }

    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        setPicked({ lat, lng });
        setGeoLoading(false);

        const map = mapInstanceRef.current;
        if (map) {
          map.setView([lat, lng], 15);
          if (markerRef.current) {
            markerRef.current.setLatLng([lat, lng]);
          } else {
            markerRef.current = L.marker([lat, lng], {
              icon: createPinIcon(),
            }).addTo(map);
          }
        }
      },
      () => {
        setGeoLoading(false);
        setGeoError('تعذر الوصول لموقعك الحالي. يمكنك النقر مباشرة على الخريطة.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  if (!open) return null;

  return (
    <div
      className="nataj-modal-overlay"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="map-picker-heading"
        className="nataj-inline-modal nataj-map-picker-modal"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="nataj-inline-modal-header">
          <h2 id="map-picker-heading">تحديد موقع المتجر على الخريطة</h2>
          <button
            type="button"
            className="nataj-inline-modal-close"
            aria-label="إغلاق الخريطة"
            onClick={onClose}
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <p className="nataj-map-picker-hint">
          انقر على أي نقطة على الخريطة لتثبيت دبوس المتجر، أو استخدم زر «تحديد
          موقعي الحالي».
        </p>

        <div className="nataj-map-picker-toolbar">
          <button
            type="button"
            className="nataj-sage-pill"
            disabled={geoLoading}
            onClick={handleLocateMe}
          >
            <PinIcon size={16} />
            <span>{geoLoading ? 'جارٍ تحديد موقعك...' : 'تحديد موقعي الحالي'}</span>
          </button>

          {picked ? (
            <span dir="ltr" className="nataj-map-coords-badge">
              {picked.lat.toFixed(5)}, {picked.lng.toFixed(5)}
            </span>
          ) : null}
        </div>

        {geoError ? (
          <p className="field-error" role="alert">
            {geoError}
          </p>
        ) : null}

        {tilesUnavailable ? (
          <p className="field-error" role="status">
            تعذر تحميل صور الخريطة من الإنترنت حاليًا. تحقّق من الاتصال بالإنترنت أو انقر على الخريطة لتثبيت الموقع.
          </p>
        ) : null}

        <div
          ref={mapContainerRef}
          className="nataj-map-picker-canvas"
          style={{ width: '100%', height: '340px' }}
          aria-label="خريطة اختيار موقع المتجر"
        />

        <div className="nataj-map-picker-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            إلغاء
          </button>
          <button
            type="button"
            className="nataj-olive-pill"
            disabled={!picked}
            onClick={() => {
              if (!picked) return;
              onConfirm({
                latitude: picked.lat.toFixed(6),
                longitude: picked.lng.toFixed(6),
              });
              onClose();
            }}
          >
            اعتماد الموقع وتفعيل الظهور على الخريطة
          </button>
        </div>
      </div>
    </div>
  );
}
