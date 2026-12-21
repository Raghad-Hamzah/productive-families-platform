import { Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { StoreIcon } from '../components/AppIcons';
import '../pages/storeManagement.css';

type AccessibleStoreOption = {
  id: number;
  label: string;
};

export function StoreLayout() {
  const { user, profile } = useAuth();
  const { storeId } = useParams<{ storeId?: string }>();
  const location = useLocation();
  const navigate = useNavigate();

  const storeOptionsMap = new Map<number, AccessibleStoreOption>();

  for (const store of profile?.ownedStores ?? []) {
    storeOptionsMap.set(store.id, {
      id: store.id,
      label: `${store.name ?? `متجر #${store.id}`} (مالك)`,
    });
  }

  for (const ownedId of user?.ownedStoreIds ?? []) {
    if (!storeOptionsMap.has(ownedId)) {
      storeOptionsMap.set(ownedId, {
        id: ownedId,
        label: `متجر #${ownedId} (مالك)`,
      });
    }
  }

  for (const empStore of user?.employeeStores ?? []) {
    if (!storeOptionsMap.has(empStore.storeId)) {
      storeOptionsMap.set(empStore.storeId, {
        id: empStore.storeId,
        label: `${empStore.storeName ?? `متجر #${empStore.storeId}`} (موظف)`,
      });
    }
  }

  const accessibleStores = Array.from(storeOptionsMap.values());
  const parsedParamId = storeId ? Number(storeId) : NaN;
  const activeStoreId =
    Number.isInteger(parsedParamId) && parsedParamId > 0
      ? parsedParamId
      : (accessibleStores[0]?.id ?? 0);

  const activeSubSection = location.pathname.includes('/products')
    ? '/products'
    : location.pathname.includes('/offers')
      ? '/offers'
      : location.pathname.endsWith('/details')
        ? '/details'
        : location.pathname.endsWith('/employees')
          ? '/employees'
          : location.pathname.endsWith('/documents')
            ? '/documents'
            : location.pathname.endsWith('/followers')
              ? '/followers'
              : '';

  return (
    <div className="nataj-store-stage">
      {accessibleStores.length > 1 ? (
        <div className="nataj-store-switcher-bar">
          <label className="nataj-store-switcher-label">
            <StoreIcon size={17} />
            <span>المتجر النشط:</span>
            <select
              aria-label="تبديل المتجر"
              className="store-switcher-select"
              value={String(activeStoreId)}
              onChange={(event) => {
                const nextId = Number(event.target.value);
                if (Number.isInteger(nextId) && nextId > 0) {
                  navigate(`/store/${nextId}${activeSubSection}`);
                }
              }}
            >
              {accessibleStores.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}

      <Outlet />
    </div>
  );
}
