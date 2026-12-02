import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import api from '../../services/api';

export default function ResponsesPage() {
  const [surveys, setSurveys] = useState([]);
  const [surveyId, setSurveyId] = useState('');
  const [responses, setResponses] = useState([]);
  const [error, setError] = useState('');
  const mapRef = useRef(null);
  const mapObj = useRef(null);
  const markers = useMemo(() => responses.filter((r) => r.latitude != null && r.longitude != null), [responses]);

  useEffect(() => { api.get('/surveys').then(({ data }) => { setSurveys(data); if (data[0]) setSurveyId(data[0].id); }).catch(() => setError('Could not load surveys.')); }, []);
  useEffect(() => {
    if (!surveyId) return;
    setError('');
    api.get(`/responses/survey/${surveyId}`).then(({ data }) => setResponses(data)).catch((err) => setError(err.response?.data?.detail || 'Could not load responses.'));
  }, [surveyId]);
  useEffect(() => {
    if (!mapRef.current) return undefined;
    if (!mapObj.current) {
      mapObj.current = L.map(mapRef.current).setView([20, 0], 2);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap contributors' }).addTo(mapObj.current);
    }
    const map = mapObj.current;
    map.eachLayer((layer) => { if (layer instanceof L.Marker) map.removeLayer(layer); });
    const points = markers.map((r) => {
      const marker = L.marker([r.latitude, r.longitude]).addTo(map);
      marker.bindPopup(`${r.surveyor_name || r.surveyor_email || 'Surveyor'} · ${new Date(r.submitted_at).toLocaleString()}`);
      return [r.latitude, r.longitude];
    });
    if (points.length) map.fitBounds(points, { padding: [24, 24], maxZoom: 13 });
    return undefined;
  }, [markers]);
  useEffect(() => () => { mapObj.current?.remove(); mapObj.current = null; }, []);

  return <div>
    <div className="page-header"><div><h1 className="page-title">Response Review</h1><p className="page-subtitle">Review surveyor answers, skipped questions, submission times, and GPS locations.</p></div>
      <select className="form-control" style={{ maxWidth: 320 }} value={surveyId} onChange={(e) => setSurveyId(e.target.value)}><option value="">Select survey</option>{surveys.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select>
    </div>
    {error && <div className="alert alert-error">{error}</div>}
    {markers.length > 0 && <div className="card" style={{ marginBottom: 18 }}><h2 className="card-title">Submission Locations</h2><div ref={mapRef} style={{ height: 360, borderRadius: 10, zIndex: 0 }} /></div>}
    <div className="card"><h2 className="card-title">Submitted Responses ({responses.length})</h2>
      {!responses.length ? <div className="empty-state">No responses for this survey yet.</div> : responses.map((r) => <details key={r.id} style={{ padding: '14px 0', borderBottom: '1px solid var(--border-color)' }}>
        <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{r.surveyor_name || r.surveyor_email || 'Anonymous'} · {new Date(r.submitted_at).toLocaleString()} · {r.answers.filter((a) => a.is_skipped).length} skipped</summary>
        <div style={{ padding: '12px 4px' }}>{r.latitude != null && <p>GPS: {r.latitude.toFixed(6)}, {r.longitude.toFixed(6)}</p>}{r.answers.map((a) => <div key={a.question_id} style={{ marginBottom: 10 }}><strong>{a.question_order + 1}. {a.question_text}</strong><div style={{ color: a.is_skipped ? 'var(--text-muted)' : 'var(--text-color)' }}>{a.is_skipped ? 'Skipped' : a.answer_text ?? a.answer_number ?? (a.answer_boolean == null ? JSON.stringify(a.answer_json || '—') : a.answer_boolean ? 'Yes' : 'No')}</div></div>)}</div>
      </details>)}
    </div>
  </div>;
}
