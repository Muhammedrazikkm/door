import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAuthStore } from "@/stores/authStore";
import { ErrorBoundary } from "@/components/common/ErrorBoundary";
import { OfflineBanner, ToastViewport } from "@/components/common/CommonControls";
import { PwaUpdater } from "@/components/common/PwaUpdater";
import { AdminRoute, ProtectedRoute } from "@/components/auth/RouteGuards";
import { AdminLayout, DashboardLayout } from "@/components/layout/AppLayouts";
import { PublicLayout } from "@/components/layout/PublicLayout";

// Eager public landing & visitor entry for fast initial load
import { HomePage } from "@/pages/public/HomePage";
import { VisitorPortalPage } from "@/pages/visitor/VisitorPortalPage";

// Lazy-loaded routes for small initial bundle size
const FeaturesPage = lazy(() => import("@/pages/public/MarketingPages").then((m) => ({ default: m.FeaturesPage })));
const HowItWorksPage = lazy(() => import("@/pages/public/MarketingPages").then((m) => ({ default: m.HowItWorksPage })));
const UseCasesPage = lazy(() => import("@/pages/public/MarketingPages").then((m) => ({ default: m.UseCasesPage })));
const SecurityPage = lazy(() => import("@/pages/public/MarketingPages").then((m) => ({ default: m.SecurityPage })));
const FaqPage = lazy(() => import("@/pages/public/MarketingPages").then((m) => ({ default: m.FaqPage })));
const AboutPage = lazy(() => import("@/pages/public/MarketingPages").then((m) => ({ default: m.AboutPage })));
const ContactPage = lazy(() => import("@/pages/public/MarketingPages").then((m) => ({ default: m.ContactPage })));

const PrivacyPolicyPage = lazy(() => import("@/pages/public/LegalPages").then((m) => ({ default: m.PrivacyPolicyPage })));
const TermsPage = lazy(() => import("@/pages/public/LegalPages").then((m) => ({ default: m.TermsPage })));
const AcceptableUsePage = lazy(() => import("@/pages/public/LegalPages").then((m) => ({ default: m.AcceptableUsePage })));
const CookiePolicyPage = lazy(() => import("@/pages/public/LegalPages").then((m) => ({ default: m.CookiePolicyPage })));
const AccessibilityPage = lazy(() => import("@/pages/public/LegalPages").then((m) => ({ default: m.AccessibilityPage })));

const HelpCentrePage = lazy(() => import("@/pages/public/SupportAndErrorPages").then((m) => ({ default: m.HelpCentrePage })));
const NotFoundPage = lazy(() => import("@/pages/public/SupportAndErrorPages").then((m) => ({ default: m.NotFoundPage })));
const OfflinePage = lazy(() => import("@/pages/public/SupportAndErrorPages").then((m) => ({ default: m.OfflinePage })));

const LoginPage = lazy(() => import("@/pages/auth/AuthPages").then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import("@/pages/auth/AuthPages").then((m) => ({ default: m.RegisterPage })));
const ForgotPasswordPage = lazy(() => import("@/pages/auth/AuthPages").then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => import("@/pages/auth/AuthPages").then((m) => ({ default: m.ResetPasswordPage })));
const VerifyEmailPage = lazy(() => import("@/pages/auth/AuthPages").then((m) => ({ default: m.VerifyEmailPage })));
const AcceptInvitePage = lazy(() => import("@/pages/auth/AcceptInvitePage").then((m) => ({ default: m.AcceptInvitePage })));

const VisitorSessionPage = lazy(() => import("@/pages/visitor/VisitorSessionPage").then((m) => ({ default: m.VisitorSessionPage })));

