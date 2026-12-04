import { useState } from 'react';
import { Link } from 'react-router-dom';
import api, { API_ENDPOINTS } from '../../services/api';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [devToken, setDevToken] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setDevToken('');
    setSubmitting(true);
    try {
      const { data } = await api.post(API_ENDPOINTS.auth.forgotPassword, { email });
      setMessage(data.message);
      if (import.meta.env.DEV && data.dev_token) setDevToken(data.dev_token);
    } catch (err) {
      setError(err.response?.data?.detail || 'Request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-header">
          <div className="brand-mark">S</div>
          <h1 className="auth-title">Reset your password</h1>
          <p className="auth-subtitle">Enter your email to receive a password reset link</p>
        </div>

        {error && <div className="alert alert-error">{error}</div>}
        {message && (
          <div className="alert alert-success">
            <div>{message}</div>
            {import.meta.env.DEV && devToken && (
              <div style={{ marginTop: 8, fontSize: 13 }}>
                Dev mode:{' '}
                <Link to={`/reset-password?token=${encodeURIComponent(devToken)}`}>
                  Click here to reset password
                </Link>
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="email">Email Address</label>
            <input
              id="email"
              type="email"
              className="form-control"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>
            {submitting ? 'Sending...' : 'Send Reset Link'}
          </button>
        </form>

        <p style={{ marginTop: 20, marginBottom: 0, textAlign: 'center', fontSize: 14 }}>
          <Link to="/login">Back to Sign In</Link>
        </p>
      </div>
    </div>
  );
}
