import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth';
import { AppShell } from './AppShell';
import { LoginPage } from './pages/LoginPage';
import { HomePage } from './pages/HomePage';
import { LeadsPage } from './pages/LeadsPage';
import { LeadDetailPage } from './pages/LeadDetailPage';
import { JobsPage } from './pages/JobsPage';
import { JobDetailPage } from './pages/JobDetailPage';
import { DashboardPage } from './pages/DashboardPage';
import { ReportsPage } from './pages/ReportsPage';
import { TicketsPage } from './pages/TicketsPage';
import { ProductsPage } from './pages/ProductsPage';
import { AccessoriesPage } from './pages/AccessoriesPage';
import { SubscriptionsPage } from './pages/SubscriptionsPage';
import { BlogsPage } from './pages/BlogsPage';
import { WebsiteHomePage } from './pages/WebsiteHomePage';
import { EventsPage } from './pages/EventsPage';
import { ContactPage } from './pages/ContactPage';
import { ContactFormsPage } from './pages/ContactFormsPage';
import { NewsletterPage } from './pages/NewsletterPage';
import { LegalPage } from './pages/LegalPage';
import { ShopPage } from './pages/ShopPage';
import { AdminPage } from './pages/AdminPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ShortLinksPage } from './pages/ShortLinksPage';
import { ChatPage } from './pages/ChatPage';
import { FeedsPage } from './pages/FeedsPage';
import { ProfilePage } from './pages/ProfilePage';
import { SuccessPaymentPage } from './pages/SuccessPaymentPage';
import { NewOrderPage } from './pages/NewOrderPage';
import { PublicSchedulePage, PublicSignPage } from './pages/CustomerPortalPages';
import { RequirePermission, RequireRole } from './permissions';
import { isDesktopApp } from './lib/desktop';

function Private({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <p className="muted" style={{ padding: '2rem' }}>Loading…</p>;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function DesktopOnly({ children }: { children: React.ReactNode }) {
  if (!isDesktopApp()) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/shop" element={<ShopPage />} />
      <Route path="/success-payment" element={<SuccessPaymentPage />} />
      <Route path="/p/schedule/:token" element={<PublicSchedulePage />} />
      <Route path="/p/sign/:token" element={<PublicSignPage />} />
      <Route
        path="/"
        element={
          <Private>
            <AppShell />
          </Private>
        }
      >
        <Route index element={isDesktopApp() ? <Navigate to="/feeds" replace /> : <HomePage />} />
        <Route
          path="leads"
          element={
            <RequirePermission perm={['leads:read', 'leads:read_own']}>
              <LeadsPage />
            </RequirePermission>
          }
        />
        <Route
          path="leads/:id"
          element={
            <RequirePermission perm={['leads:read', 'leads:read_own']}>
              <LeadDetailPage />
            </RequirePermission>
          }
        />
        <Route
          path="jobs"
          element={
            <RequirePermission perm={['jobs:read', 'jobs:read_own']}>
              <JobsPage />
            </RequirePermission>
          }
        />
        <Route
          path="jobs/new"
          element={
            <RequirePermission perm={['jobs:create']}>
              <NewOrderPage />
            </RequirePermission>
          }
        />
        <Route
          path="jobs/:id"
          element={
            <RequirePermission perm={['jobs:read', 'jobs:read_own']}>
              <JobDetailPage />
            </RequirePermission>
          }
        />
        <Route
          path="dashboard"
          element={
            <RequireRole role="admin">
              <DashboardPage />
            </RequireRole>
          }
        />
        <Route
          path="reports"
          element={
            <RequirePermission perm={['dashboard:read', 'jobs:read', 'jobs:export']}>
              <ReportsPage />
            </RequirePermission>
          }
        />
        <Route
          path="tickets"
          element={
            <RequirePermission perm={['tickets:read', 'tickets:manage']}>
              <TicketsPage />
            </RequirePermission>
          }
        />
        <Route path="short-links" element={<ShortLinksPage />} />
        <Route path="chat" element={<ChatPage />} />
        <Route path="chat/:channelId" element={<ChatPage />} />
        <Route path="profile/:id" element={<ProfilePage />} />
        <Route
          path="feeds"
          element={
            <DesktopOnly>
              <FeedsPage />
            </DesktopOnly>
          }
        />
        <Route
          path="notifications"
          element={
            <RequirePermission perm="notifications:read">
              <NotificationsPage />
            </RequirePermission>
          }
        />
        <Route
          path="home"
          element={
            <RequirePermission perm={['home:read', 'home:manage', 'products:read', 'products:manage']}>
              <WebsiteHomePage />
            </RequirePermission>
          }
        />
        <Route
          path="products"
          element={
            <RequirePermission perm={['products:read', 'products:manage', 'catalog:read', 'catalog:manage']}>
              <ProductsPage />
            </RequirePermission>
          }
        />
        <Route
          path="accessories"
          element={
            <RequirePermission perm={['accessories:read', 'accessories:manage', 'products:read', 'products:manage']}>
              <AccessoriesPage />
            </RequirePermission>
          }
        />
        <Route
          path="subscriptions"
          element={
            <RequirePermission
              perm={['subscriptions:read', 'subscriptions:manage', 'products:read', 'products:manage']}
            >
              <SubscriptionsPage />
            </RequirePermission>
          }
        />
        <Route
          path="blogs"
          element={
            <RequirePermission perm={['blogs:read', 'blogs:manage', 'products:read', 'products:manage']}>
              <BlogsPage />
            </RequirePermission>
          }
        />
        <Route
          path="events"
          element={
            <RequirePermission perm={['events:read', 'events:manage', 'products:read', 'products:manage']}>
              <EventsPage />
            </RequirePermission>
          }
        />
        <Route
          path="contact"
          element={
            <RequirePermission perm={['contact:read', 'contact:manage', 'products:read', 'products:manage']}>
              <ContactPage />
            </RequirePermission>
          }
        />
        <Route
          path="contact-forms"
          element={
            <RequirePermission perm={['contact:read', 'contact:manage', 'products:read', 'products:manage']}>
              <ContactFormsPage />
            </RequirePermission>
          }
        />
        <Route
          path="newsletter"
          element={
            <RequirePermission perm={['contact:read', 'contact:manage', 'products:read', 'products:manage']}>
              <NewsletterPage />
            </RequirePermission>
          }
        />
        <Route
          path="legal/:slug"
          element={
            <RequirePermission perm={['legal:read', 'legal:manage', 'products:read', 'products:manage']}>
              <LegalPage />
            </RequirePermission>
          }
        />
        <Route
          path="admin"
          element={
            <RequirePermission
              perm={['users:read', 'users:manage', 'roles:read', 'roles:manage', 'integrations:manage']}
            >
              <AdminPage />
            </RequirePermission>
          }
        />
      </Route>
    </Routes>
  );
}
