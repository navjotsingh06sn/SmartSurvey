import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import { AuthProvider } from './contexts/AuthContext';
import { LanguageSoundProvider } from './contexts/LanguageSoundContext';
import { ThemeProvider } from './contexts/ThemeContext';
import AppLayout from './layouts/AppLayout';

const AnalyticsPage = lazy(() => import('./pages/analytics/AnalyticsPage'));
const AssignmentsPage = lazy(() => import('./pages/assignments/AssignmentsPage'));
const ForgotPasswordPage = lazy(() => import('./pages/auth/ForgotPasswordPage'));
const LoginPage = lazy(() => import('./pages/auth/LoginPage'));
const RegisterPage = lazy(() => import('./pages/auth/RegisterPage'));
const ResetPasswordPage = lazy(() => import('./pages/auth/ResetPasswordPage'));
const VerifyEmailPage = lazy(() => import('./pages/auth/VerifyEmailPage'));
const DashboardPage = lazy(() => import('./pages/dashboard/DashboardPage'));
const FieldWorkspacePage = lazy(() => import('./pages/field/FieldWorkspacePage'));
const HomePage = lazy(() => import('./pages/home/HomePage'));
const NotificationsPage = lazy(() => import('./pages/notifications/NotificationsPage'));
const ProfilePage = lazy(() => import('./pages/profile/ProfilePage'));
const PublicSurveyPage = lazy(() => import('./pages/public/PublicSurveyPage'));
const SurveyBuilderPage = lazy(() => import('./pages/surveys/SurveyBuilderPage'));
const SurveysPage = lazy(() => import('./pages/surveys/SurveysPage'));
const TeamsPage = lazy(() => import('./pages/teams/TeamsPage'));
const LiveMapPage = lazy(() => import('./pages/tracking/LiveMapPage'));
const UsersManagementPage = lazy(() => import('./pages/users/UsersManagementPage'));
const ResponsesPage = lazy(() => import('./pages/responses/ResponsesPage'));
const ResponseWorkbookPage = lazy(() => import('./pages/responses/ResponseWorkbookPage'));

export default function App() {
  return (
    <ThemeProvider>
      <LanguageSoundProvider>
        <AuthProvider>
          <BrowserRouter>
            <Suspense fallback={<main className="page-container" aria-live="polite"><div className="card">Loading page...</div></main>}>
              <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/verify-email" element={<VerifyEmailPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/s/:slug" element={<PublicSurveyPage />} />

              <Route
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route path="dashboard" element={<DashboardPage />} />
                <Route path="surveys" element={<SurveysPage />} />
                <Route path="responses" element={<ProtectedRoute allowedRoles={['admin']}><ResponsesPage /></ProtectedRoute>} />
                <Route path="responses/workbook" element={<ProtectedRoute allowedRoles={['admin']}><ResponseWorkbookPage /></ProtectedRoute>} />
                <Route
                  path="surveys/:surveyId/builder"
                  element={
                    <ProtectedRoute allowedRoles={['admin']}>
                      <SurveyBuilderPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="assignments"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'surveyor']}>
                      <AssignmentsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="field"
                  element={
                    <ProtectedRoute allowedRoles={['surveyor']}>
                      <FieldWorkspacePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="live-map"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'collaborator']}>
                      <LiveMapPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="analytics"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'collaborator']}>
                      <AnalyticsPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="teams" element={<TeamsPage />} />
                <Route path="notifications" element={<NotificationsPage />} />
                <Route path="profile" element={<ProfilePage />} />
                <Route
                  path="users"
                  element={
                    <ProtectedRoute allowedRoles={['admin']}>
                      <UsersManagementPage />
                    </ProtectedRoute>
                  }
                />
              </Route>

              <Route
                path="*"
                element={
                  <main className="auth-page">
                    <section className="auth-card">
                      <h1 className="auth-title">Page not found</h1>
                      <p className="auth-subtitle">This URL does not match a page in SmartSurvey.</p>
                      <Link className="btn btn-primary" to="/">Go to Home</Link>
                    </section>
                  </main>
                }
              />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>
      </LanguageSoundProvider>
    </ThemeProvider>
  );
}
