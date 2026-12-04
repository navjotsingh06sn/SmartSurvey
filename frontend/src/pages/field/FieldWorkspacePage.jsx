import { useCallback, useEffect, useRef, useState } from 'react';
import { CloudOff, MapPin, Pause, Play, RefreshCw, Square, Wifi } from 'lucide-react';
import SurveyorCharacter from '../../components/characters/SurveyorCharacter';
import SurveyFormRenderer from '../../components/SurveyFormRenderer';
import { useOfflineSync } from '../../hooks/useOfflineSync';
import { useSessionGpsTracker } from '../../hooks/useSessionGpsTracker';
import api from '../../services/api';
import {
  cacheSurveyDefinition,
  getCachedSurvey,
  queueOfflineResponse,
} from '../../services/offlineDb';

function getCurrentPositionOptional() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy_meters: pos.coords.accuracy,
        }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 6000 }
    );
  });
}

function getCurrentPositionRequired(lastKnownCoords = null) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This browser does not support GPS location.'));
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy_meters: pos.coords.accuracy }),
      (err) => {
        if (lastKnownCoords?.recorded_at && Date.now() - lastKnownCoords.recorded_at <= 120000) {
          resolve(lastKnownCoords);
          return;
        }
        reject(new Error(err.code === 1
          ? 'Location permission is blocked. Allow Location for this site in the browser address bar, then retry.'
          : 'GPS did not return a fresh fix and no recent live GPS fix is available. Check device location services, then retry.'));
      },
      { enableHighAccuracy: true, timeout: 25000, maximumAge: 60000 }
    );
  });
}

function isQuestionComplete(question, answer = {}) {
  if (answer.is_skipped) return true;
  if (question.question_type === 'yes_no') return answer.answer_boolean != null;
  if (question.question_type === 'rating' || question.question_type === 'number') return answer.answer_number != null;
  if (question.question_type === 'checkboxes') return Boolean(answer.answer_json?.selected?.length);
  return Boolean(answer.answer_text?.trim() || answer.answer_json?.url);
}

