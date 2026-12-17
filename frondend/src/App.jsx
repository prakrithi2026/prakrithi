import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { SiteConfigProvider } from './context/SiteConfigContext';
import { CartProvider } from './context/CartContext';
import { WishlistProvider } from './context/WishlistContext';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/storefront/ProtectedRoute';
import HomePage from './pages/HomePage';
import ShopPage from './pages/ShopPage';
import CategoriesPage from './pages/CategoriesPage';
import ProductPage from './pages/ProductPage';
import ProfilePage from './pages/ProfilePage';
import ContactPage from './pages/ContactPage';
import NotFoundPage from './pages/NotFoundPage';
import PaymentPage from './pages/PaymentPage';
import OrdersPage from './pages/OrdersPage';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import OurStoryPage from './pages/OurStoryPage';
import BlogPage from './pages/BlogPage';
import BlogDetailPage from './pages/BlogDetailPage';
import TermsPage from './pages/TermsPage';
import PrivacyPolicyPage from './pages/PrivacyPolicyPage';
import RefundPolicyPage from './pages/RefundPolicyPage';
import WriteReviewPage from './pages/WriteReviewPage';
import DashboardLayout from './components/dashboard/DashboardLayout';
import ScrollToTop from './components/ScrollToTop';
import ErrorBoundary from './components/ErrorBoundary';
import './App.css';

function App() {
  return (
    <ErrorBoundary>
      <SiteConfigProvider>
        <AuthProvider>
          <CartProvider>
            <WishlistProvider>
              <BrowserRouter>
                <ScrollToTop />
                <ErrorBoundary>
                  <Routes>
                {/* Storefront — public */}
                <Route path="/"        element={<HomePage />} />
                <Route path="/shop"    element={<ShopPage />} />
                <Route path="/products" element={<Navigate to="/shop" replace />} />
                <Route path="/product"  element={<Navigate to="/shop" replace />} />
                <Route path="/categories" element={<CategoriesPage />} />
                <Route path="/category"   element={<CategoriesPage />} />
                <Route path="/our-story" element={<OurStoryPage />} />
                <Route path="/blog" element={<BlogPage />} />
                <Route path="/blog/:id" element={<BlogDetailPage />} />
                <Route path="/news" element={<Navigate to="/blog" replace />} />
                <Route path="/product/:id" element={<ProductPage />} />
                <Route path="/write-review" element={<WriteReviewPage />} />
                <Route path="/reviews" element={<WriteReviewPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/terms-and-conditions" element={<TermsPage />} />
                <Route path="/terms"   element={<Navigate to="/terms-and-conditions" replace />} />
                <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
                <Route path="/privacy" element={<Navigate to="/privacy-policy" replace />} />
                <Route path="/refund-policy" element={<RefundPolicyPage />} />
                <Route path="/return-and-refund-policy" element={<Navigate to="/refund-policy" replace />} />
                <Route path="/returns" element={<Navigate to="/refund-policy" replace />} />
                <Route path="/refund"  element={<Navigate to="/refund-policy" replace />} />
                <Route path="/login"   element={<LoginPage />} />
                <Route path="/signup"  element={<SignupPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/payment" element={<PaymentPage />} />
                <Route path="/track-order" element={<OrdersPage />} />
                <Route path="/track-order/:trackingId" element={<OrdersPage />} />

                {/* Storefront — protected (requires login) */}
                <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
                <Route path="/orders"  element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />

                {/* Dashboard */}
                <Route path="/dashboard" element={<DashboardLayout />} />
                <Route path="/dashbord" element={<Navigate to="/dashboard" replace />} />

                {/* 404 */}
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </ErrorBoundary>
          </BrowserRouter>
        </WishlistProvider>
      </CartProvider>
    </AuthProvider>
  </SiteConfigProvider>
</ErrorBoundary>
  );
}

export default App;
