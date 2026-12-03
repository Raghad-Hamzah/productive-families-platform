import { Route, Routes } from 'react-router-dom';
import { AdminLayout } from '../layouts/AdminLayout';
import { PublicLayout } from '../layouts/PublicLayout';
import { StoreLayout } from '../layouts/StoreLayout';
import {
  AdminDashboardPage,
  HomePage,
  LoginPage,
  StoreDashboardPage,
  StorePage,
} from '../pages/pages';
import { NotFoundPage } from '../pages/NotFoundPage';
import { RequireAuth, RequireRole } from './guards';

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/stores/:storeId" element={<StorePage />} />
      </Route>

      <Route element={<RequireAuth />}>
        <Route element={<RequireRole allowedRoles={['store']} />}>
          <Route path="/store" element={<StoreLayout />}>
            <Route index element={<StoreDashboardPage />} />
          </Route>
        </Route>

        <Route element={<RequireRole allowedRoles={['admin']} />}>
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminDashboardPage />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
