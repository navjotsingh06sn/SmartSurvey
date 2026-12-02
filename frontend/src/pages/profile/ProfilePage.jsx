import { useState } from 'react';
import { ShieldCheck, UserRound } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import api, { API_ENDPOINTS } from '../../services/api';
import PasswordInput from '../../components/PasswordInput';

const SETTINGS_TABS = [
  { id: 'profile', label: 'Profile', icon: UserRound },
  { id: 'security', label: 'Security', icon: ShieldCheck },
];

export default function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const [activeTab, setActiveTab] = useState('profile');
  const [form, setForm] = useState({
    full_name: user?.profile?.full_name || '',
    phone: user?.profile?.phone || '',
    organization: user?.profile?.organization || '',
    job_title: user?.profile?.job_title || '',
    bio: user?.profile?.bio || '',
  });
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [passwords, setPasswords] = useState({ current_password: '', new_password: '' });
  const [pwMsg, setPwMsg] = useState('');
  const [pwErr, setPwErr] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  const displayName = user?.profile?.full_name || user?.email || 'User';
  const initials = displayName
    .split(/[\s@]+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileMsg('');
    setProfileErr('');
    setSavingProfile(true);
    try {
      await api.patch(API_ENDPOINTS.currentUser, form);
      await refreshUser();
      setProfileMsg('Your profile has been updated.');
    } catch (err) {
      setProfileErr(err.response?.data?.detail || 'Could not save your profile. Please try again.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwMsg('');
    setPwErr('');
    setSavingPw(true);
    try {
      const { data } = await api.post(API_ENDPOINTS.changePassword, passwords);
      setPwMsg(data.message);
      setPasswords({ current_password: '', new_password: '' });
    } catch (err) {
      setPwErr(err.response?.data?.detail || 'Could not update your password. Please try again.');
    } finally {
      setSavingPw(false);
    }
  };

  return (
    <div className="settings-page">
      <div className="page-header settings-page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-subtitle">Manage your profile and account security.</p>
        </div>
      </div>

      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Account settings">
          <div className="settings-nav-heading">Your account</div>
          {SETTINGS_TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={`settings-nav-item ${activeTab === id ? 'active' : ''}`}
              onClick={() => setActiveTab(id)}
              aria-current={activeTab === id ? 'page' : undefined}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <section className="card settings-content" aria-labelledby="settings-section-title">
          {activeTab === 'profile' ? (
            <>
              <div className="settings-section-heading">
                <div>
                  <h2 id="settings-section-title">Profile</h2>
                  <p>Your name and contact information used across SmartSurvey.</p>
                </div>
              </div>

              <div className="settings-account-strip">
                <div className="settings-avatar" aria-hidden="true">{initials}</div>
                <div className="settings-account-copy">
                  <strong>{displayName}</strong>
                  <span>{user?.email}</span>
                </div>
                <span className="badge badge-info settings-role-badge">{user?.role}</span>
              </div>

              {profileMsg && <div className="alert alert-success" role="status">{profileMsg}</div>}
              {profileErr && <div className="alert alert-error" role="alert">{profileErr}</div>}

              <form onSubmit={handleSaveProfile}>
                <div className="settings-form-grid">
                  <div className="form-group settings-field-wide">
                    <label className="form-label" htmlFor="settings-email">Email address</label>
                    <input id="settings-email" className="form-control" value={user?.email || ''} disabled />
                    <span className="settings-field-hint">Your sign-in email can’t be changed here.</span>
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="full_name">Full name</label>
                    <input
                      id="full_name"
                      className="form-control"
                      value={form.full_name}
                      onChange={(e) => setForm((previous) => ({ ...previous, full_name: e.target.value }))}
                      autoComplete="name"
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="phone">Phone</label>
                    <input
                      id="phone"
                      className="form-control"
                      value={form.phone}
                      onChange={(e) => setForm((previous) => ({ ...previous, phone: e.target.value }))}
                      autoComplete="tel"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="organization">Organization</label>
                    <input
                      id="organization"
                      className="form-control"
                      value={form.organization}
                      onChange={(e) => setForm((previous) => ({ ...previous, organization: e.target.value }))}
                      autoComplete="organization"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="job_title">Job title</label>
                    <input
                      id="job_title"
                      className="form-control"
                      value={form.job_title}
                      onChange={(e) => setForm((previous) => ({ ...previous, job_title: e.target.value }))}
                    />
                  </div>
                  <div className="form-group settings-field-wide">
                    <label className="form-label" htmlFor="bio">About you</label>
                    <textarea
                      id="bio"
                      className="form-control"
                      rows={4}
                      value={form.bio}
                      onChange={(e) => setForm((previous) => ({ ...previous, bio: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="settings-form-actions">
                  <button type="submit" className="btn btn-primary" disabled={savingProfile}>
                    {savingProfile ? 'Saving…' : 'Save changes'}
                  </button>
                </div>
              </form>
            </>
          ) : (
            <>
              <div className="settings-section-heading">
                <div>
                  <h2 id="settings-section-title">Security</h2>
                  <p>Update your password to help keep your account secure.</p>
                </div>
                <div className="settings-section-icon"><ShieldCheck size={20} /></div>
              </div>

              {pwMsg && <div className="alert alert-success" role="status">{pwMsg}</div>}
              {pwErr && <div className="alert alert-error" role="alert">{pwErr}</div>}

              <form onSubmit={handleChangePassword} className="settings-security-form">
                <div className="form-group">
                  <label className="form-label" htmlFor="current_password">Current password</label>
                  <PasswordInput
                    id="current_password"
                    autoComplete="current-password"
                    value={passwords.current_password}
                    onChange={(e) => setPasswords((previous) => ({ ...previous, current_password: e.target.value }))}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="new_password">New password</label>
                  <PasswordInput
                    id="new_password"
                    autoComplete="new-password"
                    value={passwords.new_password}
                    onChange={(e) => setPasswords((previous) => ({ ...previous, new_password: e.target.value }))}
                    minLength={8}
                    required
                  />
                  <span className="settings-field-hint">Use at least 8 characters.</span>
                </div>
                <div className="settings-form-actions">
                  <button type="submit" className="btn btn-primary" disabled={savingPw}>
                    {savingPw ? 'Updating…' : 'Update password'}
                  </button>
                </div>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
