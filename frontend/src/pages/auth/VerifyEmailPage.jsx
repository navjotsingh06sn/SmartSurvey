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
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = window.setTimeout(() => {
      setResendCooldown((remaining) => Math.max(0, remaining - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  const errorMessage = (err, fallback) => {
    if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
      return '';
    }
    return err.response?.data?.detail || fallback;
  };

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
      setMessage(errorMessage(err, '') || (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT'
        ? 'Verification is taking too long to confirm. The server may have processed it; try signing in, or retry verification if you are still asked.'
        : 'Verification failed. Check the newest code in your email and retry.'));
    }
  };

  const resend = async () => {
    if (!email || resendCooldown > 0 || status === 'sending') return;
    setStatus('sending');
    setMessage('');
    try {
      const { data } = await api.post(API_ENDPOINTS.auth.resendVerification, { email });
      setOtp('');
      setMessage(`${data.message} Enter the newest code; any earlier code is no longer valid.`);
      setResendCooldown(60);
      setStatus('resent');
    } catch (err) {
      setStatus('error');
      const retryAfterHeader = Number(err.response?.headers?.['retry-after']);
      const retryAfterFromDetail = Number(err.response?.data?.detail?.match(/wait\s+(\d+)\s+seconds/i)?.[1]);
      const retryAfter = retryAfterHeader || retryAfterFromDetail;
      if (Number.isFinite(retryAfter) && retryAfter > 0) setResendCooldown(retryAfter);
      setMessage(errorMessage(err, '') || (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT'
        ? 'The resend request timed out, so delivery is unconfirmed. Wait one minute, check your inbox and spam folder, then request a new code if needed.'
        : 'Could not resend the verification code. Check your connection and retry.'));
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

        {message && <div className={`alert ${status === 'success' || status === 'resent' ? 'alert-success' : status === 'error' ? 'alert-error' : 'alert-info'}`}>{message}</div>}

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
            <button type="button" className="btn btn-secondary" style={{ width: '100%', marginTop: 10 }} onClick={resend} disabled={!email || status === 'verifying' || status === 'sending' || resendCooldown > 0}>
              {status === 'sending'
                ? 'Sending code...'
                : resendCooldown > 0
                  ? `Resend code in ${Math.floor(resendCooldown / 60)}:${String(resendCooldown % 60).padStart(2, '0')}`
                  : 'Resend code'}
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
