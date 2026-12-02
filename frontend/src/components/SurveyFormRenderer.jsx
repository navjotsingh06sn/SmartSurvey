import { useState } from 'react';
import api from '../services/api';

export default function SurveyFormRenderer({
  questions = [],
  answers,
  onChange,
  disabled = false,
  isOnline = true,
}) {
  const [uploadingId, setUploadingId] = useState(null);
  const [uploadError, setUploadError] = useState('');

  const setAnswer = (questionId, patch) => {
    onChange({
      ...answers,
      [questionId]: {
        question_id: questionId,
        ...(answers[questionId] || {}),
        ...patch,
      },
    });
  };

  const handleImageUpload = async (questionId, file) => {
    if (!file) return;
    if (!isOnline) {
      setUploadError('Image upload requires an internet connection.');
      return;
    }
    setUploadError('');
    setUploadingId(questionId);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const { data } = await api.post('/uploads/image', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setAnswer(questionId, {
        answer_text: data.url,
        answer_json: { filename: data.filename, url: data.url },
      });
    } catch (err) {
      setUploadError(err.response?.data?.detail || 'Failed to upload image.');
    } finally {
      setUploadingId(null);
    }
  };

  const sorted = [...questions].sort((a, b) => a.order_index - b.order_index);

  return (
    <div>
      {uploadError && <div className="alert alert-error">{uploadError}</div>}
      {sorted.map((q, index) => {
        const current = answers[q.id] || {};
        const skipped = Boolean(current.is_skipped);
        const options = [...(q.options || [])].sort((a, b) => a.order_index - b.order_index);

        return (
          <div key={q.id} className="form-group" style={{ paddingBottom: 14, borderBottom: '1px solid var(--border-color)' }}>
            <label className="form-label" style={{ fontSize: 15, marginBottom: 8 }}>
              {index + 1}. {q.question_text}{' '}
              {q.is_required && <span style={{ color: 'var(--danger)' }}>*</span>}
            </label>

            {q.question_type === 'short_text' && (
              <input
                className="form-control"
                value={current.answer_text || ''}
                onChange={(e) => setAnswer(q.id, { answer_text: e.target.value })}
                required={q.is_required && !skipped}
                disabled={disabled || skipped}
              />
            )}

            {q.question_type === 'long_text' && (
              <textarea
                className="form-control"
                rows={3}
                value={current.answer_text || ''}
                onChange={(e) => setAnswer(q.id, { answer_text: e.target.value })}
                required={q.is_required && !skipped}
                disabled={disabled || skipped}
              />
            )}

            {q.question_type === 'number' && (
              <input
                type="number"
                step="any"
                className="form-control"
                value={current.answer_number ?? ''}
                onChange={(e) =>
                  setAnswer(q.id, {
                    answer_number: e.target.value === '' ? null : Number(e.target.value),
                  })
                }
                required={q.is_required && !skipped}
                disabled={disabled || skipped}
              />
            )}

            {q.question_type === 'date' && (
              <input
                type="date"
                className="form-control"
                value={current.answer_text || ''}
                onChange={(e) => setAnswer(q.id, { answer_text: e.target.value })}
                required={q.is_required && !skipped}
                disabled={disabled || skipped}
              />
            )}

            {q.question_type === 'yes_no' && (
              <div style={{ display: 'flex', gap: 10 }}>
                {[
                  { label: 'Yes', value: true },
                  { label: 'No', value: false },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    disabled={disabled || skipped}
                    className={`btn btn-sm ${
                      current.answer_boolean === opt.value ? 'btn-primary' : 'btn-secondary'
                    }`}
                    onClick={() =>
                      setAnswer(q.id, { answer_boolean: opt.value, answer_text: opt.label })
                    }
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {q.question_type === 'rating' && (
              <div style={{ display: 'flex', gap: 8 }}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    disabled={disabled || skipped}
                    className={`btn btn-sm ${
                      current.answer_number === star ? 'btn-primary' : 'btn-secondary'
                    }`}
                    onClick={() => setAnswer(q.id, { answer_number: star })}
                  >
                    {star} ★
                  </button>
                ))}
              </div>
            )}

            {q.question_type === 'dropdown' && (
              <select
                className="form-control"
                value={current.answer_text || ''}
                onChange={(e) => setAnswer(q.id, { answer_text: e.target.value })}
                required={q.is_required && !skipped}
                disabled={disabled || skipped}
              >
                <option value="">Select an option...</option>
                {options.map((opt) => (
                  <option key={opt.id || opt.option_value} value={opt.option_value}>
                    {opt.option_text}
                  </option>
                ))}
              </select>
            )}

            {q.question_type === 'multiple_choice' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {options.map((opt) => (
                  <label key={opt.id || opt.option_value} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name={`q-${q.id}`}
                      checked={current.answer_text === opt.option_value}
                      onChange={() => setAnswer(q.id, { answer_text: opt.option_value })}
                      disabled={disabled || skipped}
                    />
                    <span>{opt.option_text}</span>
                  </label>
                ))}
              </div>
            )}

            {q.question_type === 'checkboxes' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {options.map((opt) => {
                  const selected = current.answer_json?.selected || [];
                  const isChecked = selected.includes(opt.option_value);
                  return (
                    <label key={opt.id || opt.option_value} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={disabled || skipped}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...selected, opt.option_value]
                            : selected.filter((v) => v !== opt.option_value);
                          setAnswer(q.id, {
                            answer_json: next.length ? { selected: next } : null,
                            answer_text: next.join(', '),
                          });
                        }}
                      />
                      <span>{opt.option_text}</span>
                    </label>
                  );
                })}
              </div>
            )}

            {q.question_type === 'image_upload' && (
              <div>
                <input
                  type="file"
                  accept="image/*"
                  disabled={disabled || skipped || uploadingId === q.id}
                  onChange={(e) => handleImageUpload(q.id, e.target.files?.[0])}
                />
                {uploadingId === q.id && <div style={{ fontSize: 13, marginTop: 6 }}>Uploading image...</div>}
                {current.answer_text && (
                  <div style={{ marginTop: 8, fontSize: 13, color: 'var(--success)' }}>
                    Uploaded: {current.answer_json?.filename || current.answer_text}
                  </div>
                )}
              </div>
            )}
            <button
              type="button"
              className={`btn btn-sm ${skipped ? 'btn-warning' : 'btn-secondary'}`}
              style={{ marginTop: 10 }}
              disabled={disabled}
              onClick={() => onChange({
                ...answers,
                [q.id]: skipped ? { question_id: q.id, is_skipped: false } : { question_id: q.id, is_skipped: true },
              })}
            >
              {skipped ? 'Skipped — undo' : 'Skip question'}
            </button>
          </div>
        );
      })}
    </div>
  );
}
