import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardList, Copy, Eye, FileSpreadsheet, Pencil, Plus, Trash2 } from 'lucide-react';
import ConfirmDialog from '../../components/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';

const STATUS_BADGE = {
  draft: 'badge-warning',
  published: 'badge-success',
  closed: 'badge-neutral',
};

export default function SurveysPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [surveys, setSurveys] = useState([]);
  const [responseCounts, setResponseCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [initialQuestion, setInitialQuestion] = useState('');
  const [creating, setCreating] = useState(false);

  const [selectedSurvey, setSelectedSurvey] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchSurveys = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [surveyResult, countResult] = await Promise.all([
        api.get('/surveys', { params: search ? { search } : {} }),
        isAdmin ? api.get('/responses/summary') : Promise.resolve({ data: [] }),
      ]);
      setSurveys(surveyResult.data);
      setResponseCounts(Object.fromEntries(countResult.data.map((item) => [item.survey_id, item.response_count])));
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load surveys.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, search]);

  useEffect(() => {
    fetchSurveys();
  }, [fetchSurveys]);

  useEffect(() => {
    if (!isAdmin) return undefined;
    let active = true;
    const refreshCounts = async () => {
      try {
        const { data } = await api.get('/responses/summary');
        if (active) setResponseCounts(Object.fromEntries(data.map((item) => [item.survey_id, item.response_count])));
      } catch { /* Keep the last counts visible if a quiet refresh is temporarily unavailable. */ }
    };
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshCounts();
    }, 15000);
    return () => { active = false; window.clearInterval(interval); };
  }, [isAdmin]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setCreating(true);
    setError('');
    try {
      const questions = initialQuestion.trim()
        ? [{ question_text: initialQuestion.trim(), question_type: 'short_text', is_required: true, order_index: 0 }]
        : [];
      await api.post('/surveys', { title, description, questions });
      setTitle('');
      setDescription('');
      setInitialQuestion('');
      setShowCreate(false);
      await fetchSurveys();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create survey.');
    } finally {
      setCreating(false);
    }
  };

  const handleStatusChange = async (surveyId, status) => {
    try {
      await api.patch(`/surveys/${surveyId}`, { status });
      await fetchSurveys();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update survey status.');
    }
  };

  const handleViewDetail = async (surveyId) => {
    try {
      const { data } = await api.get(`/surveys/${surveyId}`);
      setSelectedSurvey(data);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load survey details.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/surveys/${deleteTarget.id}`);
      setDeleteTarget(null);
      await fetchSurveys();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to delete survey.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Surveys</h1>
          <p className="page-subtitle">Manage and inspect surveys stored in PostgreSQL</p>
        </div>
        {isAdmin && (
          <div className="response-workbook-actions">
            <Link to="/responses/workbook" className="btn btn-secondary" style={{ textDecoration: 'none' }}>
              <FileSpreadsheet size={16} /> Response Workbook
            </Link>
            <button type="button" className="btn btn-primary" onClick={() => setShowCreate(true)}>
              <Plus size={16} />
              New Survey
            </button>
          </div>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card" style={{ marginBottom: 20 }}>
        <input
          className="form-control"
          placeholder="Search surveys by title..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ maxWidth: 360 }}
        />
      </div>

      <div className="card">
        {loading ? (
          <div>Loading surveys...</div>
        ) : surveys.length === 0 ? (
          <div className="empty-state">
            No surveys found. {isAdmin ? 'Create your first survey to get started.' : ''}
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Title</th>
                  {isAdmin && <th>Responses</th>}
                  <th>Status</th>
                  <th>Version</th>
                  <th>Updated</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {surveys.map((s) => (
                  <tr key={s.id}>
                    <td>
                      {isAdmin ? (
                        <Link to={`/responses?survey_id=${s.id}`} style={{ fontWeight: 600, color: 'var(--text-primary)', textDecoration: 'none' }}>
                          {s.title}
                        </Link>
                      ) : <div style={{ fontWeight: 600 }}>{s.title}</div>}
                      {s.description && (
                        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>{s.description}</div>
                      )}
                    </td>
                    {isAdmin && <td><strong>{responseCounts[s.id] ?? 0}</strong> response{responseCounts[s.id] === 1 ? '' : 's'}</td>}
                    <td>
                      <span className={`badge ${STATUS_BADGE[s.status] || 'badge-neutral'}`}>
                        {s.status}
                      </span>
                    </td>
                    <td>v{s.current_version_number}</td>
                    <td style={{ color: 'var(--text-muted)', fontSize: 13 }}>
                      {new Date(s.updated_at).toLocaleDateString()}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleViewDetail(s.id)}
                        >
                          <Eye size={14} /> View
                        </button>
                        {isAdmin && (
                          <Link to={`/surveys/${s.id}/builder`} className="btn btn-secondary btn-sm" style={{ textDecoration: 'none' }}>
                            <Pencil size={14} /> Builder
                          </Link>
                        )}
                        {isAdmin && (
                          <Link to={`/responses?survey_id=${s.id}`} className="btn btn-secondary btn-sm" style={{ textDecoration: 'none' }}>
                            <ClipboardList size={14} /> Responses
                          </Link>
                        )}
                        {s.status === 'published' && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => navigator.clipboard?.writeText(`${window.location.origin}/s/${s.public_slug}`)}
                            title="Copy anonymous respondent link"
                          >
                            <Copy size={14} /> Public Link
                          </button>
                        )}
                        {isAdmin && s.status === 'draft' && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleStatusChange(s.id, 'published')}
                          >
                            Publish
                          </button>
                        )}
                        {isAdmin && s.status === 'published' && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleStatusChange(s.id, 'closed')}
                          >
                            Close
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => setDeleteTarget(s)}
                            aria-label="Delete survey"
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
            <h2 style={{ margin: '0 0 16px', fontSize: 18 }}>Create Basic Survey</h2>
            <form onSubmit={handleCreate}>
              <div className="form-group">
                <label className="form-label" htmlFor="surveyTitle">Survey Title</label>
                <input
                  id="surveyTitle"
                  className="form-control"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="surveyDesc">Description</label>
                <textarea
                  id="surveyDesc"
                  className="form-control"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="firstQuestion">
                  Initial Question (optional)
                </label>
                <input
                  id="firstQuestion"
                  className="form-control"
                  placeholder="e.g., What is the household size?"
                  value={initialQuestion}
                  onChange={(e) => setInitialQuestion(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setShowCreate(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={creating}>
                  {creating ? 'Creating...' : 'Create Survey'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedSurvey && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h2 style={{ margin: 0, fontSize: 18 }}>{selectedSurvey.title}</h2>
              <span className={`badge ${STATUS_BADGE[selectedSurvey.status]}`}>{selectedSurvey.status}</span>
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: 14, marginTop: 0 }}>
              {selectedSurvey.description || 'No description provided.'}
            </p>
            <h3 style={{ fontSize: 14, marginBottom: 8 }}>
              Questions (v{selectedSurvey.current_version_number})
            </h3>
            {selectedSurvey.versions?.[0]?.questions?.length ? (
              <ul style={{ paddingLeft: 18, margin: '0 0 18px' }}>
                {selectedSurvey.versions[0].questions.map((q) => (
                  <li key={q.id} style={{ marginBottom: 6, fontSize: 14 }}>
                    {q.question_text}{' '}
                    <span className="badge badge-neutral" style={{ marginLeft: 6 }}>
                      {q.question_type}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No questions added yet.</p>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setSelectedSurvey(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Survey"
        message={`Are you sure you want to delete "${deleteTarget?.title}"? This action cannot be undone.`}
        confirmLabel="Delete"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
