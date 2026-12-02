import { useCallback, useEffect, useState } from 'react';
import { Plus, Shield, Trash2, UserPlus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';

const PERMISSION_KEYS = [
  'view_live_map',
  'view_analytics',
  'view_responses',
  'export_reports',
];

export default function TeamsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [teams, setTeams] = useState([]);
  const [users, setUsers] = useState([]);
  const [surveys, setSurveys] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [teamName, setTeamName] = useState('');
  const [teamDesc, setTeamDesc] = useState('');
  const [memberAdd, setMemberAdd] = useState({ teamId: '', userId: '' });
  const [permForm, setPermForm] = useState({
    user_id: '',
    survey_id: '',
    permission_key: 'view_live_map',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [teamsRes, permsRes] = await Promise.all([
        api.get('/teams'),
        api.get('/permissions'),
      ]);
      setTeams(teamsRes.data);
      setPermissions(permsRes.data);

      if (isAdmin) {
        const [usersRes, surveysRes] = await Promise.all([
          api.get('/users', { params: { is_approved: true } }),
          api.get('/surveys'),
        ]);
        setUsers(usersRes.data);
        setSurveys(surveysRes.data);
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load teams and permissions.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateTeam = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/teams', { name: teamName, description: teamDesc });
      setTeamName('');
      setTeamDesc('');
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create team.');
    }
  };

  const handleAddMember = async (e) => {
    e.preventDefault();
    if (!memberAdd.teamId || !memberAdd.userId) return;
    setError('');
    try {
      await api.post(`/teams/${memberAdd.teamId}/members`, { user_id: memberAdd.userId });
      setMemberAdd({ teamId: '', userId: '' });
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to add member.');
    }
  };

  const handleRemoveMember = async (teamId, userId) => {
    try {
      await api.delete(`/teams/${teamId}/members/${userId}`);
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to remove member.');
    }
  };

  const handleGrantPermission = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/permissions', {
        user_id: permForm.user_id,
        survey_id: permForm.survey_id || null,
        permission_key: permForm.permission_key,
      });
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to grant permission.');
    }
  };

  const handleRevokePermission = async (id) => {
    try {
      await api.delete(`/permissions/${id}`);
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to revoke permission.');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Teams & Collaborators</h1>
          <p className="page-subtitle">Organize field surveyors into teams and manage collaborator permissions</p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {isAdmin && (
        <div className="grid-2" style={{ marginBottom: 20 }}>
          <div className="card">
            <h2 className="card-title">Create Team</h2>
            <form onSubmit={handleCreateTeam}>
              <div className="form-group">
                <label className="form-label">Team Name</label>
                <input
                  className="form-control"
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <input
                  className="form-control"
                  value={teamDesc}
                  onChange={(e) => setTeamDesc(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus size={14} /> Create Team
              </button>
            </form>
          </div>

          <div className="card">
            <h2 className="card-title">Add Member to Team</h2>
            <form onSubmit={handleAddMember}>
              <div className="form-group">
                <label className="form-label">Team</label>
                <select
                  className="form-control"
                  value={memberAdd.teamId}
                  onChange={(e) => setMemberAdd((p) => ({ ...p, teamId: e.target.value }))}
                  required
                >
                  <option value="">Select team...</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">User</label>
                <select
                  className="form-control"
                  value={memberAdd.userId}
                  onChange={(e) => setMemberAdd((p) => ({ ...p, userId: e.target.value }))}
                  required
                >
                  <option value="">Select user...</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.profile?.full_name || u.email} ({u.role})
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" className="btn btn-primary btn-sm">
                <UserPlus size={14} /> Add Member
              </button>
            </form>
          </div>
        </div>
      )}

      <div className="card" style={{ marginBottom: 20 }}>
        <h2 className="card-title">Teams</h2>
        {loading ? (
          <div>Loading teams...</div>
        ) : teams.length === 0 ? (
          <div className="empty-state">No teams configured yet.</div>
        ) : (
          <div className="stats-grid" style={{ marginBottom: 0 }}>
            {teams.map((team) => (
              <div key={team.id} className="card" style={{ boxShadow: 'none' }}>
                <h3 style={{ margin: '0 0 4px', fontSize: 16 }}>{team.name}</h3>
                <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)' }}>
                  {team.description || 'No description'}
                </p>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                  Members ({team.members.length})
                </div>
                {team.members.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '4px 0',
                      fontSize: 13,
                    }}
                  >
                    <span>
                      {m.full_name || m.email}{' '}
                      <span className="badge badge-neutral" style={{ marginLeft: 4 }}>{m.user_role}</span>
                    </span>
                    {isAdmin && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleRemoveMember(team.id, m.user_id)}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <h2 className="card-title">Collaborator Permissions</h2>
        {isAdmin && (
          <form onSubmit={handleGrantPermission} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
            <select
              className="form-control"
              style={{ flex: '1 1 200px' }}
              value={permForm.user_id}
              onChange={(e) => setPermForm((p) => ({ ...p, user_id: e.target.value }))}
              required
            >
              <option value="">Select collaborator/user...</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.profile?.full_name || u.email} ({u.role})
                </option>
              ))}
            </select>
            <select
              className="form-control"
              style={{ flex: '1 1 180px' }}
              value={permForm.permission_key}
              onChange={(e) => setPermForm((p) => ({ ...p, permission_key: e.target.value }))}
            >
              {PERMISSION_KEYS.map((k) => (
                <option key={k} value={k}>{k}</option>
              ))}
            </select>
            <select
              className="form-control"
              style={{ flex: '1 1 200px' }}
              value={permForm.survey_id}
              onChange={(e) => setPermForm((p) => ({ ...p, survey_id: e.target.value }))}
            >
              <option value="">Global (All Surveys)</option>
              {surveys.map((s) => (
                <option key={s.id} value={s.id}>{s.title}</option>
              ))}
            </select>
            <button type="submit" className="btn btn-primary btn-sm">
              <Shield size={14} /> Grant
            </button>
          </form>
        )}

        {permissions.length === 0 ? (
          <div className="empty-state">No collaborator permissions granted yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>User</th>
                  <th>Permission</th>
                  <th>Scope</th>
                  {isAdmin && <th style={{ textAlign: 'right' }}>Action</th>}
                </tr>
              </thead>
              <tbody>
                {permissions.map((p) => (
                  <tr key={p.id}>
                    <td>{p.user_name || p.user_email}</td>
                    <td><span className="badge badge-info">{p.permission_key}</span></td>
                    <td style={{ fontSize: 13 }}>{p.survey_id ? `Survey ${p.survey_id.slice(0, 8)}...` : 'Global'}</td>
                    {isAdmin && (
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => handleRevokePermission(p.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
