import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import { AuthProvider } from './contexts/AuthContext';
import { LanguageSoundProvider } from './contexts/LanguageSoundContext';
import { ThemeProvider } from './contexts/ThemeContext';
import AppLayout from './layouts/AppLayout';
import AnalyticsPage from './pages/analytics/AnalyticsPage';
import AssignmentsPage from './pages/assignments/AssignmentsPage';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import ResetPasswordPage from './pages/auth/ResetPasswordPage';
import VerifyEmailPage from './pages/auth/VerifyEmailPage';
import DashboardPage from './pages/dashboard/DashboardPage';
import FieldWorkspacePage from './pages/field/FieldWorkspacePage';
import HomePage from './pages/home/HomePage';
import NotificationsPage from './pages/notifications/NotificationsPage';
import ProfilePage from './pages/profile/ProfilePage';
import PublicSurveyPage from './pages/public/PublicSurveyPage';
import SurveyBuilderPage from './pages/surveys/SurveyBuilderPage';
import SurveysPage from './pages/surveys/SurveysPage';
import TeamsPage from './pages/teams/TeamsPage';
import LiveMapPage from './pages/tracking/LiveMapPage';
import UsersManagementPage from './pages/users/UsersManagementPage';
import ResponsesPage from './pages/responses/ResponsesPage';
import ResponseWorkbookPage from './pages/responses/ResponseWorkbookPage';

export default function App() {
  return (
    <ThemeProvider>
      <LanguageSoundProvider>
        <AuthProvider>
          <BrowserRouter>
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
          </BrowserRouter>
        </AuthProvider>
      </LanguageSoundProvider>
    </ThemeProvider>
  );
}
