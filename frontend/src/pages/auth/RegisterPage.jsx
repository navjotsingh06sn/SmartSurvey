import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthCharacterShell from '../../components/auth/AuthCharacterShell';
import PasswordInput from '../../components/PasswordInput';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguageSound } from '../../contexts/LanguageSoundContext';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const { t } = useLanguageSound();
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    password: '',
    role: 'surveyor',
    phone: '',
    organization: '',
  });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [devToken, setDevToken] = useState('');
  const [emailSent, setEmailSent] = useState(true);
  const [hint, setHint] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setDevToken('');
    setSubmitting(true);
    try {
      const res = await register(form);
      setSuccess(res.message);
      setEmailSent(res.verification_email_sent !== false);
      const developmentOtp = import.meta.env.DEV
        ? (res.verification_otp_dev || res.verification_token_dev)
        : '';
      if (developmentOtp) setDevToken(developmentOtp);
    } catch (err) {
      if ([502, 503].includes(err.response?.status)) {
        navigate(`/verify-email?email=${encodeURIComponent(form.email)}&delivery=failed`);
        return;
      }
      setError(err.response?.data?.detail || 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthCharacterShell pose="gesture" greeting={t.registerGreeting} hint={hint}>
      <div className="auth-card" style={{ maxWidth: 480 }}>
        <div className="auth-header">
          <div className="brand-mark">S</div>
          <h1 className="auth-title">Create your account</h1>
          <p className="auth-subtitle">Create a Surveyor or Collaborator account</p>
        </div>

        {error && <div className="alert alert-error">{error}</div>}
        {success && (
          <div className={`alert ${devToken ? 'alert-info' : emailSent ? 'alert-success' : 'alert-error'}`}>
            <div>{success}</div>
            {import.meta.env.DEV && devToken && (
              <div style={{ marginTop: 8, fontSize: 13 }}>
                Development verification code: <strong>{devToken}</strong>
              </div>
            )}
            <div style={{ marginTop: 8, fontSize: 13 }}>
              <Link to={`/verify-email?email=${encodeURIComponent(form.email)}`}>
                Enter your verification code
              </Link>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="full_name">Full Name</label>
            <input
              id="full_name"
              name="full_name"
              className="form-control"
              value={form.full_name}
              onChange={handleChange}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="email">Email Address</label>
            <input
              id="email"
              name="email"
              type="email"
              className="form-control"
              value={form.email}
              onChange={handleChange}
              onFocus={() => setHint(t.hoverEmail)}
              onBlur={() => setHint('')}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="password">Password (min 8 chars)</label>
            <PasswordInput
              id="password"
              name="password"
              value={form.password}
              onChange={handleChange}
              onFocus={() => setHint(t.hoverPassword)}
              onBlur={() => setHint('')}
              minLength={8}
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="role">Role</label>
            <select
              id="role"
              name="role"
              className="form-control"
              value={form.role}
              onChange={handleChange}
              onFocus={() => setHint(t.hoverRole)}
              onBlur={() => setHint('')}
            >
              <option value="surveyor">Surveyor</option>
              <option value="collaborator">Collaborator</option>
            </select>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="organization">Organization (optional)</label>
            <input
              id="organization"
              name="organization"
              className="form-control"
              value={form.organization}
              onChange={handleChange}
            />
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>
            {submitting ? 'Creating account...' : 'Create Account'}
          </button>
        </form>

        <p style={{ marginTop: 20, marginBottom: 0, textAlign: 'center', fontSize: 14, color: 'var(--text-secondary)' }}>
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </div>
    </AuthCharacterShell>
  );
}
