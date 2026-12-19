import { Route, Routes } from 'react-router-dom';
import { AdminLayout } from '../layouts/AdminLayout';
import { PublicLayout } from '../layouts/PublicLayout';
import { StoreLayout } from '../layouts/StoreLayout';
import { AdminDashboardPage } from '../pages/AdminDashboardPage';
import { AdminTwoFactorPage } from '../pages/AdminTwoFactorPage';
import { CreateStorePage } from '../pages/CreateStorePage';
import { EmployeeStoresPage } from '../pages/EmployeeStoresPage';
import { LoginPage } from '../pages/LoginPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { HomePage } from '../pages/pages';
import { PlaceholderPage } from '../pages/PlaceholderPage';
import { ProductDetailsPage } from '../pages/ProductDetailsPage';
import { ProductsSearchPage } from '../pages/ProductsSearchPage';
import { ProfilePage } from '../pages/ProfilePage';
import { RegisterPage } from '../pages/RegisterPage';
import { SearchPage } from '../pages/SearchPage';
import { StoreDashboardPage } from '../pages/StoreDashboardPage';
import { StoreDetailsEditPage } from '../pages/StoreDetailsEditPage';
import { StoreDetailsPage } from '../pages/StoreDetailsPage';
import { StoreDocumentsPage } from '../pages/StoreDocumentsPage';
import { StoreEmployeesPage } from '../pages/StoreEmployeesPage';
import { StoreProductFormPage } from '../pages/StoreProductFormPage';
import { StoreProductsPage } from '../pages/StoreProductsPage';
import { StoresListPage } from '../pages/StoresListPage';
import {
  RequireAdminGate,
  RequireAuth,
  RequireStoreAccess,
} from './guards';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/search" element={<SearchPage />} />
      <Route path="/products/:productId" element={<ProductDetailsPage />} />

      <Route element={<PublicLayout />}>
        <Route index element={<HomePage />} />
        <Route path="/stores" element={<StoresListPage />} />
        <Route path="/stores/:storeId" element={<StoreDetailsPage />} />
        <Route path="/products" element={<ProductsSearchPage />} />
        <Route
          path="/offers"
          element={
            <PlaceholderPage
              title="العروض الموسمية والخصومات"
              description="سيتم إطلاق قسم العروض في الإصدار v0.4."
            />
          }
        />
      </Route>

      <Route element={<RequireAuth />}>
        <Route element={<PublicLayout />}>
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/stores/new" element={<CreateStorePage />} />
          <Route path="/store/my-work" element={<EmployeeStoresPage />} />
          <Route path="/store/invitations" element={<EmployeeStoresPage />} />
        </Route>

        <Route path="/admin/2fa" element={<AdminTwoFactorPage />} />

        <Route element={<RequireStoreAccess />}>
          <Route path="/store" element={<StoreLayout />}>
            <Route index element={<StoreDashboardPage />} />
            <Route path=":storeId" element={<StoreDashboardPage />} />
            <Route path=":storeId/details" element={<StoreDetailsEditPage />} />
            <Route path=":storeId/employees" element={<StoreEmployeesPage />} />
            <Route path=":storeId/documents" element={<StoreDocumentsPage />} />
          </Route>
        </Route>

        <Route
          element={
            <RequireStoreAccess requiredEmployeePermission="manage_products" />
          }
        >
          <Route path="/store" element={<StoreLayout />}>
            <Route path=":storeId/products" element={<StoreProductsPage />} />
            <Route
              path=":storeId/products/new"
              element={<StoreProductFormPage />}
            />
            <Route
              path=":storeId/products/:productId/edit"
              element={<StoreProductFormPage />}
            />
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