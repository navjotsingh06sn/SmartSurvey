import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, Plus, Rocket, Save, Trash2 } from 'lucide-react';
import api from '../../services/api';

const QUESTION_TYPES = [
  { value: 'short_text', label: 'Short Text' },
  { value: 'long_text', label: 'Long Text' },
  { value: 'multiple_choice', label: 'Multiple Choice' },
  { value: 'checkboxes', label: 'Checkboxes' },
  { value: 'dropdown', label: 'Dropdown' },
  { value: 'yes_no', label: 'Yes / No' },
  { value: 'number', label: 'Number' },
  { value: 'date', label: 'Date' },
  { value: 'rating', label: 'Rating (1-5)' },
  { value: 'image_upload', label: 'Image Upload' },
];

const OPTION_TYPES = new Set(['multiple_choice', 'checkboxes', 'dropdown']);

export default function SurveyBuilderPage() {
  const { surveyId } = useParams();
  const [survey, setSurvey] = useState(null);
  const [selectedVersionNum, setSelectedVersionNum] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const loadSurvey = useCallback(async (preferredVersion = null) => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get(`/surveys/${surveyId}`);
      setSurvey(data);
      const versions = data.versions || [];
      const targetNum = preferredVersion ?? versions[0]?.version_number ?? data.current_version_number;
      const ver = versions.find((v) => v.version_number === targetNum) || versions[0];
      if (ver) {
        setSelectedVersionNum(ver.version_number);
        setTitle(ver.title);
        setDescription(ver.description || '');
        setQuestions(
          [...(ver.questions || [])]
            .sort((a, b) => a.order_index - b.order_index)
            .map((q) => ({
              question_text: q.question_text,
              question_type: q.question_type,
              is_required: q.is_required,
              options: [...(q.options || [])]
                .sort((a, b) => a.order_index - b.order_index)
                .map((o) => ({ option_text: o.option_text, option_value: o.option_value })),
            }))
        );
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load survey.');
    } finally {
      setLoading(false);
    }
  }, [surveyId]);

  useEffect(() => {
    loadSurvey();
  }, [loadSurvey]);

  useEffect(() => {
    if (!success) return undefined;
    const timer = window.setTimeout(() => setSuccess(''), 4000);
    return () => window.clearTimeout(timer);
  }, [success]);

  const activeVersion = survey?.versions?.find((v) => v.version_number === selectedVersionNum);
  const isPublishedVersion = Boolean(activeVersion?.is_published);

  const addQuestion = () => {
    setQuestions((prev) => [
      ...prev,
      { question_text: '', question_type: 'short_text', is_required: false, options: [] },
    ]);
  };

  const updateQuestion = (idx, patch) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const removeQuestion = (idx) => {
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
  };

  const moveQuestion = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= questions.length) return;
    setQuestions((prev) => {
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const addOption = (qIdx) => {
    setQuestions((prev) =>
      prev.map((q, i) =>
        i === qIdx
          ? { ...q, options: [...q.options, { option_text: '', option_value: '' }] }
          : q
      )
    );
  };

  const updateOption = (qIdx, oIdx, text) => {
    setQuestions((prev) =>
      prev.map((q, i) =>
        i === qIdx
          ? {
              ...q,
              options: q.options.map((o, j) =>
                j === oIdx ? { option_text: text, option_value: text } : o
              ),
            }
          : q
      )
    );
  };

  const removeOption = (qIdx, oIdx) => {
    setQuestions((prev) =>
      prev.map((q, i) =>
        i === qIdx ? { ...q, options: q.options.filter((_, j) => j !== oIdx) } : q
      )
    );
  };

  const handleSave = async () => {
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      const payload = {
        title,
        description,
        questions: questions.map((q, idx) => ({
          question_text: q.question_text,
          question_type: q.question_type,
          is_required: q.is_required,
          order_index: idx,
          options: OPTION_TYPES.has(q.question_type)
            ? q.options
                .filter((o) => o.option_text.trim())
                .map((o, oIdx) => ({
                  option_text: o.option_text.trim(),
                  option_value: (o.option_value || o.option_text).trim(),
                  order_index: oIdx,
                }))
            : [],
        })),
      };
      await api.put(`/surveys/${surveyId}/versions/${selectedVersionNum}/questions`, payload);
      setSuccess(`Saved version v${selectedVersionNum} successfully.`);
      await loadSurvey(selectedVersionNum);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save questions.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateVersion = async () => {
    setError('');
    setSuccess('');
    try {
      const { data } = await api.post(`/surveys/${surveyId}/versions`, {
        copy_from_version: selectedVersionNum,
      });
      setSuccess(`Created new draft version v${data.version_number}.`);
      await loadSurvey(data.version_number);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create new version.');
    }
  };

  const handlePublishVersion = async () => {
    setError('');
    setSuccess('');
    try {
      await api.post(`/surveys/${surveyId}/versions/${selectedVersionNum}/publish`);
      setSuccess(`Published version v${selectedVersionNum}!`);
      await loadSurvey(selectedVersionNum);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to publish version.');
    }
  };

  if (loading) return <div className="card">Loading survey builder...</div>;

  return (
    <div>
      <div className="page-header">
        <div>
          <Link to="/surveys" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, marginBottom: 6 }}>
            <ArrowLeft size={14} /> Back to Surveys
          </Link>
          <h1 className="page-title">Dynamic Survey Builder</h1>
          <p className="page-subtitle">Design questions, options, and manage survey versions</p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <select
            className="form-control"
            style={{ width: 150 }}
            value={selectedVersionNum || ''}
            onChange={(e) => loadSurvey(Number(e.target.value))}
          >
            {(survey?.versions || []).map((v) => (
              <option key={v.id} value={v.version_number}>
                v{v.version_number} {v.is_published ? '(Published)' : '(Draft)'}
              </option>
            ))}
          </select>

          <button type="button" className="btn btn-secondary" onClick={handleCreateVersion}>
            + New Version
          </button>

          {!isPublishedVersion && (
            <>
              <button type="button" className="btn btn-primary" onClick={handleSave} disabled={saving}>
                <Save size={15} /> {saving ? 'Saving...' : 'Save Draft'}
              </button>
              <button type="button" className="btn btn-primary" onClick={handlePublishVersion}>
                <Rocket size={15} /> Publish v{selectedVersionNum}
              </button>
            </>
          )}
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}
      {isPublishedVersion && (
        <div className="alert alert-info">
          Version v{selectedVersionNum} is already published and locked to preserve response integrity. Click{' '}
          <strong>+ New Version</strong> to create an editable draft.
        </div>
      )}

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="form-group">
          <label className="form-label">Survey Title</label>
          <input
            className="form-control"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={isPublishedVersion}
          />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label">Description</label>
          <textarea
            className="form-control"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={isPublishedVersion}
          />
        </div>
      </div>

      {questions.map((q, idx) => (
        <div key={idx} className="card" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <strong>Question {idx + 1}</strong>
            {!isPublishedVersion && (
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => moveQuestion(idx, -1)} disabled={idx === 0}>
                  <ArrowUp size={14} />
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => moveQuestion(idx, 1)} disabled={idx === questions.length - 1}>
                  <ArrowDown size={14} />
                </button>
                <button type="button" className="btn btn-danger btn-sm" onClick={() => removeQuestion(idx)}>
                  <Trash2 size={14} />
                </button>
              </div>
            )}
          </div>

          <div className="grid-2" style={{ gap: 12 }}>
            <div className="form-group">
              <label className="form-label">Question Text</label>
              <input
                className="form-control"
                value={q.question_text}
                onChange={(e) => updateQuestion(idx, { question_text: e.target.value })}
                disabled={isPublishedVersion}
                placeholder="Enter your question..."
              />
            </div>

            <div className="form-group">
              <label className="form-label">Question Type</label>
              <select
                className="form-control"
                value={q.question_type}
                onChange={(e) => updateQuestion(idx, { question_type: e.target.value })}
                disabled={isPublishedVersion}
              >
                {QUESTION_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 14, marginBottom: 10 }}>
            <input
              type="checkbox"
              checked={q.is_required}
              onChange={(e) => updateQuestion(idx, { is_required: e.target.checked })}
              disabled={isPublishedVersion}
            />
            Required question
          </label>

          {OPTION_TYPES.has(q.question_type) && (
            <div style={{ marginTop: 10, padding: 12, background: 'var(--bg-page)', borderRadius: 'var(--radius-sm)' }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Answer Options</div>
              {q.options.map((opt, oIdx) => (
                <div key={oIdx} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <input
                    className="form-control"
                    value={opt.option_text}
                    onChange={(e) => updateOption(idx, oIdx, e.target.value)}
                    placeholder={`Option ${oIdx + 1}`}
                    disabled={isPublishedVersion}
                  />
                  {!isPublishedVersion && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => removeOption(idx, oIdx)}>
                      Remove
                    </button>
                  )}
                </div>
              ))}
              {!isPublishedVersion && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => addOption(idx)}>
                  + Add Option
                </button>
              )}
            </div>
          )}
        </div>
      ))}

      {!isPublishedVersion && (
        <button type="button" className="btn btn-secondary" onClick={addQuestion}>
          <Plus size={16} /> Add Question
        </button>
      )}
    </div>
  );
}
