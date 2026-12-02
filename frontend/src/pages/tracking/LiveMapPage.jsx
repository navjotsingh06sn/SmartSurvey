import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Navigation, Radio } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';

function buildWsUrl() {
  const token = localStorage.getItem('access_token') || '';
  const apiBase = import.meta.env.VITE_API_BASE_URL || `${window.location.origin}/api/v1`;
  const wsBase = apiBase.replace(/^http/, 'ws');
  return `${wsBase}/ws/live-tracking?token=${encodeURIComponent(token)}`;
}

export default function LiveMapPage() {
  const { user } = useAuth();
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markersLayerRef = useRef(null);
  const visitsLayerRef = useRef(null);
  const pathLayerRef = useRef(null);

  const [locations, setLocations] = useState([]);
  const [visits, setVisits] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [selectedSessionId, setSelectedSessionId] = useState(null);
  const [error, setError] = useState('');

  const loadInitial = useCallback(async () => {
    setError('');
    try {
      const [locRes, visitRes, sessionRes] = await Promise.all([
        api.get('/tracking/live'),
        api.get('/tracking/visits'),
        api.get('/field-sessions'),
      ]);
      setLocations(locRes.data);
      setVisits(visitRes.data);
      setSessions(sessionRes.data);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load live tracking data.');
    }
  }, []);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    if (user?.role !== 'admin') return undefined;

    const refreshSessions = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const { data } = await api.get('/field-sessions');
        setSessions(data);
      } catch (err) {
        setError(err.response?.data?.detail || 'Failed to refresh field sessions.');
      }
    };
    const timer = window.setInterval(refreshSessions, 15000);
    return () => window.clearInterval(timer);
  }, [user?.role]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current).setView([20.5937, 78.9629], 5);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    visitsLayerRef.current = L.layerGroup().addTo(map);
    pathLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Connect WebSocket for real-time surveyor updates
  useEffect(() => {
    const ws = new WebSocket(buildWsUrl());
    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);
    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'location_update') {
          setLocations((prev) => {
            const idx = prev.findIndex((item) => item.surveyor_id === msg.surveyor_id);
            if (idx >= 0) {
              const copy = [...prev];
              copy[idx] = msg;
              return copy;
            }
            return [msg, ...prev];
          });
        } else if (msg.type === 'session_ended') {
          setSessions((prev) =>
            prev.map((session) =>
              session.id === msg.field_session_id
                ? { ...session, status: 'completed', ended_at: new Date().toISOString() }
                : session
            )
          );
          setLocations((prev) =>
            prev.map((item) =>
              item.surveyor_id === msg.surveyor_id ? { ...item, is_tracking: false } : item
            )
          );
        }
      } catch {
        // Ignore malformed messages
      }
    };
    return () => ws.close();
  }, []);

  // Render surveyor markers & field visits onto Leaflet layers
  useEffect(() => {
    if (!mapRef.current || !markersLayerRef.current || !visitsLayerRef.current) return;

    markersLayerRef.current.clearLayers();
    visitsLayerRef.current.clearLayers();

    const bounds = [];

    locations.forEach((loc) => {
      const color = loc.is_tracking ? '#2F6F92' : '#6C8290';
      const marker = L.circleMarker([loc.latitude, loc.longitude], {
        radius: 9,
        color,
        fillColor: color,
        fillOpacity: 0.85,
        weight: 2,
      });
      marker.bindPopup(
        `<strong>${loc.surveyor_name}</strong><br/>Status: ${
          loc.is_tracking ? 'Active Session' : 'Ended'
        }<br/>Updated: ${new Date(loc.recorded_at).toLocaleTimeString()}`
      );
      marker.addTo(markersLayerRef.current);
      bounds.push([loc.latitude, loc.longitude]);
    });

    visits.forEach((v) => {
      if (v.latitude == null || v.longitude == null) return;
      const marker = L.circleMarker([v.latitude, v.longitude], {
        radius: 5,
        color: '#153A52',
        fillColor: '#91C9E6',
        fillOpacity: 0.85,
        weight: 1.5,
      });
      marker.bindPopup(
        `<strong>Field Visit</strong><br/>Surveyor: ${v.surveyor_name || 'Surveyor'}<br/>${new Date(
          v.visited_at
        ).toLocaleString()}`
      );
      marker.addTo(visitsLayerRef.current);
      bounds.push([v.latitude, v.longitude]);
    });

    if (bounds.length > 0 && !selectedSessionId) {
      mapRef.current.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
    }
  }, [locations, visits, selectedSessionId]);

  const handleShowPath = async (sessionId) => {
    if (!sessionId || !pathLayerRef.current || !mapRef.current) return;
    setSelectedSessionId(sessionId);
    pathLayerRef.current.clearLayers();
    try {
      const { data } = await api.get(`/tracking/history/${sessionId}`);
      if (data.length > 0) {
        const latlngs = data.map((p) => [p.latitude, p.longitude]);
        const polyline = L.polyline(latlngs, { color: '#2F6F92', weight: 4 });
        polyline.addTo(pathLayerRef.current);
        mapRef.current.fitBounds(polyline.getBounds(), { padding: [40, 40] });
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load location history.');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Live Field Map</h1>
          <p className="page-subtitle">Real-time surveyor positions, field visits, and session movement history</p>
        </div>
        <span className={`badge ${wsConnected ? 'badge-success' : 'badge-warning'}`}>
          <Radio size={13} style={{ marginRight: 5 }} />
          {wsConnected ? 'WebSocket Live' : 'Connecting...'}
        </span>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 20 }}>
        <div ref={mapContainerRef} style={{ width: '100%', height: 430 }} />
      </div>

      {user?.role === 'admin' && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h2 className="card-title">
            Active Field Sessions ({sessions.filter((session) => session.status === 'active').length})
          </h2>
          {sessions.filter((session) => session.status === 'active').length === 0 ? (
            <div className="empty-state">No active surveyor sessions right now.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Surveyor</th>
                    <th>Assignment</th>
                    <th>Started</th>
                    <th>GPS status</th>
                    <th>Latest location</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions
                    .filter((session) => session.status === 'active')
                    .map((session) => {
                      const location = locations.find(
                        (item) => item.surveyor_id === session.surveyor_id && item.field_session_id === session.id
                      );
                      const ageMs = location ? Date.now() - new Date(location.recorded_at).getTime() : Infinity;
                      const isFresh = Boolean(location?.is_tracking) && ageMs <= 120000;
                      const gpsStatus = !location
                        ? 'Waiting for GPS permission/location'
                        : isFresh
                          ? 'Live'
                          : `Last ping ${new Date(location.recorded_at).toLocaleTimeString()}`;

                      return (
                        <tr key={session.id}>
                          <td style={{ fontWeight: 600 }}>{session.surveyor_name || 'Surveyor'}</td>
                          <td>{session.assignment_title || '—'}{session.assigned_area ? <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>{session.assigned_area}</div> : null}</td>
                          <td>{new Date(session.started_at).toLocaleString()}</td>
                          <td>
                            <span className={`badge ${isFresh ? 'badge-success' : 'badge-warning'}`}>
                              {gpsStatus}
                            </span>
                          </td>
                          <td style={{ fontSize: 13 }}>
                            {location
                              ? `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`
                              : 'No coordinates received yet'}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="card">
        <h2 className="card-title">Tracked Surveyors ({locations.length})</h2>
        {locations.length === 0 ? (
          <div className="empty-state">
            No surveyor GPS locations recorded yet. Surveyors appear here once they start an active field session.
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Surveyor</th>
                  <th>Status</th>
                  <th>Coordinates</th>
                  <th>Last Ping</th>
                  <th style={{ textAlign: 'right' }}>Path</th>
                </tr>
              </thead>
              <tbody>
                {locations.map((loc) => (
                  <tr key={loc.surveyor_id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{loc.surveyor_name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{loc.surveyor_email}</div>
                    </td>
                    <td>
                      <span className={`badge ${loc.is_tracking ? 'badge-success' : 'badge-neutral'}`}>
                        {loc.is_tracking ? 'Active Session' : 'Session Ended'}
                      </span>
                    </td>
                    <td style={{ fontSize: 13 }}>
                      <MapPin size={13} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                      {loc.latitude.toFixed(5)}, {loc.longitude.toFixed(5)}
                    </td>
                    <td style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                      {new Date(loc.recorded_at).toLocaleString()}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {loc.field_session_id && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleShowPath(loc.field_session_id)}
                        >
                          <Navigation size={13} /> View Path
                        </button>
                      )}
                    </td>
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