const DashboardOverviewPage = lazy(() => import("@/pages/dashboard/DashboardOverviewPage").then((m) => ({ default: m.DashboardOverviewPage })));
const PropertiesListPage = lazy(() => import("@/pages/dashboard/PropertiesPages").then((m) => ({ default: m.PropertiesListPage })));
const PropertyFormPage = lazy(() => import("@/pages/dashboard/PropertiesPages").then((m) => ({ default: m.PropertyFormPage })));
const PropertyDetailPage = lazy(() => import("@/pages/dashboard/PropertiesPages").then((m) => ({ default: m.PropertyDetailPage })));
const QrCodesListPage = lazy(() => import("@/pages/dashboard/QrPages").then((m) => ({ default: m.QrCodesListPage })));
const QrDetailPage = lazy(() => import("@/pages/dashboard/QrPages").then((m) => ({ default: m.QrDetailPage })));
const PosterDesignerPage = lazy(() => import("@/pages/dashboard/PosterDesignerPage").then((m) => ({ default: m.PosterDesignerPage })));
const MembersPage = lazy(() => import("@/pages/dashboard/MembersPages").then((m) => ({ default: m.MembersPage })));
const VisitorHistoryPage = lazy(() => import("@/pages/dashboard/VisitorsAndReportsPages").then((m) => ({ default: m.VisitorHistoryPage })));
const VisitorDetailPage = lazy(() => import("@/pages/dashboard/VisitorsAndReportsPages").then((m) => ({ default: m.VisitorDetailPage })));
const MessagesInboxPage = lazy(() => import("@/pages/dashboard/MessagesPages").then((m) => ({ default: m.MessagesInboxPage })));
const CallsPage = lazy(() => import("@/pages/dashboard/CallsPage").then((m) => ({ default: m.CallsPage })));
const DeliveriesPage = lazy(() => import("@/pages/dashboard/DeliveriesPage").then((m) => ({ default: m.DeliveriesPage })));
const NotificationsPage = lazy(() => import("@/pages/dashboard/SettingsAndAccountPages").then((m) => ({ default: m.NotificationsPage })));
const UsageLimitsPage = lazy(() => import("@/pages/dashboard/SettingsAndAccountPages").then((m) => ({ default: m.UsageLimitsPage })));
const PropertySettingsPage = lazy(() => import("@/pages/dashboard/SettingsAndAccountPages").then((m) => ({ default: m.PropertySettingsPage })));
const ProfilePage = lazy(() => import("@/pages/dashboard/SettingsAndAccountPages").then((m) => ({ default: m.ProfilePage })));
const SecurityPageDash = lazy(() => import("@/pages/dashboard/SettingsAndAccountPages").then((m) => ({ default: m.SecurityPage })));
const DevicesPushPage = lazy(() => import("@/pages/dashboard/SettingsAndAccountPages").then((m) => ({ default: m.DevicesPushPage })));

const AdminOverviewPage = lazy(() => import("@/pages/admin/AdminPages").then((m) => ({ default: m.AdminOverviewPage })));
const AdminUsersPage = lazy(() => import("@/pages/admin/AdminPages").then((m) => ({ default: m.AdminUsersPage })));
const AdminPropertiesPage = lazy(() => import("@/pages/admin/AdminPages").then((m) => ({ default: m.AdminPropertiesPage })));
const AdminQrCodesPage = lazy(() => import("@/pages/admin/AdminPages").then((m) => ({ default: m.AdminQrCodesPage })));
const AdminAbusePage = lazy(() => import("@/pages/admin/AdminPages").then((m) => ({ default: m.AdminAbusePage })));
const AdminSettingsAndStoragePage = lazy(() => import("@/pages/admin/AdminPages").then((m) => ({ default: m.AdminSettingsAndStoragePage })));
const AdminAnnouncementsPage = lazy(() => import("@/pages/admin/AdminPages").then((m) => ({ default: m.AdminAnnouncementsPage })));
const AdminAuditLogsPage = lazy(() => import("@/pages/admin/AdminPages").then((m) => ({ default: m.AdminAuditLogsPage })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function RouteFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
    </div>
  );
}