export default function FieldWorkspacePage() {
  const [assignments, setAssignments] = useState([]);
  const [activeSession, setActiveSession] = useState(null);
  const [selectedAssignment, setSelectedAssignment] = useState(null);
  const [activeSurvey, setActiveSurvey] = useState(null);
  const [answers, setAnswers] = useState({});
  const [locationLabel, setLocationLabel] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [lastRefreshedAt, setLastRefreshedAt] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const openedSessionRef = useRef(null);

  const loadWorkspace = useCallback(async ({ quiet = false, cacheSurveyDefinitions = true } = {}) => {
    if (!quiet) setLoading(true);
    try {
      if (navigator.onLine) {
        const [assignRes, sessionRes] = await Promise.all([
          api.get('/assignments'),
          api.get('/field-sessions/active'),
        ]);
        setAssignments(assignRes.data);
        setActiveSession(sessionRes.data);

        if (cacheSurveyDefinitions) {
          // Cache assigned survey definitions in IndexedDB for offline use
          const uniqueSurveyIds = [...new Set(assignRes.data.map((a) => a.survey_id))];
          await Promise.all(
            uniqueSurveyIds.map(async (sid) => {
              try {
                const { data } = await api.get(`/surveys/${sid}`);
                await cacheSurveyDefinition(data);
              } catch {
                // Ignore individual cache errors
              }
            })
          );
        }
      }
      if (navigator.onLine) setLastRefreshedAt(new Date());
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not refresh online workspace.');
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  const { isOnline, pendingItems, syncing, lastSyncMessage, refreshQueue, syncNow } =
    useOfflineSync(loadWorkspace);
  const { trackingState, lastCoords, pendingCount: pendingGpsCount, flushPendingPoints, retryTracking } =
    useSessionGpsTracker(activeSession);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    if (!isOnline || selectedAssignment || submitting) return undefined;

    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        loadWorkspace({ quiet: true, cacheSurveyDefinitions: false });
      }
    };
    const timer = window.setInterval(refreshWhenVisible, 15000);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    window.addEventListener('online', refreshWhenVisible);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      window.removeEventListener('online', refreshWhenVisible);
    };
  }, [isOnline, loadWorkspace, selectedAssignment, submitting]);

  const handleStartSession = async (assignment) => {
    setError('');
    setMessage('');
    try {
      const coords = await getCurrentPositionRequired(lastCoords);
      const { data } = await api.post('/field-sessions/start', {
        assignment_id: assignment.id,
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy_meters: coords.accuracy_meters,
      });
      setActiveSession(data);
      setMessage('Assignment started. GPS captured; opening its questions.');
      await openAssignmentForm(assignment);
      await loadWorkspace();
    } catch (err) {
      setError(err.response?.data?.detail || err.message || 'Failed to start assignment.');
    }
  };

  const handleEndSession = async () => {
    if (!activeSession) return;
    setError('');
    setMessage('');
    try {
      if (!isOnline) throw new Error('Reconnect before ending so the session and any pending GPS points can be saved.');
      const gpsFlushed = await flushPendingPoints();
      if (!gpsFlushed) throw new Error('Some GPS points are still waiting to sync. Keep this page open and try again when the connection is stable.');
      const candidateCoords = await getCurrentPositionOptional();
      const coords = candidateCoords?.accuracy_meters <= 100 ? candidateCoords : null;
      await api.post(`/field-sessions/${activeSession.id}/end`, {
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
        accuracy_meters: coords?.accuracy_meters ?? null,
      });
      setActiveSession(null);
      setMessage('Field session ended.');
      await loadWorkspace();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to end field session.');
    }
  };

  const handlePauseSession = async () => {
    if (!activeSession || activeSession.status !== 'active') return;
    setError('');
    setMessage('');
    try {
      if (!isOnline) throw new Error('Reconnect before pausing so the server can save the session state.');
      if (!(await flushPendingPoints())) throw new Error('GPS points are still syncing. Try pausing again when they finish.');
      const { data } = await api.post(`/field-sessions/${activeSession.id}/pause`);
      setActiveSession(data);
      setMessage('Tracking paused. Your route is saved; resume when you are ready.');
    } catch (err) {
      setError(err.response?.data?.detail || err.message || 'Could not pause the session.');
    }
  };

  const handleResumeSession = async () => {
    if (!activeSession || activeSession.status !== 'paused') return;
    setError('');
    setMessage('');
    try {
      if (!isOnline) throw new Error('Reconnect before resuming the field session.');
      await getCurrentPositionRequired();
      const { data } = await api.post(`/field-sessions/${activeSession.id}/resume`);
      setActiveSession(data);
      setMessage('Tracking resumed. Keep this page open while you are in the field.');
    } catch (err) {
      setError(err.response?.data?.detail || err.message || 'Could not resume the session.');
    }
  };

  const openAssignmentForm = useCallback(async (assignment) => {
    setError('');
    setMessage('');
    setAnswers({});
    setLocationLabel('');
    setSelectedAssignment(assignment);
    try {
      if (isOnline) {
        const { data } = await api.get(`/surveys/${assignment.survey_id}`);
        await cacheSurveyDefinition(data);
        setActiveSurvey(data);
      } else {
        const cached = await getCachedSurvey(assignment.survey_id);
        if (!cached) {
          setError('This survey is not cached for offline use yet.');
          return;
        }
        setActiveSurvey(cached);
      }
    } catch (err) {
      if (!err.response) {
        const cached = await getCachedSurvey(assignment.survey_id);
        if (cached) {
          setActiveSurvey(cached);
          return;
        }
        setError('This survey is not cached for offline use. Reconnect and try again.');
      } else {
        setError(err.response.data?.detail || 'Failed to load survey form.');
      }
      setSelectedAssignment(null);
    }
  }, [isOnline]);

  useEffect(() => {
    if (!activeSession?.assignment_id || !assignments.length || selectedAssignment) return;
    if (openedSessionRef.current === activeSession.id) return;
    const assignment = assignments.find((item) => item.id === activeSession.assignment_id);
    if (assignment) {
      openedSessionRef.current = activeSession.id;
      void openAssignmentForm(assignment);
    }
  }, [activeSession?.id, activeSession?.assignment_id, assignments, selectedAssignment, openAssignmentForm]);

  const handleSubmitResponse = async (e) => {
    e.preventDefault();
    if (!activeSurvey || !selectedAssignment) return;
    if (!activeSession || activeSession.status !== 'active') {
      setError('Resume the field session before submitting this response.');
      return;
    }
    setError('');
    setMessage('');
    setSubmitting(true);

    let coords;
    try { coords = await getCurrentPositionRequired(lastCoords); } catch (err) {
      setError(err.message);
      setSubmitting(false);
      return;
    }
    const payload = {
      survey_id: selectedAssignment.survey_id,
      assignment_id: selectedAssignment.id,
      field_session_id: activeSession?.id || null,
      is_anonymous: isAnonymous,
      client_submission_id: crypto.randomUUID(),
      latitude: coords.latitude,
      longitude: coords.longitude,
      accuracy_meters: coords.accuracy_meters,
      location_label: locationLabel.trim() || selectedAssignment.assigned_area || null,
      submitted_at: new Date().toISOString(),
      answers: Object.values(answers),
    };

    try {
      if (isOnline) {
        await api.post('/responses', payload);
        setMessage('Response submitted to PostgreSQL.');
        setSelectedAssignment(null);
        setActiveSurvey(null);
        await loadWorkspace();
      } else {
        await queueOfflineResponse(payload, { surveyTitle: activeSurvey.title });
        await refreshQueue();
        setMessage('Offline mode: response saved to IndexedDB queue for automatic sync.');
        setSelectedAssignment(null);
        setActiveSurvey(null);
      }
    } catch (err) {
      if (!err.response) {
        await queueOfflineResponse(payload, { surveyTitle: activeSurvey.title });
        await refreshQueue();
        setMessage('Network unavailable: response queued in IndexedDB.');
        setSelectedAssignment(null);
        setActiveSurvey(null);
      } else {
        setError(err.response?.data?.detail || 'Failed to submit response.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const currentVersion =
    activeSurvey?.versions?.find((v) => v.version_number === activeSurvey.current_version_number) ||
    activeSurvey?.versions?.[0];
  const surveyQuestions = currentVersion?.questions || [];
  const completedQuestions = surveyQuestions.filter((question) => isQuestionComplete(question, answers[question.id])).length;
  const allQuestionsComplete = surveyQuestions.length > 0 && completedQuestions === surveyQuestions.length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Field Survey Workspace</h1>
          <p className="page-subtitle">Manage field sessions, collect responses, and sync offline submissions</p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          {activeSession && (
            <>
              <span className={`badge ${activeSession.status === 'active' && trackingState === 'tracking' ? 'badge-success' : 'badge-warning'}`}>
                {activeSession.status === 'active' && trackingState === 'tracking' ? 'LIVE TRACKING' : trackingState.replaceAll('_', ' ')}
              </span>
              {lastCoords && (
                <span className="badge badge-info" title={`GPS accuracy ±${Math.round(lastCoords.accuracy_meters)} meters`}>
                  GPS {lastCoords.latitude.toFixed(5)}, {lastCoords.longitude.toFixed(5)} · ±{Math.round(lastCoords.accuracy_meters)}m
                </span>
              )}
              {pendingGpsCount > 0 && <span className="badge badge-warning">{pendingGpsCount} GPS point{pendingGpsCount === 1 ? '' : 's'} to sync</span>}
            </>
          )}
          <span className={`badge ${isOnline ? 'badge-success' : 'badge-warning'}`}>
            {isOnline ? <Wifi size={13} style={{ marginRight: 5 }} /> : <CloudOff size={13} style={{ marginRight: 5 }} />}
            {isOnline ? 'Online' : 'Offline Mode'}
          </span>

          {isOnline && !selectedAssignment && !submitting && (
            <span className="badge badge-info" title={lastRefreshedAt ? `Last refreshed ${lastRefreshedAt.toLocaleTimeString()}` : 'Refreshing workspace data every 15 seconds'}>
              <RefreshCw size={13} style={{ marginRight: 5 }} />
              {lastRefreshedAt ? `Auto-refresh · ${lastRefreshedAt.toLocaleTimeString()}` : 'Auto-refresh · 15 sec'}
            </span>
          )}

          {pendingItems.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={syncNow}
              disabled={!isOnline || syncing}
            >
              <RefreshCw size={14} />
              {syncing ? 'Syncing...' : `Sync ${pendingItems.length} Pending`}
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {trackingState === 'permission_denied' && activeSession && (
        <div className="alert alert-info" role="status" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
          <span>
            Location access is required to start field tracking. Click the site icon beside the address bar, open Site settings, set Location to Allow, then retry GPS.
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={retryTracking}>
            <RefreshCw size={14} /> Retry GPS
          </button>
        </div>
      )}
      {trackingState === 'location_unavailable' && activeSession && (
        <div className="alert alert-info" role="status">
          Your device could not determine a location. Check device location services and retry GPS.
          <button type="button" className="btn btn-secondary btn-sm" onClick={retryTracking} style={{ marginLeft: 10 }}>
            <RefreshCw size={14} /> Retry GPS
          </button>
        </div>
      )}
      {trackingState === 'location_timeout' && activeSession && (
        <div className="alert alert-info" role="status">
          GPS took too long to respond. Move to an area with a clearer signal and retry.
          <button type="button" className="btn btn-secondary btn-sm" onClick={retryTracking} style={{ marginLeft: 10 }}>
            <RefreshCw size={14} /> Retry GPS
          </button>
        </div>
      )}
      {trackingState === 'unsupported' && activeSession && (
        <div className="alert alert-info" role="status">
          This browser or connection does not support location. Use Chrome on localhost or a secure HTTPS site to capture GPS for this assignment.
        </div>
      )}
      {trackingState === 'low_accuracy' && activeSession && (
        <div className="alert alert-info" role="status">
          GPS accuracy is too low to save this point. Keep the page open and wait for a clearer location fix.
          <button type="button" className="btn btn-secondary btn-sm" onClick={retryTracking} style={{ marginLeft: 10 }}>
            <RefreshCw size={14} /> Retry GPS
          </button>
        </div>
      )}
      {trackingState === 'network_interrupted' && activeSession && (
        <div className="alert alert-info" role="status">
          GPS updates could not reach the server. Points are being retried while this page stays open; reconnect before ending the session.
        </div>
      )}
      {trackingState === 'background_limited' && activeSession && (
        <div className="alert alert-info" role="status">
          This browser may suspend GPS when the page is backgrounded or the phone is locked. Keep SmartSurvey open in the foreground; background tracking is not guaranteed.
        </div>
      )}
      {message && <div className="alert alert-success">{message}</div>}
      {lastSyncMessage && <div className="alert alert-info">{lastSyncMessage}</div>}

      {/* Field Session Bar */}
      <div className="card" style={{ marginBottom: 20, display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <SurveyorCharacter pose={activeSession ? 'walk' : 'wave'} size={62} />
          <div>
            <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
              <MapPin size={16} color="var(--primary)" />
              {activeSession ? `${activeSession.status === 'paused' ? 'Paused' : 'Active'} Field Session` : 'No Active Field Session'}
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 2 }}>
              {activeSession
                ? `Started at ${new Date(activeSession.started_at).toLocaleTimeString()} · ${activeSession.assignment_title || 'Assigned survey'} · ${(activeSession.total_distance_meters / 1000).toFixed(2)} km · ${Math.round(activeSession.duration_seconds / 60)} active min`
                : 'Choose an assigned survey to start its field session and open its questions. Location permission is requested when you start; tracking runs while this page is open, and background tracking is not guaranteed.'}
            </div>
          </div>
        </div>

        {activeSession ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {activeSession.status === 'active' ? (
              <button type="button" className="btn btn-secondary" onClick={handlePauseSession} disabled={!isOnline}>
                <Pause size={15} /> Pause Tracking
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={handleResumeSession} disabled={!isOnline}>
                <Play size={15} /> Resume Tracking
              </button>
            )}
            <button type="button" className="btn btn-danger" onClick={handleEndSession} disabled={!isOnline}>
              <Square size={15} /> End Field Session
            </button>
          </div>
        ) : (
          <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>Start a survey from its assignment card below.</span>
        )}
      </div>

      {/* Offline Queue Status */}
      {pendingItems.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h2 className="card-title">Offline Sync Queue ({pendingItems.length})</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Survey</th>
                  <th>Queued At</th>
                  <th>Status</th>
                  <th>Error</th>
                </tr>
              </thead>
              <tbody>
                {pendingItems.map((item) => (
                  <tr key={item.client_submission_id}>
                    <td style={{ fontWeight: 500 }}>{item.surveyTitle}</td>
                    <td style={{ fontSize: 13 }}>{new Date(item.createdAt).toLocaleString()}</td>
                    <td>
                      <span className={`badge ${item.status === 'error' ? 'badge-danger' : 'badge-warning'}`}>
                        {item.status}
                      </span>
                    </td>
                    <td style={{ fontSize: 13, color: 'var(--danger)' }}>{item.errorMessage || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Active Survey Form or Assigned Surveys */}
      {selectedAssignment && activeSurvey ? (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 18 }}>{activeSurvey.title}</h2>
              <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
                {activeSurvey.description}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setSelectedAssignment(null);
                setActiveSurvey(null);
              }}
            >
              Back to Assignments
            </button>
          </div>

          <form onSubmit={handleSubmitResponse}>
            <div className="form-group">
              <label className="form-label" htmlFor="response-location-name">Location name</label>
              <input
                id="response-location-name"
                className="form-control"
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                maxLength={255}
                placeholder={selectedAssignment.assigned_area || 'e.g. village, ward, site'}
                autoComplete="off"
              />
              <span className="settings-field-hint">Optional. If left blank, the assigned area is used. Location is shared with the Admin only during this active field session.</span>
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 16, fontSize: 14 }}>
              <input
                type="checkbox"
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
              />
              Submit as anonymous respondent
            </label>

            <SurveyFormRenderer
              questions={currentVersion?.questions || []}
              answers={answers}
              onChange={setAnswers}
              isOnline={isOnline}
            />

            <div role="status" style={{ margin: '8px 0 14px', color: 'var(--text-muted)', fontSize: 13 }}>
              Completed {completedQuestions} / {surveyQuestions.length} questions. Answer or skip each question to submit.
            </div>
            <button type="submit" className="btn btn-primary" disabled={submitting || !allQuestionsComplete || activeSession?.status !== 'active'}>
              {submitting ? 'Submitting...' : isOnline ? 'Submit Field Response' : 'Save Offline to Queue'}
            </button>
          </form>
        </div>
      ) : (
        <div className="card">
          <h2 className="card-title">My Assigned Surveys</h2>
          <p className="page-subtitle" style={{ marginTop: -8, marginBottom: 16 }}>
            Start an assignment to open its questions. GPS must be enabled to start and submit a response.
          </p>
          {loading ? (
            <div>Loading assigned surveys...</div>
          ) : assignments.length === 0 ? (
            <div className="empty-state">No surveys assigned to you yet.</div>
          ) : (
            <div className="stats-grid" style={{ marginBottom: 0 }}>
              {assignments.map((a) => (
                <div key={a.id} className="card" style={{ boxShadow: 'none' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
                    <span className="badge badge-info">{a.priority}</span>
                    <span className="badge badge-neutral">{a.status.replace('_', ' ')}</span>
                  </div>
                  <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>{a.survey_title}</h3>
                  <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 12 }}>
                    <div className="assignment-progress-copy">
                      <strong>{a.collected_responses} of {a.target_responses} responses</strong>
                      <span className={a.target_reached ? 'assignment-target-reached' : ''}>
                        {a.target_reached ? 'Target reached' : `${a.remaining_responses} remaining`}
                      </span>
                    </div>
                    <div
                      className="assignment-progress-track"
                      role="progressbar"
                      aria-label={`${a.survey_title} response target`}
                      aria-valuemin={0}
                      aria-valuemax={a.target_responses}
                      aria-valuenow={Math.min(a.collected_responses, a.target_responses)}
                    >
                      <span style={{ width: `${Math.min(100, (a.collected_responses / a.target_responses) * 100)}%` }} />
                    </div>
                    {a.due_date ? ` • Due ${new Date(a.due_date).toLocaleDateString()}` : ''}
                    {a.assigned_area ? <div style={{ marginTop: 8 }}><strong>Area:</strong> {a.assigned_area}</div> : null}
                    {a.instructions ? <div style={{ marginTop: 5 }}><strong>Instructions:</strong> {a.instructions}</div> : null}
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ width: '100%' }}
                    onClick={() => activeSession?.assignment_id === a.id ? openAssignmentForm(a) : handleStartSession(a)}
                    disabled={Boolean(activeSession && activeSession.assignment_id !== a.id)}
                  >
                    {activeSession?.assignment_id === a.id ? 'Continue Assignment' : 'Start Assignment'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
