import { Route, Routes } from 'react-router-dom';
import { AdminLayout } from '../layouts/AdminLayout';
import { PublicLayout } from '../layouts/PublicLayout';
import { StoreLayout } from '../layouts/StoreLayout';
import { LoginPage } from '../pages/LoginPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import {
  AdminDashboardPage,
  AdminTwoFactorPage,
  HomePage,
  StoreDashboardPage,
  StorePage,
} from '../pages/pages';
import { ProfilePage } from '../pages/ProfilePage';
import { RegisterPage } from '../pages/RegisterPage';
import {
  RequireAdminGate,
  RequireAuth,
  RequireStoreAccess,
} from './guards';

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/stores/:storeId" element={<StorePage />} />
      </Route>

      <Route element={<RequireAuth />}>
        <Route element={<PublicLayout />}>
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/admin/2fa" element={<AdminTwoFactorPage />} />
        </Route>

        <Route element={<RequireStoreAccess />}>
          <Route path="/store" element={<StoreLayout />}>
            <Route index element={<StoreDashboardPage />} />
          </Route>
        </Route>

        <Route element={<RequireAdminGate />}>
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminDashboardPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}