export function App() {
  const initialize = useAuthStore((s) => s.initialize);

  useEffect(() => {
    initialize();
  }, [initialize]);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <OfflineBanner />
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              {/* Public Marketing & Auth Routes */}
              <Route element={<PublicLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/features" element={<FeaturesPage />} />
                <Route path="/how-it-works" element={<HowItWorksPage />} />
                <Route path="/use-cases" element={<UseCasesPage />} />
                <Route path="/security" element={<SecurityPage />} />
                <Route path="/faq" element={<FaqPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/help" element={<HelpCentrePage />} />
                <Route path="/privacy" element={<PrivacyPolicyPage />} />
                <Route path="/terms" element={<TermsPage />} />
                <Route path="/acceptable-use" element={<AcceptableUsePage />} />
                <Route path="/cookies" element={<CookiePolicyPage />} />
                <Route path="/accessibility" element={<AccessibilityPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/verify-email" element={<VerifyEmailPage />} />
                <Route path="/invite/:token" element={<AcceptInvitePage />} />
                <Route path="/offline" element={<OfflinePage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>

              {/* Public Visitor QR Portal & Session */}
              <Route path="/visit/:publicQrId" element={<VisitorPortalPage />} />
              <Route path="/session/:sessionId" element={<VisitorSessionPage />} />

              {/* Protected Homeowner / Member Dashboard */}
              <Route element={<ProtectedRoute />}>
                <Route path="/dashboard" element={<DashboardLayout />}>
                  <Route index element={<DashboardOverviewPage />} />
                  <Route path="properties" element={<PropertiesListPage />} />
                  <Route path="properties/new" element={<PropertyFormPage mode="create" />} />
                  <Route path="properties/:propertyId" element={<PropertyDetailPage />} />
                  <Route path="properties/:propertyId/edit" element={<PropertyFormPage mode="edit" />} />
                  <Route path="qr" element={<QrCodesListPage />} />
                  <Route path="qr/:qrId" element={<QrDetailPage />} />
                  <Route path="qr/:qrId/poster" element={<PosterDesignerPage />} />
                  <Route path="members" element={<MembersPage />} />
                  <Route path="invitations" element={<MembersPage />} />
                  <Route path="visitors" element={<VisitorHistoryPage />} />
                  <Route path="visitors/:visitorId" element={<VisitorDetailPage />} />
                  <Route path="messages" element={<MessagesInboxPage />} />
                  <Route path="messages/:conversationId" element={<MessagesInboxPage />} />
                  <Route path="calls" element={<CallsPage />} />
                  <Route path="deliveries" element={<DeliveriesPage />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                  <Route path="reports" element={<VisitorHistoryPage />} />
                  <Route path="usage" element={<UsageLimitsPage />} />
                  <Route path="settings" element={<PropertySettingsPage />} />
                  <Route path="profile" element={<ProfilePage />} />
                  <Route path="security" element={<SecurityPageDash />} />
                  <Route path="devices" element={<DevicesPushPage />} />
                </Route>
              </Route>

              {/* Platform Administrator Routes */}
              <Route element={<AdminRoute />}>
                <Route path="/admin" element={<AdminLayout />}>
                  <Route index element={<AdminOverviewPage />} />
                  <Route path="users" element={<AdminUsersPage />} />
                  <Route path="properties" element={<AdminPropertiesPage />} />
                  <Route path="qr-codes" element={<AdminQrCodesPage />} />
                  <Route path="abuse" element={<AdminAbusePage />} />
                  <Route path="usage" element={<AdminSettingsAndStoragePage section="usage" />} />
                  <Route path="storage" element={<AdminSettingsAndStoragePage section="storage" />} />
                  <Route path="settings" element={<AdminSettingsAndStoragePage section="settings" />} />
                  <Route path="announcements" element={<AdminAnnouncementsPage />} />
                  <Route path="audit-logs" element={<AdminAuditLogsPage />} />
                  <Route path="system-health" element={<AdminSettingsAndStoragePage section="health" />} />
                </Route>
              </Route>
            </Routes>
          </Suspense>
          <PwaUpdater />
          <ToastViewport />
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
