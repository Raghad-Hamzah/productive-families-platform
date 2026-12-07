import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../app/useAuth';
import { LammaLogo, StoreIcon, UserIcon } from '../components/AppIcons';
import '../pages/storeManagement.css';

type AccessibleStoreOption = {
  id: number;
  label: string;
};

export function StoreLayout() {
  const { user, profile, signOut } = useAuth();
  const { storeId } = useParams<{ storeId?: string }>();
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

  return (
    <div className="app-shell">
      <header className="app-header">
        <Link to="/" className="brand" aria-label="لمّة — الرئيسية">
          <LammaLogo compact showTagline={false} />
        </Link>

        <nav aria-label="تنقل لوحة المتجر">
          <NavLink to="/store" end>
            لوحة المتجر
          </NavLink>
          <NavLink to="/store/invitations">دعوات العمل</NavLink>
          <NavLink to="/stores/new">متجر جديد</NavLink>
          <NavLink to="/profile">حسابي</NavLink>
        </nav>

        <div className="header-actions">
          {accessibleStores.length > 1 ? (
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <StoreIcon size={16} />
              <select
                aria-label="تبديل المتجر"
                className="store-switcher-select"
                value={String(activeStoreId)}
                onChange={(event) => {
                  const nextId = Number(event.target.value);
                  if (Number.isInteger(nextId) && nextId > 0) {
                    navigate(`/store/${nextId}`);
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
          ) : null}

          <Link to="/profile" className="icon-circle-btn" aria-label={user?.name ?? 'حسابي'}>
            <UserIcon size={18} />
          </Link>

          <button type="button" className="nav-button" onClick={signOut}>
            تسجيل الخروج
          </button>
        </div>
      </header>

      <main className="app-content">
        <Outlet />
      </main>
    </div>
  );
}