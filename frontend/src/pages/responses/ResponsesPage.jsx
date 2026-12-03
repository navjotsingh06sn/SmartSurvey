import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, FileSpreadsheet, MapPin } from 'lucide-react';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import api from '../../services/api';

function formatAnswer(answer) {
  if (answer.is_skipped) return 'Skipped';
  if (answer.answer_text !== null && answer.answer_text !== undefined) return answer.answer_text;
  if (answer.answer_number !== null && answer.answer_number !== undefined) return answer.answer_number;
  if (answer.answer_boolean !== null && answer.answer_boolean !== undefined) return answer.answer_boolean ? 'Yes' : 'No';
  if (answer.answer_json !== null && answer.answer_json !== undefined) return JSON.stringify(answer.answer_json);
  return 'No answer recorded';
}

function ProgressBar({ assignment }) {
  const progress = assignment.target_responses > 0
    ? Math.min(100, (assignment.collected_responses / assignment.target_responses) * 100)
    : 0;
  return (
    <div className="assignment-progress-block">
      <div className="assignment-progress-copy">
        <strong>{assignment.collected_responses} of {assignment.target_responses} responses</strong>
        <span className={assignment.target_reached ? 'assignment-target-reached' : ''}>
          {assignment.target_reached ? 'Target reached' : `${assignment.remaining_responses} remaining`}
        </span>
      </div>
      <div
        className="assignment-progress-track"
        role="progressbar"
        aria-label={`${assignment.survey_title || 'Survey'} response target`}
        aria-valuemin={0}
        aria-valuemax={assignment.target_responses}
        aria-valuenow={Math.min(assignment.collected_responses, assignment.target_responses)}
      >
        <span style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}

export default function ResponsesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [surveys, setSurveys] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [surveyId, setSurveyId] = useState(searchParams.get('survey_id') || '');
  const [assignmentId, setAssignmentId] = useState(searchParams.get('assignment_id') || '');
  const [responses, setResponses] = useState([]);
  const [surveyDetail, setSurveyDetail] = useState(null);
  const [error, setError] = useState('');
  const [loadingSurveys, setLoadingSurveys] = useState(true);
  const [loadingResponses, setLoadingResponses] = useState(false);
  const [exporting, setExporting] = useState(false);
  const mapRef = useRef(null);
  const mapObj = useRef(null);
  const markers = useMemo(
    () => responses.filter((response) => response.latitude != null && response.longitude != null),
    [responses]
  );
  const surveyAssignments = useMemo(
    () => assignments.filter((assignment) => assignment.survey_id === surveyId),
    [assignments, surveyId]
  );

  const updateFilters = (nextSurveyId, nextAssignmentId = '') => {
    setSurveyId(nextSurveyId);
    setAssignmentId(nextAssignmentId);
    const params = new URLSearchParams();
    if (nextSurveyId) params.set('survey_id', nextSurveyId);
    if (nextAssignmentId) params.set('assignment_id', nextAssignmentId);
    setSearchParams(params, { replace: true });
  };

  useEffect(() => {
    let active = true;
    (async () => {
      setLoadingSurveys(true);
      try {
        const [surveyResponse, assignmentResponse] = await Promise.all([
          api.get('/surveys'),
          api.get('/assignments'),
        ]);
        if (!active) return;
        const loadedSurveys = surveyResponse.data;
        const loadedAssignments = assignmentResponse.data;
        setSurveys(loadedSurveys);
        setAssignments(loadedAssignments);
        const requestedSurvey = searchParams.get('survey_id');
        const initialSurvey = loadedSurveys.some((survey) => survey.id === requestedSurvey)
          ? requestedSurvey
          : loadedSurveys[0]?.id || '';
        const requestedAssignment = searchParams.get('assignment_id');
        const initialAssignment = loadedAssignments.some(
          (assignment) => assignment.id === requestedAssignment && assignment.survey_id === initialSurvey
        ) ? requestedAssignment : '';
        updateFilters(initialSurvey, initialAssignment);
      } catch (err) {
        if (active) setError(err.response?.data?.detail || 'Could not load surveys and assignments.');
      } finally {
        if (active) setLoadingSurveys(false);
      }
    })();
    return () => { active = false; };
  // Initial URL parameters are intentionally used only to seed this screen.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!surveyId) {
      setResponses([]);
      setSurveyDetail(null);
      return undefined;
    }
    let active = true;
    setLoadingResponses(true);
    setError('');
    const endpoint = assignmentId ? `/responses/assignment/${assignmentId}` : `/responses/survey/${surveyId}`;
    const refresh = async (quiet = false) => {
      if (!quiet) setLoadingResponses(true);
      try {
        const [responseResult, assignmentResult] = await Promise.all([
          api.get(endpoint),
          api.get('/assignments'),
        ]);
        if (!active) return;
        setResponses(responseResult.data);
        setAssignments(assignmentResult.data);
      } catch (err) {
        if (active) setError(err.response?.data?.detail || 'Could not load responses.');
      } finally {
        if (active && !quiet) setLoadingResponses(false);
      }
    };
    refresh();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh(true);
    }, 15000);
    return () => { active = false; window.clearInterval(interval); };
  }, [surveyId, assignmentId]);

  useEffect(() => {
    if (!surveyId) return undefined;
    let active = true;
    api.get(`/surveys/${surveyId}`)
      .then(({ data }) => { if (active) setSurveyDetail(data); })
      .catch(() => { if (active) setSurveyDetail(null); });
    return () => { active = false; };
  }, [surveyId]);

  useEffect(() => {
    if (!mapRef.current) return undefined;
    if (!mapObj.current) {
      mapObj.current = L.map(mapRef.current).setView([20, 0], 2);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(mapObj.current);
    }
    const map = mapObj.current;
    map.eachLayer((layer) => { if (layer instanceof L.Marker) map.removeLayer(layer); });
    const points = markers.map((response) => {
      const marker = L.marker([response.latitude, response.longitude]).addTo(map);
      const popup = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = response.location_label || response.assignment_area || 'Unnamed location';
      const surveyor = document.createElement('div');
      surveyor.textContent = response.surveyor_name || response.surveyor_email || 'Surveyor';
      const submitted = document.createElement('div');
      submitted.textContent = new Date(response.submitted_at).toLocaleString();
      popup.append(name, surveyor, submitted);
      marker.bindPopup(popup);
      return [response.latitude, response.longitude];
    });
    if (points.length) map.fitBounds(points, { padding: [24, 24], maxZoom: 13 });
    return undefined;
  }, [markers]);

  useEffect(() => () => { mapObj.current?.remove(); mapObj.current = null; }, []);

  const handleExport = useCallback(async () => {
    setExporting(true);
    setError('');
    try {
      const { data } = await api.get('/responses/export.xlsx', { responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'smart-survey-responses.xlsx';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not export survey responses.');
    } finally {
      setExporting(false);
    }
  }, []);

  const selectedSurvey = surveys.find((survey) => survey.id === surveyId);
  const selectedVersion = surveyDetail?.versions?.find((version) => version.version_number === surveyDetail.current_version_number);
  const selectedAssignment = surveyAssignments.find((assignment) => assignment.id === assignmentId);

  return (
    <div>
      <div className="page-header response-review-header">
        <div>
          <h1 className="page-title">Response Review</h1>
          <p className="page-subtitle">Review saved answers, assignments, surveyors, locations, and submission times.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={handleExport} disabled={exporting}>
          {exporting ? <Download size={16} /> : <FileSpreadsheet size={16} />}
          {exporting ? 'Preparing workbook…' : 'Export all surveys (.xlsx)'}
        </button>
        <Link className="btn btn-secondary" to="/responses/workbook"><FileSpreadsheet size={16} /> Open workbook</Link>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <section className="card response-filter-card">
        <div className="response-filter-field">
          <label className="form-label" htmlFor="response-survey">Survey</label>
          <select
            id="response-survey"
            className="form-control"
            value={surveyId}
            disabled={loadingSurveys}
            onChange={(event) => updateFilters(event.target.value, '')}
          >
            <option value="">Select a survey</option>
            {surveys.map((survey) => <option key={survey.id} value={survey.id}>{survey.title}</option>)}
          </select>
        </div>
        <div className="response-filter-field">
          <label className="form-label" htmlFor="response-assignment">Assignment</label>
          <select
            id="response-assignment"
            className="form-control"
            value={assignmentId}
            disabled={!surveyId}
            onChange={(event) => updateFilters(surveyId, event.target.value)}
          >
            <option value="">All assignments and public responses</option>
            {surveyAssignments.map((assignment) => (
              <option key={assignment.id} value={assignment.id}>
                {assignment.surveyor_name || assignment.surveyor_email || 'Surveyor'} · {assignment.id.slice(0, 8)}
              </option>
            ))}
          </select>
        </div>
      </section>

      {selectedSurvey && surveyAssignments.length > 0 && (
        <section className="response-assignment-progress" aria-label="Survey assignment progress">
          {surveyAssignments.map((assignment) => (
            <button
              key={assignment.id}
              type="button"
              className={`card response-assignment-card ${assignmentId === assignment.id ? 'selected' : ''}`}
              onClick={() => updateFilters(surveyId, assignment.id)}
            >
              <span className="response-assignment-meta">{assignment.surveyor_name || assignment.surveyor_email || 'Surveyor'}</span>
              <ProgressBar assignment={assignment} />
              <span className="response-assignment-link">View assignment responses</span>
            </button>
          ))}
        </section>
      )}

      {markers.length > 0 && (
        <section className="card response-map-card">
          <div className="response-section-heading">
            <div>
              <h2 className="card-title">Submission locations</h2>
              <p>{markers.length} responses include GPS coordinates.</p>
            </div>
            <MapPin size={19} />
          </div>
          <div ref={mapRef} className="response-map" />
        </section>
      )}

      {selectedSurvey && (
        <section className="card response-questions-card">
          <div className="response-section-heading">
            <div>
              <h2 className="card-title">{selectedSurvey.title} · Questions</h2>
              <p>Survey ID {selectedSurvey.id}{selectedVersion ? ` · Version v${selectedVersion.version_number}` : ''}</p>
            </div>
            <span className="badge badge-info">{selectedVersion?.questions?.length || 0} questions</span>
          </div>
          {selectedVersion?.questions?.length ? (
            <ol className="response-question-list">
              {selectedVersion.questions.map((question) => (
                <li key={question.id}>
                  <span>{question.question_text}</span>
                  <code>QID {question.id}</code>
                </li>
              ))}
            </ol>
          ) : <p className="response-workbook-empty-cell">No questions in the current version.</p>}
        </section>
      )}

      <section className="card response-history-card">
        <div className="response-section-heading">
          <div>
            <h2 className="card-title">{selectedAssignment ? 'Assignment response history' : 'Survey response history'}</h2>
            <p>
              {selectedSurvey?.title || 'Select a survey'}
              {selectedAssignment ? ` · ${selectedAssignment.surveyor_name || selectedAssignment.surveyor_email || 'Surveyor'}` : ''}
              {` · ${responses.length} submitted response${responses.length === 1 ? '' : 's'}`}
            </p>
          </div>
          {selectedAssignment && <span className="badge badge-info">Target {selectedAssignment.target_responses}</span>}
        </div>

        {loadingResponses || loadingSurveys ? (
          <div className="empty-state">Loading response history…</div>
        ) : responses.length === 0 ? (
          <div className="empty-state">No responses have been submitted for this selection yet.</div>
        ) : (
          <div className="response-history-list">
            {responses.map((response) => (
              <details className="response-history-item" key={response.id}>
                <summary>
                  <div className="response-history-summary-main">
                    <strong>{response.surveyor_name || response.surveyor_email || 'Anonymous respondent'}</strong>
                    <span>{new Date(response.submitted_at).toLocaleString()}</span>
                  </div>
                  <div className="response-history-summary-location">
                    <MapPin size={14} />
                    <span>{response.location_label || response.assignment_area || 'Location not named'}</span>
                  </div>
                  <span className="response-answer-count">{response.answers.length} answers</span>
                </summary>
                <div className="response-history-details">
                  <div className="response-metadata-grid">
                    <div><span>Response ID</span><code>{response.id}</code></div>
                    <div><span>Survey ID</span><code>{response.survey_id}</code></div>
                    <div><span>Assignment ID</span><code>{response.assignment_id || 'Not assigned'}</code></div>
                    <div><span>Location</span><strong>{response.location_label || response.assignment_area || 'Not named'}</strong></div>
                    {response.latitude != null && response.longitude != null && (
                      <div><span>GPS</span><strong>{response.latitude.toFixed(6)}, {response.longitude.toFixed(6)}</strong></div>
                    )}
                  </div>
                  <div className="response-answer-list">
                    {response.answers.map((answer) => (
                      <div className="response-answer-item" key={answer.question_id}>
                        <strong>{answer.question_order + 1}. {answer.question_text}</strong>
                        <div className={answer.is_skipped ? 'response-answer-skipped' : ''}>
                          {formatAnswer(answer)}
                        </div>
                        <code>Question ID: {answer.question_id}</code>
                      </div>
                    ))}
                  </div>
                </div>
              </details>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
