import { useCallback, useEffect, useState } from 'react';
import { Trash2, UserCheck } from 'lucide-react';
import ConfirmDialog from '../../components/ConfirmDialog';
import api from '../../services/api';

export default function UsersManagementPage() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterApproval, setFilterApproval] = useState('all');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [confirmToggle, setConfirmToggle] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {};
      if (filterApproval === 'pending') params.is_approved = false;
      if (filterApproval === 'approved') params.is_approved = true;
      const { data } = await api.get('/users', { params });
      setUsers(data);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, [filterApproval]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleApprove = async (userId) => {
    setError('');
    setSuccess('');
    try {
      await api.post(`/users/${userId}/approve`);
      setSuccess('User account approved.');
      await loadUsers();
    } catch (err) {
      setError(err.response?.data?.detail || 'Approval failed.');
    }
  };

  const handleToggleActive = async () => {
    if (!confirmToggle) return;
    try {
      await api.patch(`/users/${confirmToggle.id}`, { is_active: !confirmToggle.is_active });
      setConfirmToggle(null);
      await loadUsers();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update user status.');
      setConfirmToggle(null);
    }
  };

  const handleDeleteUser = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    setError('');
    setSuccess('');
    try {
      await api.delete(`/users/${confirmDelete.id}`);
      setSuccess(`Deleted ${confirmDelete.email}.`);
      setConfirmDelete(null);
      await loadUsers();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to delete user.');
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Users & Approvals</h1>
          <p className="page-subtitle">Approve field surveyors and collaborators, and manage account access</p>
        </div>
        <select
          className="form-control"
          style={{ width: 200 }}
          value={filterApproval}
          onChange={(e) => setFilterApproval(e.target.value)}
        >
          <option value="all">All Users</option>
          <option value="pending">Pending Approval</option>
          <option value="approved">Approved Only</option>
        </select>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        {loading ? (
          <div>Loading users...</div>
        ) : users.length === 0 ? (
          <div className="empty-state">No users match the selected filter.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name & Email</th>
                  <th>Role</th>
                  <th>Email Verified</th>
                  <th>Approval</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{u.profile?.full_name || '—'}</div>
                      <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{u.email}</div>
                    </td>
                    <td>
                      <span className="badge badge-info">{u.role}</span>
                    </td>
                    <td>
                      <span className={`badge ${u.is_email_verified ? 'badge-success' : 'badge-warning'}`}>
                        {u.is_email_verified ? 'Verified' : 'Unverified'}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${u.is_approved ? 'badge-success' : 'badge-warning'}`}>
                        {u.is_approved ? 'Approved' : 'Pending'}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${u.is_active ? 'badge-success' : 'badge-danger'}`}>
                        {u.is_active ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 8 }}>
                        {!u.is_approved && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleApprove(u.id)}
                          >
                            <UserCheck size={14} /> Approve
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setConfirmToggle(u)}
                        >
                          {u.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => setConfirmDelete(u)}
                          aria-label={`Delete ${u.email}`}
                          title="Permanently delete this account"
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmToggle)}
        title={confirmToggle?.is_active ? 'Deactivate User' : 'Activate User'}
        message={`Are you sure you want to ${confirmToggle?.is_active ? 'deactivate' : 'activate'} ${confirmToggle?.email}?`}
        confirmLabel={confirmToggle?.is_active ? 'Deactivate' : 'Activate'}
        danger={confirmToggle?.is_active}
        onConfirm={handleToggleActive}
        onCancel={() => setConfirmToggle(null)}
      />
      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete User Account"
        message={`Permanently delete ${confirmDelete?.email} and their account profile? This cannot be undone. Accounts linked to existing survey records may need to be deactivated instead.`}
        confirmLabel="Delete User"
        danger
        loading={deleting}
        onConfirm={handleDeleteUser}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
