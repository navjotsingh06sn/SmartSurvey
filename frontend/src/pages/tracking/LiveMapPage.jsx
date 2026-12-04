import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin, Navigation, Radio } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';

function buildWsUrl() {
  const token = localStorage.getItem('access_token') || '';
  const apiBase = import.meta.env.VITE_API_BASE_URL || `${window.location.origin}/api/v1`;
  return `${apiBase.replace(/^http/, 'ws')}/ws/live-tracking?token=${encodeURIComponent(token)}`;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function formatDistance(meters = 0) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(2)} km` : `${Math.round(meters)} m`;
}

export default function LiveMapPage() {
  const { user } = useAuth();
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markersLayerRef = useRef(null);
  const visitsLayerRef = useRef(null);
  const pathLayerRef = useRef(null);
  const selectedSessionRef = useRef(null);

  const [locations, setLocations] = useState([]);
  const [visits, setVisits] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [selectedSessionId, setSelectedSessionId] = useState(null);
  const [selectedRoute, setSelectedRoute] = useState([]);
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
    const refresh = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const [locRes, sessionRes] = await Promise.all([
          api.get('/tracking/live'),
          api.get('/field-sessions'),
        ]);
        setLocations(locRes.data);
        setSessions(sessionRes.data);
      } catch (err) {
        setError(err.response?.data?.detail || 'Failed to refresh tracking data.');
      }
    };
    const timer = window.setInterval(refresh, 15000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [user?.role]);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return undefined;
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
      markersLayerRef.current = null;
      visitsLayerRef.current = null;
      pathLayerRef.current = null;
    };
  }, []);

  // The map socket reconnects with backoff; REST refresh remains the recovery path.
  useEffect(() => {
    if (user?.role !== 'admin') return undefined;
    let stopped = false;
    let socket;
    let reconnectTimer;
    let backoffMs = 1000;
    const connect = () => {
      if (stopped) return;
      socket = new WebSocket(buildWsUrl());
      socket.onopen = () => {
        if (!stopped) {
          setWsConnected(true);
          backoffMs = 1000;
        }
      };
      socket.onclose = () => {
        setWsConnected(false);
        if (!stopped) {
          reconnectTimer = window.setTimeout(connect, backoffMs);
          backoffMs = Math.min(backoffMs * 2, 30000);
        }
      };
      socket.onerror = () => socket?.close();
      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'location_update') {
            setLocations((prev) => {
              const idx = prev.findIndex((item) => item.surveyor_id === msg.surveyor_id);
              if (idx >= 0) {
                const copy = [...prev];
                copy[idx] = { ...copy[idx], ...msg };
                return copy;
              }
              return [msg, ...prev];
            });
            if (msg.accepted && selectedSessionRef.current === msg.field_session_id) {
              setSelectedRoute((prev) => [...prev, {
                id: `${msg.field_session_id}-${msg.recorded_at}`,
                field_session_id: msg.field_session_id,
                latitude: msg.latitude,
                longitude: msg.longitude,
                accuracy_meters: msg.accuracy_meters,
                recorded_at: msg.recorded_at,
              }]);
            }
            if (msg.total_distance_meters != null) {
              setSessions((prev) => prev.map((session) => session.id === msg.field_session_id
                ? { ...session, total_distance_meters: msg.total_distance_meters }
                : session));
            }
          } else if (['session_paused', 'session_resumed', 'session_ended'].includes(msg.type)) {
            const nextStatus = msg.type === 'session_paused' ? 'paused' : msg.type === 'session_resumed' ? 'active' : 'completed';
            setSessions((prev) => prev.map((session) => session.id === msg.field_session_id
              ? { ...session, status: nextStatus, ended_at: msg.ended_at || session.ended_at }
              : session));
            if (msg.type !== 'session_resumed') {
              setLocations((prev) => prev.map((item) => item.field_session_id === msg.field_session_id
                ? { ...item, is_tracking: false }
                : item));
            }
          }
        } catch {
          // Ignore malformed messages and recover on the next REST refresh.
        }
      };
    };
    connect();
    return () => {
      stopped = true;
      window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [user?.role]);

  useEffect(() => {
    if (!mapRef.current || !markersLayerRef.current || !visitsLayerRef.current) return;
    markersLayerRef.current.clearLayers();
    visitsLayerRef.current.clearLayers();
    const bounds = [];

    locations.forEach((loc) => {
      const color = loc.is_tracking ? '#16865b' : '#718096';
      const marker = L.circleMarker([loc.latitude, loc.longitude], {
        radius: 9, color, fillColor: color, fillOpacity: 0.85, weight: 2,
      });
      marker.bindPopup(
        `<strong>${escapeHtml(loc.surveyor_name)}</strong><br/>Status: ${loc.is_tracking ? 'Live' : 'Last known'}<br/>Accuracy: ${loc.accuracy_meters == null ? '—' : `±${Math.round(loc.accuracy_meters)} m`}<br/>Updated: ${new Date(loc.recorded_at).toLocaleString()}`
      );
      marker.addTo(markersLayerRef.current);
      bounds.push([loc.latitude, loc.longitude]);
    });

    visits.forEach((visit) => {
      if (visit.latitude == null || visit.longitude == null) return;
      L.circleMarker([visit.latitude, visit.longitude], {
        radius: 5, color: '#153A52', fillColor: '#91C9E6', fillOpacity: 0.85, weight: 1.5,
      }).bindPopup(
        `<strong>Field visit</strong><br/>Surveyor: ${escapeHtml(visit.surveyor_name || 'Surveyor')}<br/>${new Date(visit.visited_at).toLocaleString()}`
      ).addTo(visitsLayerRef.current);
      bounds.push([visit.latitude, visit.longitude]);
    });

    if (bounds.length && !selectedSessionId) mapRef.current.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
  }, [locations, visits, selectedSessionId]);

  useEffect(() => {
    if (!mapRef.current || !pathLayerRef.current) return;
    pathLayerRef.current.clearLayers();
    const session = sessions.find((item) => item.id === selectedSessionId);
    if (!session) return;

    const route = selectedRoute.map((point) => [point.latitude, point.longitude]);
    const routeBounds = [...route];
    if (route.length > 1) L.polyline(route, { color: '#1976a2', weight: 5, opacity: 0.9 }).addTo(pathLayerRef.current);

    if (session.start_latitude != null && session.start_longitude != null) {
      const start = [session.start_latitude, session.start_longitude];
      routeBounds.push(start);
      L.circleMarker(start, { radius: 8, color: '#16865b', fillColor: '#16865b', fillOpacity: 1, weight: 2 })
        .bindPopup('Survey start')
        .addTo(pathLayerRef.current);
    }
    const lastRoutePoint = selectedRoute[selectedRoute.length - 1];
    const endLatitude = session.end_latitude ?? lastRoutePoint?.latitude;
    const endLongitude = session.end_longitude ?? lastRoutePoint?.longitude;
    if (endLatitude != null && endLongitude != null) {
      const end = [endLatitude, endLongitude];
      routeBounds.push(end);
      L.circleMarker(end, { radius: 8, color: '#d84747', fillColor: '#d84747', fillOpacity: 1, weight: 2 })
        .bindPopup(session.status === 'completed' ? 'Survey end' : 'Latest GPS fix')
        .addTo(pathLayerRef.current);
    }
    if (routeBounds.length) mapRef.current.fitBounds(routeBounds, { padding: [40, 40], maxZoom: 17 });
  }, [selectedSessionId, selectedRoute, sessions]);

  const handleShowPath = async (sessionId) => {
    if (!sessionId) return;
    selectedSessionRef.current = sessionId;
    setSelectedSessionId(sessionId);
    setSelectedRoute([]);
    setError('');
    try {
      const { data } = await api.get(`/tracking/history/${sessionId}`);
      setSelectedRoute(data);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load route history.');
    }
  };

  const activeCount = sessions.filter((session) => session.status === 'active').length;
  const pausedCount = sessions.filter((session) => session.status === 'paused').length;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Live Field Map</h1>
          <p className="page-subtitle">Live surveyor GPS, saved movement routes, and completed field session history</p>
        </div>
        <span className={`badge ${wsConnected ? 'badge-success' : 'badge-warning'}`}>
          <Radio size={13} style={{ marginRight: 5 }} />
          {wsConnected ? 'Live updates connected' : 'Reconnecting to live updates…'}
        </span>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      <div className="alert alert-info" role="status" style={{ marginBottom: 16 }}>
        Routes are recorded from browser GPS points on the OpenStreetMap road map. GPS can drift from the road; route recording requires the surveyor page to stay open, and background tracking is not guaranteed.
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 20 }}>
        <div ref={mapContainerRef} style={{ width: '100%', height: 'clamp(320px, 55vh, 560px)' }} />
      </div>

      {user?.role === 'admin' && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h2 className="card-title">Survey Sessions · {activeCount} active · {pausedCount} paused</h2>
          {sessions.length === 0 ? (
            <div className="empty-state">No survey sessions have been recorded yet.</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Surveyor</th><th>Survey / Assignment</th><th>Status</th><th>Started</th>
                    <th>Duration</th><th>Distance</th><th>Start → End</th><th>Route</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((session) => {
                    const location = locations.find((item) => item.field_session_id === session.id);
                    const ageMs = location ? Date.now() - new Date(location.recorded_at).getTime() : Infinity;
                    const isLive = session.status === 'active' && Boolean(location?.is_tracking) && ageMs <= 120000;
                    const statusLabel = session.status === 'active'
                      ? (isLive ? 'Live GPS' : location ? `GPS last seen ${new Date(location.recorded_at).toLocaleTimeString()}` : 'Waiting for GPS')
                      : session.status;
                    return (
                      <tr key={session.id}>
                        <td style={{ fontWeight: 600 }}>{session.surveyor_name || 'Surveyor'}</td>
                        <td>
                          <div>{session.assignment_title || 'Assigned survey'}</div>
                          {session.assigned_area && <div style={{ color: 'var(--text-muted)', fontSize: 12 }}>{session.assigned_area}</div>}
                        </td>
                        <td><span className={`badge ${isLive ? 'badge-success' : session.status === 'completed' ? 'badge-neutral' : 'badge-warning'}`}>{statusLabel}</span></td>
                        <td>{new Date(session.started_at).toLocaleString()}</td>
                        <td>{Math.floor(session.duration_seconds / 60)} min</td>
                        <td>{formatDistance(session.total_distance_meters)}</td>
                        <td style={{ fontSize: 12 }}>
                          {session.start_latitude != null ? `${session.start_latitude.toFixed(4)}, ${session.start_longitude.toFixed(4)}` : '—'}
                          <br />→ {session.end_latitude != null ? `${session.end_latitude.toFixed(4)}, ${session.end_longitude.toFixed(4)}` : session.status === 'completed' ? 'Not captured' : 'In progress'}
                        </td>
                        <td>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleShowPath(session.id)}>
                            <Navigation size={13} /> View route
                          </button>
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
        <h2 className="card-title">Latest Surveyor Locations ({locations.length})</h2>
        {locations.length === 0 ? (
          <div className="empty-state">No surveyor GPS locations have been received yet.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Surveyor</th><th>Status</th><th>Coordinates</th><th>Accuracy</th><th>Last Ping</th><th>Route</th></tr></thead>
              <tbody>
                {locations.map((loc) => (
                  <tr key={loc.surveyor_id}>
                    <td><div style={{ fontWeight: 600 }}>{loc.surveyor_name}</div><div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{loc.surveyor_email}</div></td>
                    <td><span className={`badge ${loc.is_tracking ? 'badge-success' : 'badge-neutral'}`}>{loc.is_tracking ? 'Live session' : 'Last known location'}</span></td>
                    <td style={{ fontSize: 13 }}><MapPin size={13} style={{ marginRight: 4, verticalAlign: 'middle' }} />{loc.latitude.toFixed(5)}, {loc.longitude.toFixed(5)}</td>
                    <td>{loc.accuracy_meters == null ? '—' : `±${Math.round(loc.accuracy_meters)} m`}</td>
                    <td style={{ fontSize: 13, color: 'var(--text-muted)' }}>{new Date(loc.recorded_at).toLocaleString()}</td>
                    <td>{loc.field_session_id && <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleShowPath(loc.field_session_id)}><Navigation size={13} /> View route</button>}</td>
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
