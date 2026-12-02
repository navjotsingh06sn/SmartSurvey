import { useEffect, useRef, useState } from 'react';
import api from '../services/api';

function buildWsUrl() {
  const token = localStorage.getItem('access_token') || '';
  const apiBase = import.meta.env.VITE_API_BASE_URL || `${window.location.origin}/api/v1`;
  const wsBase = apiBase.replace(/^http/, 'ws');
  return `${wsBase}/ws/live-tracking?token=${encodeURIComponent(token)}`;
}

/**
 * Tracks surveyor GPS ONLY while `activeSession` is non-null.
 * Automatically stops `watchPosition` and closes WebSocket when the session ends.
 */
export function useSessionGpsTracker(activeSession) {
  const [trackingState, setTrackingState] = useState('idle'); // idle | tracking | permission_denied | unsupported
  const [lastCoords, setLastCoords] = useState(null);
  const [retryCount, setRetryCount] = useState(0);
  const wsRef = useRef(null);

  useEffect(() => {
    if (!activeSession?.id) {
      setTrackingState('idle');
      return undefined;
    }

    if (!navigator.geolocation) {
      setTrackingState('unsupported');
      return undefined;
    }

    const ws = new WebSocket(buildWsUrl());
    wsRef.current = ws;

    const watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        setTrackingState('tracking');
        const payload = {
          field_session_id: activeSession.id,
          recorded_at: Date.now(),
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy_meters: pos.coords.accuracy,
          speed: pos.coords.speed,
          heading: pos.coords.heading,
        };
        setLastCoords(payload);

        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'location_update', ...payload }));
        } else if (navigator.onLine) {
          try {
            await api.post('/tracking/location', payload);
          } catch {
            // Ignore transient network errors during field movement
          }
        }
      },
      (error) => {
        if (error.code === 1) setTrackingState('permission_denied');
        else if (error.code === 2) setTrackingState('location_unavailable');
        else if (error.code === 3) setTrackingState('location_timeout');
        else setTrackingState('location_unavailable');
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
      ws.close();
      wsRef.current = null;
      setTrackingState('idle');
    };
  }, [activeSession?.id, retryCount]);

  return { trackingState, lastCoords, retryTracking: () => setRetryCount((count) => count + 1) };
}
