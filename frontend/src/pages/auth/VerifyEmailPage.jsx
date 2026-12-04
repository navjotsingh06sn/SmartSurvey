import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api, { API_ENDPOINTS } from '../../services/api';

export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [otp, setOtp] = useState(searchParams.get('otp') || '');
  const deliveryFailed = searchParams.get('delivery') === 'failed';
  const [status, setStatus] = useState(deliveryFailed ? 'error' : 'idle');
  const [message, setMessage] = useState(deliveryFailed
    ? 'Your account was created, but the verification email could not be delivered. You can safely retry by requesting a new code below.'
    : '');
  const [devCode, setDevCode] = useState('');

  const verify = async (e) => {
    e?.preventDefault();
    setStatus('verifying');
    setMessage('');
    try {
      const { data } = await api.post(API_ENDPOINTS.auth.verifyEmail, { email, otp });
      setStatus('success');
      setMessage(data.message);
    } catch (err) {
      setStatus('error');
      setMessage(err.response?.data?.detail || 'Verification failed or the code expired.');
    }
  };

  const resend = async () => {
    setMessage('');
    try {
      const { data } = await api.post(API_ENDPOINTS.auth.resendVerification, { email });
      setMessage(data.message);
      setStatus('resent');
      const developmentOtp = import.meta.env.DEV ? (data.dev_otp || data.dev_token) : '';
      if (developmentOtp) {
        setOtp(developmentOtp);
        setDevCode(developmentOtp);
      }
    } catch (err) {
      setStatus('error');
      setMessage(err.response?.data?.detail || 'Could not resend the verification code.');
    }
  };

  useEffect(() => {
    if (searchParams.get('email') && searchParams.get('otp')) verify();
  }, []);

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-header">
          <div className="brand-mark">S</div>
          <h1 className="auth-title">Verify your email</h1>
          <p className="auth-subtitle">Enter the 6-digit code sent to your email address. It expires in 10 minutes.</p>
        </div>

        {message && <div className={`alert ${status === 'success' ? 'alert-success' : status === 'error' ? 'alert-error' : 'alert-info'}`}>{message}</div>}
        {import.meta.env.DEV && devCode && <div className="alert alert-info">Development verification code: <strong>{devCode}</strong></div>}

        {status !== 'success' && (
          <form onSubmit={verify}>
            <div className="form-group">
              <label className="form-label" htmlFor="email">Email Address</label>
              <input id="email" type="email" className="form-control" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="otp">6-digit verification code</label>
              <input id="otp" className="form-control" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} required />
            </div>
            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={status === 'verifying' || otp.length !== 6}>
              {status === 'verifying' ? 'Verifying...' : 'Verify Email'}
            </button>
            <button type="button" className="btn btn-secondary" style={{ width: '100%', marginTop: 10 }} onClick={resend} disabled={!email || status === 'verifying' || status === 'sending'}>
              Resend code
            </button>
          </form>
        )}

        <p style={{ marginTop: 20, marginBottom: 0, textAlign: 'center', fontSize: 14 }}>
          <Link to="/login">Back to Sign In</Link>
        </p>
      </div>
    </div>
  );
}
