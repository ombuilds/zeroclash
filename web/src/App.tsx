import { Route, Routes } from 'react-router-dom';
import { ScrollToTop } from './components/ScrollToTop';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AppointmentsPage } from './pages/AppointmentsPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ProviderBookingPage } from './pages/ProviderBookingPage';
import { ProviderWorkspacePage } from './pages/ProviderWorkspacePage';
import { RegisterPage } from './pages/RegisterPage';

export function App() {
  return (
    <>
      <ScrollToTop />
      <div className="app-shell">
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <Header />
        <main id="main" className="site-main">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/providers/:id" element={<ProviderBookingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route
              path="/appointments"
              element={
                <ProtectedRoute role="customer">
                  <AppointmentsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/provider"
              element={
                <ProtectedRoute role="provider">
                  <ProviderWorkspacePage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </main>
        <Footer />
      </div>
    </>
  );
}
