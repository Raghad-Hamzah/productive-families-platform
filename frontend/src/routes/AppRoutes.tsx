import { Route, Routes } from 'react-router-dom';
import { AdminLayout } from '../layouts/AdminLayout';
import { PublicLayout } from '../layouts/PublicLayout';
import { StoreLayout } from '../layouts/StoreLayout';
import { AdminCampaignFormPage } from '../pages/AdminCampaignFormPage';
import { AdminDashboardPage } from '../pages/AdminDashboardPage';
import { AdminSecurityPage } from '../pages/AdminSecurityPage';
import { AdminTwoFactorPage } from '../pages/AdminTwoFactorPage';
import { CampaignPage } from '../pages/CampaignPage';
import { CartPage } from '../pages/CartPage';
import { CheckoutPage } from '../pages/CheckoutPage';
import { CoordinatorPage } from '../pages/CoordinatorPage';
import { CreateStorePage } from '../pages/CreateStorePage';
import { EmployeeStoresPage } from '../pages/EmployeeStoresPage';
import { FavoritesPage } from '../pages/FavoritesPage';
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage';
import { LoginPage } from '../pages/LoginPage';
import { MerchantTermsPage } from '../pages/MerchantTermsPage';
import { MessagesPage } from '../pages/MessagesPage';
import { MyStoresPage } from '../pages/MyStoresPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { NotificationsPage } from '../pages/NotificationsPage';
import { OffersPage } from '../pages/OffersPage';
import { OrderDetailsPage } from '../pages/OrderDetailsPage';
import { OrdersPage } from '../pages/OrdersPage';
import { HomePage } from '../pages/pages';
import { ProductDetailsPage } from '../pages/ProductDetailsPage';
import { ProductsSearchPage } from '../pages/ProductsSearchPage';
import { ProfilePage } from '../pages/ProfilePage';
import {
  ProfileEditAccountPage,
  ProfileLogoutPage,
  ProfileNotificationsSettingsPage,
  ProfilePrivacySettingsPage,
  ProfileSettingsPage,
} from '../pages/ProfileSettingsPage';
import { PublicUserProfilePage } from '../pages/PublicUserProfilePage';
import { RegisterPage } from '../pages/RegisterPage';
import { SearchPage } from '../pages/SearchPage';
import { StoreAnalyticsPage } from '../pages/StoreAnalyticsPage';
import { StoreDashboardPage } from '../pages/StoreDashboardPage';
import { StoreDetailsEditPage } from '../pages/StoreDetailsEditPage';
import { StoreDetailsPage } from '../pages/StoreDetailsPage';
import { StoreDocumentsPage } from '../pages/StoreDocumentsPage';
import { StoreEmployeesPage } from '../pages/StoreEmployeesPage';
import { StoreFollowersBlocksPage } from '../pages/StoreFollowersBlocksPage';
import { StoreOfferFormPage } from '../pages/StoreOfferFormPage';
import { StoreOffersPage } from '../pages/StoreOffersPage';
import { StoreOrdersPage } from '../pages/StoreOrdersPage';
import { StoreProductFormPage } from '../pages/StoreProductFormPage';
import { StoreProductsPage } from '../pages/StoreProductsPage';
import { StoreSupportChatPage } from '../pages/StoreSupportChatPage';
import { StoresListPage } from '../pages/StoresListPage';
import { StoresMapPage } from '../pages/StoresMapPage';
import { SupportPage } from '../pages/SupportPage';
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
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/search" element={<SearchPage />} />
      <Route path="/products/:productId" element={<ProductDetailsPage />} />

      <Route element={<PublicLayout />}>
        <Route index element={<HomePage />} />
        <Route path="/stores" element={<StoresListPage />} />
        <Route path="/stores/map" element={<StoresMapPage />} />
        <Route path="/stores/:storeId" element={<StoreDetailsPage />} />
        <Route path="/products" element={<ProductsSearchPage />} />
        <Route path="/favorites" element={<FavoritesPage />} />
        <Route path="/offers" element={<OffersPage />} />
        <Route path="/campaign" element={<CampaignPage />} />
        <Route path="/coordinator" element={<CoordinatorPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/support" element={<SupportPage />} />
        <Route path="/terms/merchant" element={<MerchantTermsPage />} />
        <Route path="/users/@:username" element={<PublicUserProfilePage />} />
        <Route path="/users/:userId" element={<PublicUserProfilePage />} />
      </Route>

      <Route element={<RequireAuth />}>
        <Route element={<PublicLayout />}>
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/orders/:orderId" element={<OrderDetailsPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/messages" element={<MessagesPage mode="customer" />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/profile/settings" element={<ProfileSettingsPage />} />
          <Route path="/profile/settings/edit" element={<ProfileEditAccountPage />} />
          <Route
            path="/profile/settings/notifications"
            element={<ProfileNotificationsSettingsPage />}
          />
          <Route
            path="/profile/settings/privacy"
            element={<ProfilePrivacySettingsPage />}
          />
          <Route path="/profile/settings/logout" element={<ProfileLogoutPage />} />
          <Route path="/my-stores" element={<MyStoresPage />} />
          <Route path="/stores/new" element={<CreateStorePage />} />
          <Route path="/store/my-work" element={<EmployeeStoresPage />} />
          <Route path="/store/invitations" element={<EmployeeStoresPage />} />
        </Route>

        <Route path="/admin/2fa" element={<AdminTwoFactorPage />} />
        <Route path="/admin/security" element={<AdminSecurityPage />} />

        <Route element={<RequireStoreAccess />}>
          <Route path="/store" element={<StoreLayout />}>
            <Route index element={<StoreDashboardPage />} />
            <Route path=":storeId" element={<StoreDashboardPage />} />
            <Route path=":storeId/details" element={<StoreDetailsEditPage />} />
            <Route path=":storeId/employees" element={<StoreEmployeesPage />} />
            <Route path=":storeId/documents" element={<StoreDocumentsPage />} />
            <Route path=":storeId/followers" element={<StoreFollowersBlocksPage />} />
            <Route path=":storeId/analytics" element={<StoreAnalyticsPage />} />
          </Route>
        </Route>

        <Route
          element={
            <RequireStoreAccess
              requiredAnyEmployeePermission={[
                'manage_products',
                'manage_campaign_products',
              ]}
            />
          }
        >
          <Route path="/store" element={<StoreLayout />}>
            <Route path=":storeId/offers" element={<StoreOffersPage />} />
            <Route path=":storeId/offers/new" element={<StoreOfferFormPage />} />
            <Route
              path=":storeId/offers/:offerId/edit"
              element={<StoreOfferFormPage />}
            />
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

        <Route
          element={
            <RequireStoreAccess requiredEmployeePermission="manage_orders" />
          }
        >
          <Route path="/store" element={<StoreLayout />}>
            <Route path=":storeId/orders" element={<StoreOrdersPage />} />
          </Route>
        </Route>

        <Route
          element={
            <RequireStoreAccess requiredEmployeePermission="reply_to_conversations" />
          }
        >
          <Route path="/store" element={<StoreLayout />}>
            <Route
              path=":storeId/messages"
              element={<MessagesPage mode="store" />}
            />
          </Route>
        </Route>

        <Route element={<RequireStoreAccess />}>
          <Route path="/store" element={<StoreLayout />}>
            <Route path=":storeId/support" element={<StoreSupportChatPage />} />
          </Route>
        </Route>

        <Route element={<RequireAdminGate />}>
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminDashboardPage />} />
          </Route>
        </Route>

        <Route element={<RequireAdminGate requiredPermission="manage_campaigns" />}>
          <Route path="/admin" element={<AdminLayout />}>
            <Route path="campaigns/new" element={<AdminCampaignFormPage />} />
            <Route
              path="campaigns/:campaignId/edit"
              element={<AdminCampaignFormPage />}
            />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}