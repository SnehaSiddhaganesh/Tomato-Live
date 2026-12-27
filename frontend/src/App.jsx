import { Navigate, Route, Routes } from 'react-router-dom';
import AppLayout from './layouts/AppLayout';
import ProtectedRoute from './routes/ProtectedRoute';
import HomePage from './pages/HomePage';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import RestaurantsPage from './pages/restaurants/RestaurantsPage';
import RestaurantDetailPage from './pages/restaurants/RestaurantDetailPage';
import UnauthorizedPage from './pages/UnauthorizedPage';
import NotFoundPage from './pages/NotFoundPage';
import DashboardLayout from './layouts/DashboardLayout';
import DashboardPlaceholderPage from './pages/dashboard/DashboardPlaceholderPage';
import OrderTrackingPage from './pages/dashboard/OrderTrackingPage';
import CheckoutPage from './pages/customer/CheckoutPage';
import CustomerProfilePage from './pages/customer/CustomerProfilePage';
import SupportPage from './pages/customer/SupportPage';
import RestaurantProfilePage from './pages/restaurant/RestaurantProfilePage';
import RestaurantMenuPage from './pages/restaurant/RestaurantMenuPage';
import RiderProfilePage from './pages/rider/RiderProfilePage';
import RiderOffersPage from './pages/rider/RiderOffersPage';
import AdminDashboardPage from './pages/admin/AdminDashboardPage';
import PaymentStatusPage from './pages/payments/PaymentStatusPage';
import CustomerOverviewPage from './pages/customer/CustomerOverviewPage';

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="/checkout" element={
          <ProtectedRoute roles={['CUSTOMER']} />
        }>
          <Route index element={<CheckoutPage />} />
        </Route>
        <Route path="/restaurants" element={<RestaurantsPage />} />
        <Route path="/restaurants/:restaurantId" element={<RestaurantDetailPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/unauthorized" element={<UnauthorizedPage />} />

        <Route element={<ProtectedRoute roles={['CUSTOMER']} />}>
          <Route element={<DashboardLayout />}>
            <Route path="/customer" element={<CustomerOverviewPage />} />
            <Route path="/customer/restaurants" element={<RestaurantsPage />} />
            <Route path="/customer/orders/:id" element={<OrderTrackingPage />} />
            <Route path="/customer/profile" element={<CustomerProfilePage />} />
            <Route path="/customer/support" element={<SupportPage />} />
            <Route path="/customer/payment" element={<PaymentStatusPage />} />
          </Route>
        </Route>
        <Route element={<ProtectedRoute roles={['RESTAURANT']} />}>
          <Route element={<DashboardLayout />}>
            <Route path="/restaurant" element={<DashboardPlaceholderPage title="Restaurant overview" description="Your restaurant workspace." />} />
            <Route path="/restaurant/profile" element={<RestaurantProfilePage />} />
            <Route path="/restaurant/menu" element={<RestaurantMenuPage />} />
          </Route>
        </Route>
        <Route element={<ProtectedRoute roles={['RIDER']} />}>
          <Route element={<DashboardLayout />}>
            <Route path="/rider" element={<DashboardPlaceholderPage title="Rider overview" description="Your rider workspace." />} />
            <Route path="/rider/profile" element={<RiderProfilePage />} />
            <Route path="/rider/offers" element={<RiderOffersPage />} />
          </Route>
        </Route>
        <Route element={<ProtectedRoute roles={['ADMIN']} />}>
          <Route element={<DashboardLayout />}>
            <Route path="/admin" element={<AdminDashboardPage />} />
          </Route>
        </Route>

        <Route path="/home" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
