import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthCharacterShell from '../../components/auth/AuthCharacterShell';
import PasswordInput from '../../components/PasswordInput';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguageSound } from '../../contexts/LanguageSoundContext';

export default function LoginPage() {
  const { login } = useAuth();
  const { t } = useLanguageSound();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [hint, setHint] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
      const returnTo = location.state?.from;
      const isAuthPage = typeof returnTo === 'string' &&
        /^\/(login|register|verify-email|forgot-password|reset-password)(\/|\?|#|$)/.test(returnTo);
      const safeReturnTo =
        typeof returnTo === 'string' && returnTo.startsWith('/') && !returnTo.startsWith('//') && !isAuthPage
          ? returnTo
          : '/dashboard';
      navigate(safeReturnTo, { replace: true });
    } catch (err) {
      setError(err.response?.data?.detail || 'Sign in failed. Please check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCharacterShell pose="wave" greeting={t.loginGreeting} hint={hint}>
      <div className="auth-card">
        <div className="auth-header">
          <div className="brand-mark">S</div>
          <h1 className="auth-title">Sign in to SmartSurvey</h1>
          <p className="auth-subtitle">Access your field survey workspace</p>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="email">Email Address</label>
            <input
              id="email"
              type="email"
              className="form-control"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onFocus={() => setHint(t.hoverEmail)}
              onBlur={() => setHint('')}
              required
              autoComplete="email"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="password">Password</label>
            <PasswordInput
              id="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onFocus={() => setHint(t.hoverPassword)}
              onBlur={() => setHint('')}
              required
              autoComplete="current-password"
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 16 }}>
            <Link to="/forgot-password" style={{ fontSize: 13 }}>
              Forgot password?
            </Link>
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p style={{ marginTop: 20, marginBottom: 0, textAlign: 'center', fontSize: 14, color: 'var(--text-secondary)' }}>
          Don&apos;t have an account? <Link to="/register">Get Started</Link>
        </p>
      </div>
    </AuthCharacterShell>
  );
}
