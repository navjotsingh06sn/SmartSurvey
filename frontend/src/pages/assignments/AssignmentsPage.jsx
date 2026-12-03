import { useCallback, useEffect, useState } from 'react';
import { Eye, Plus, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import ConfirmDialog from '../../components/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';

const PRIORITY_BADGE = {
  low: 'badge-neutral',
  medium: 'badge-info',
  high: 'badge-warning',
  urgent: 'badge-danger',
};

const STATUS_BADGE = {
  pending: 'badge-warning',
  in_progress: 'badge-info',
  completed: 'badge-success',
  cancelled: 'badge-neutral',
};

export default function AssignmentsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [assignments, setAssignments] = useState([]);
  const [surveys, setSurveys] = useState([]);
  const [surveyors, setSurveyors] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    survey_id: '',
    surveyor_id: '',
    priority: 'medium',
    due_date: '',
    target_responses: 5,
    assigned_area: '',
    instructions: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const assignableSurveys = surveys.filter((survey) => survey.status === 'published');

  const loadData = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) {
      setLoading(true);
      setError('');
    }
    try {
      const [assignRes, surveyRes] = await Promise.all([
        api.get('/assignments', { params: statusFilter ? { status: statusFilter } : {} }),
        api.get('/surveys'),
      ]);
      setAssignments(assignRes.data);
      setSurveys(surveyRes.data);

      if (isAdmin) {
        const usersRes = await api.get('/users', { params: { role: 'surveyor', is_approved: true } });
        setSurveyors(usersRes.data);
      }
    } catch (err) {
      if (!quiet) setError(err.response?.data?.detail || 'Failed to load assignments.');
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [isAdmin, statusFilter]);

  useEffect(() => {
    loadData();
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadData({ quiet: true });
    }, 15000);
    return () => window.clearInterval(intervalId);
  }, [loadData]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.post('/assignments', {
        ...form,
        due_date: form.due_date ? new Date(form.due_date).toISOString() : null,
        target_responses: Number(form.target_responses),
      });
      setShowCreate(false);
      setForm({ survey_id: '', surveyor_id: '', priority: 'medium', due_date: '', target_responses: 5, assigned_area: '', instructions: '', notes: '' });
      await loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create assignment.');
    } finally {
      setSaving(false);
    }
  };

  const handleReassign = async (assignmentId, newSurveyorId) => {
    try {
      await api.patch(`/assignments/${assignmentId}`, { surveyor_id: newSurveyorId });
      await loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to reassign survey.');
    }
  };

  const handleStatusChange = async (assignmentId, status) => {
    try {
      await api.patch(`/assignments/${assignmentId}`, { status });
      await loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update status.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/assignments/${deleteTarget.id}`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to delete assignment.');
      setDeleteTarget(null);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Survey Assignments</h1>
          <p className="page-subtitle">Assign published surveys to field surveyors, set deadlines, and track progress</p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <select
            className="form-control"
            style={{ width: 170 }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
          {isAdmin && (
            <button type="button" className="btn btn-primary" onClick={() => setShowCreate(true)}>
              <Plus size={16} /> Assign Survey
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        {loading ? (
          <div>Loading assignments...</div>
        ) : assignments.length === 0 ? (
          <div className="empty-state">No assignments found.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Survey / Assignment IDs</th>
                  <th>Surveyor</th>
                  <th>Priority</th>
                  <th>Progress</th>
                  <th>Area / Instructions</th>
                  <th>Deadline</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {assignments.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{a.survey_title || a.survey_id}</div>
                      <div style={{ color: 'var(--text-muted)', fontSize: 10.5, overflowWrap: 'anywhere', marginTop: 3 }}>
                        Survey ID: {a.survey_id}
                      </div>
                      <div style={{ color: 'var(--text-muted)', fontSize: 10.5, overflowWrap: 'anywhere' }}>
                        Assignment ID: {a.id}
                      </div>
                    </td>
                    <td>
                      {isAdmin ? (
                        <select
                          className="form-control"
                          style={{ minWidth: 160, padding: '5px 8px' }}
                          value={a.surveyor_id}
                          onChange={(e) => handleReassign(a.id, e.target.value)}
                        >
                          {surveyors.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.profile?.full_name || s.email}
                            </option>
                          ))}
                        </select>
                      ) : (
                        a.surveyor_name || a.surveyor_email
                      )}
                    </td>
                    <td>
                      <span className={`badge ${PRIORITY_BADGE[a.priority]}`}>{a.priority}</span>
                    </td>
                    <td className="assignment-progress-cell">
                      <div className="assignment-progress-copy">
                        <strong>{a.collected_responses} of {a.target_responses} responses</strong>
                        <span className={a.target_reached ? 'assignment-target-reached' : ''}>
                          {a.target_reached ? 'Target reached' : `${a.remaining_responses} remaining`}
                        </span>
                      </div>
                      <div
                        className="assignment-progress-track"
                        role="progressbar"
                        aria-label={`${a.survey_title || 'Survey'} response target`}
                        aria-valuemin={0}
                        aria-valuemax={a.target_responses}
                        aria-valuenow={Math.min(a.collected_responses, a.target_responses)}
                      >
                        <span style={{ width: `${Math.min(100, (a.collected_responses / a.target_responses) * 100)}%` }} />
                      </div>
                    </td>
                    <td style={{ fontSize: 13, maxWidth: 260 }}>
                      <strong>{a.assigned_area || 'No area specified'}</strong>
                      <div style={{ color: 'var(--text-muted)' }}>{a.instructions || 'No instructions'}</div>
                    </td>
                    <td style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                      {a.due_date ? new Date(a.due_date).toLocaleDateString() : 'No deadline'}
                    </td>
                    <td>
                      <span className={`badge ${STATUS_BADGE[a.status]}`}>{a.status.replace('_', ' ')}</span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        {isAdmin && (
                          <Link
                            to={`/responses?survey_id=${a.survey_id}&assignment_id=${a.id}`}
                            className="btn btn-secondary btn-sm"
                            style={{ textDecoration: 'none' }}
                          >
                            <Eye size={14} /> Responses
                          </Link>
                        )}
                        {!isAdmin && a.status !== 'completed' && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleStatusChange(a.id, 'completed')}
                          >
                            Mark Completed
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => setDeleteTarget(a)}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showCreate && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-panel">
            <h2 style={{ margin: '0 0 16px', fontSize: 18 }}>Assign Survey to Surveyor</h2>
            <form onSubmit={handleCreate}>
              <div className="form-group">
                <label className="form-label">Survey</label>
                <select
                  className="form-control"
                  value={form.survey_id}
                  onChange={(e) => setForm((p) => ({ ...p, survey_id: e.target.value }))}
                  required
                >
                  <option value="">Select a survey...</option>
                  {assignableSurveys.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({s.status})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Surveyor</label>
                <select
                  className="form-control"
                  value={form.surveyor_id}
                  onChange={(e) => setForm((p) => ({ ...p, surveyor_id: e.target.value }))}
                  required
                >
                  <option value="">Select an approved surveyor...</option>
                  {surveyors.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.profile?.full_name || s.email} ({s.email})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid-2" style={{ gap: 12 }}>
                <div className="form-group">
                  <label className="form-label">Priority</label>
                  <select
                    className="form-control"
                    value={form.priority}
                    onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Target Responses</label>
                  <input
                    type="number"
                    min={1}
                    className="form-control"
                    value={form.target_responses}
                    onChange={(e) => setForm((p) => ({ ...p, target_responses: e.target.value }))}
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Deadline (optional)</label>
                <input
                  type="datetime-local"
                  className="form-control"
                  value={form.due_date}
                  onChange={(e) => setForm((p) => ({ ...p, due_date: e.target.value }))}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Assigned Area</label>
                <input className="form-control" maxLength={255} placeholder="e.g. Ward 4, North district" value={form.assigned_area} onChange={(e) => setForm((p) => ({ ...p, assigned_area: e.target.value }))} />
              </div>

              <div className="form-group">
                <label className="form-label">Instructions for Surveyor</label>
                <textarea className="form-control" rows={3} maxLength={3000} placeholder="Explain where to go and how to conduct the survey" value={form.instructions} onChange={(e) => setForm((p) => ({ ...p, instructions: e.target.value }))} />
              </div>

              <div className="form-group">
                <label className="form-label">Notes</label>
                <textarea
                  className="form-control"
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowCreate(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Assigning...' : 'Create Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Assignment"
        message="Are you sure you want to remove this assignment?"
        confirmLabel="Delete"
        danger
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
