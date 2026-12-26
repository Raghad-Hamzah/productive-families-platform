import L from 'leaflet';

export type MapLayerMode = 'streets' | 'satellite';

type TileProviderConfig = {
  url: string;
  options: L.TileLayerOptions;
};

const STREET_PROVIDERS: TileProviderConfig[] = [
  {
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    options: {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      subdomains: 'abcd',
      maxZoom: 19,
    },
  },
  {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    options: {
      attribution: 'Tiles &copy; Esri',
      maxZoom: 19,
    },
  },
  {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    options: {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    },
  },
];

const SATELLITE_PROVIDER: TileProviderConfig = {
  url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  options: {
    attribution: 'Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics',
    maxZoom: 19,
  },
};

/**
 * يضيف طبقة بلاطات موثوقة لـ Leaflet مع تبديل تلقائي فوري عند فشل التحميل
 * (CARTO Voyager ← Esri World Street Map ← OpenStreetMap) أو وضع القمر الصناعي.
 */
export function attachResilientTileLayer(
  map: L.Map,
  mode: MapLayerMode,
  callbacks?: {
    onTileLoaded?: () => void;
    onAllFailed?: () => void;
  },
): () => void {
  const providers = mode === 'satellite' ? [SATELLITE_PROVIDER] : STREET_PROVIDERS;
  let currentIndex = 0;
  let errorCount = 0;
  let loadedAny = false;
  let activeLayer: L.TileLayer | null = null;
  let disposed = false;

  function mountProvider(index: number) {
    if (disposed) return;
    if (activeLayer) {
      map.removeLayer(activeLayer);
      activeLayer = null;
    }

    const provider = providers[index];
    if (!provider) {
      callbacks?.onAllFailed?.();
      return;
    }

    errorCount = 0;
    const layer = L.tileLayer(provider.url, provider.options);

    layer.on('tileload', () => {
      if (disposed) return;
      loadedAny = true;
      callbacks?.onTileLoaded?.();
    });

    layer.on('tileerror', () => {
      if (disposed) return;
      errorCount += 1;
      // إذا فشل المزود الحالي قبل تحميل أي بلاطة أو تكررت الأخطاء، بدّل للمزود التالي فورًا
      if ((!loadedAny && errorCount >= 2) || errorCount >= 5) {
        currentIndex += 1;
        if (currentIndex < providers.length) {
          mountProvider(currentIndex);
        } else if (!loadedAny) {
          callbacks?.onAllFailed?.();
        }
      }
    });

    layer.addTo(map);
    activeLayer = layer;
  }

  mountProvider(0);

  return () => {
    disposed = true;
    if (activeLayer) {
      map.removeLayer(activeLayer);
      activeLayer = null;
    }
  };
}
