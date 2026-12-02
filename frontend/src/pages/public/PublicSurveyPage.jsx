import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import SurveyFormRenderer from '../../components/SurveyFormRenderer';
import api from '../../services/api';

export default function PublicSurveyPage() {
  const { slug } = useParams();
  const [survey, setSurvey] = useState(null);
  const [answers, setAnswers] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data } = await api.get(`/public/surveys/${slug}`);
        if (active) setSurvey(data);
      } catch (err) {
        if (active) setError(err.response?.data?.detail || 'Survey not found or unavailable.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [slug]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await api.post(`/public/surveys/${slug}/responses`, {
        is_anonymous: true,
        client_submission_id: crypto.randomUUID(),
        answers: Object.values(answers),
      });
      setSubmitted(true);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to submit response.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page" style={{ alignItems: 'start', paddingTop: 40 }}>
      <div className="auth-card" style={{ maxWidth: 680 }}>
        {loading ? (
          <div>Loading survey...</div>
        ) : submitted ? (
          <div style={{ textAlign: 'center', padding: '24px 0' }}>
            <div className="brand-mark" style={{ margin: '0 auto 14px' }}>✓</div>
            <h1 className="auth-title">Thank you!</h1>
            <p className="auth-subtitle">Your anonymous response has been recorded.</p>
          </div>
        ) : !survey ? (
          <div className="alert alert-error">{error}</div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="auth-header">
              <div className="brand-mark">S</div>
              <h1 className="auth-title">{survey.title}</h1>
              {survey.description && <p className="auth-subtitle">{survey.description}</p>}
            </div>

            {error && <div className="alert alert-error">{error}</div>}

            <SurveyFormRenderer
              questions={survey.version?.questions || []}
              answers={answers}
              onChange={setAnswers}
            />

            <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit Anonymous Response'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
