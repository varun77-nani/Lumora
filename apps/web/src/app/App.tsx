import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import { Provider } from "react-redux";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { store } from "./store";
import { useAppDispatch } from "./hooks";
import { loadSession } from "../features/auth/authSlice";
import { useAppSelector } from "./hooks";
import { connectSocket, disconnectSocket } from "../lib/socket";
import { getAccessToken } from "../lib/api";
import { RoleGuard } from "../routes/RoleGuard";
import { RoleLayout } from "../layouts/RoleLayout";
import { ThemeProvider } from "../components/ThemeToggle";
import { HomePage } from "../pages/HomePage";
import { CookieBanner } from "../components/CookieConsent";
import { CookiePreferencesPage, PolicyPage } from "../pages/PolicyPages";
import { LoginPage } from "../pages/LoginPage";
import { ForgotPasswordPage, ResetPasswordPage } from "../pages/PasswordRecoveryPages";
import { SecurityPage } from "../pages/SecurityPage";
import { DocumentsPage } from "../pages/DocumentsPage";
import {
  StudentApplicationsPage,
  StudentDashboard,
  StudentInternshipsPage,
  StudentProfilePage,
} from "../pages/StudentPages";
import {
  CompanyApplicationsPage,
  CompanyAllocationsPage,
  CompanyDashboard,
  CompanyInternshipsPage,
  CompanyProfilePage,
} from "../pages/CompanyPages";
import { AdminDashboard, MentorDashboard } from "../pages/OtherRolePages";
import { CertificateVerificationPage, StudentCertificatesPage } from "../features/certificates/CertificatePages";
import { ChatPage, NotificationsPage } from "../pages/EngagementPages";
import {
  AnalyticsPage,
  MentorEvaluationsPage,
  MentorSubmissionsPage,
  MentorTasksPage,
  StudentAttendancePage,
  StudentEvaluationsPage,
  StudentTasksPage,
} from "../pages/OperationsPages";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
});

function SessionBootstrap() {
  const dispatch = useAppDispatch();
  useEffect(() => { void dispatch(loadSession()); }, [dispatch]);
  return null;
}

function SocketBootstrap() {
  const user = useAppSelector((state) => state.auth.user);
  useEffect(() => {
    const token = getAccessToken();
    if (user && token) connectSocket(user.role, token);
    else disconnectSocket();
    return () => disconnectSocket();
  }, [user]);
  return null;
}

function AppRoutes() {
  return (
    <BrowserRouter>
      <SessionBootstrap />
      <SocketBootstrap />
      <CookieBanner />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage key="login" />} />
        <Route path="/signup" element={<LoginPage key="signup" signup />} />
        <Route path="/terms" element={<PolicyPage kind="terms" />} />
        <Route path="/privacy" element={<PolicyPage kind="privacy" />} />
        <Route path="/cookies" element={<PolicyPage kind="cookies" />} />
        <Route path="/cookie-preferences" element={<CookiePreferencesPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/register" element={<Navigate to="/login" replace />} />
        <Route path="/verify/:hash" element={<CertificateVerificationPage />} />

        <Route element={<RoleGuard role="student" />}>
          <Route element={<RoleLayout />}>
            <Route path="/student" element={<StudentDashboard />} />
            <Route path="/student/security" element={<SecurityPage />} />
            <Route path="/student/files" element={<DocumentsPage />} />
            <Route path="/student/internships" element={<StudentInternshipsPage />} />
            <Route path="/student/applications" element={<StudentApplicationsPage />} />
            <Route path="/student/profile" element={<StudentProfilePage />} />
            <Route path="/student/tasks" element={<StudentTasksPage />} />
            <Route path="/student/attendance" element={<StudentAttendancePage />} />
            <Route path="/student/evaluations" element={<StudentEvaluationsPage />} />
            <Route path="/student/certificates" element={<StudentCertificatesPage />} />
            <Route path="/student/analytics" element={<AnalyticsPage />} />
            <Route path="/student/chat" element={<ChatPage />} />
            <Route path="/student/notifications" element={<NotificationsPage />} />
          </Route>
        </Route>

        <Route element={<RoleGuard role="company" />}>
          <Route element={<RoleLayout />}>
            <Route path="/company" element={<CompanyDashboard />} />
            <Route path="/company/security" element={<SecurityPage />} />
            <Route path="/company/files" element={<DocumentsPage />} />
            <Route path="/company/internships" element={<CompanyInternshipsPage />} />
            <Route path="/company/applications" element={<CompanyApplicationsPage />} />
            <Route path="/company/allocations" element={<CompanyAllocationsPage />} />
            <Route path="/company/profile" element={<CompanyProfilePage />} />
            <Route path="/company/analytics" element={<AnalyticsPage />} />
            <Route path="/company/chat" element={<ChatPage />} />
            <Route path="/company/notifications" element={<NotificationsPage />} />
          </Route>
        </Route>

        <Route element={<RoleGuard role="mentor" />}>
          <Route element={<RoleLayout />}>
            <Route path="/mentor" element={<MentorDashboard />} />
            <Route path="/mentor/security" element={<SecurityPage />} />
            <Route path="/mentor/files" element={<DocumentsPage />} />
            <Route path="/mentor/tasks" element={<MentorTasksPage />} />
            <Route path="/mentor/evaluations" element={<MentorEvaluationsPage />} />
            <Route path="/mentor/submissions" element={<MentorSubmissionsPage />} />
            <Route path="/mentor/attendance" element={<StudentAttendancePage />} />
            <Route path="/mentor/chat" element={<ChatPage />} />
            <Route path="/mentor/notifications" element={<NotificationsPage />} />
          </Route>
        </Route>

        <Route element={<RoleGuard role="admin" />}>
          <Route element={<RoleLayout />}>
            <Route path="/admin" element={<AdminDashboard />} />
            <Route path="/admin/security" element={<SecurityPage />} />
            <Route path="/admin/files" element={<DocumentsPage />} />
            <Route path="/admin/analytics" element={<AnalyticsPage />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export function App() {
  return (
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider><AppRoutes /></ThemeProvider>
      </QueryClientProvider>
    </Provider>
  );
}
