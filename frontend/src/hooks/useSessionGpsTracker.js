import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../services/api';

function distanceMeters(a, b) {
  const radius = 6371000;
  const toRadians = (value) => (value * Math.PI) / 180;
  const dLat = toRadians(b.latitude - a.latitude);
  const dLon = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);
  const value = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return radius * 2 * Math.asin(Math.sqrt(Math.min(1, value)));
}

/**
 * Tracks only a backend-restored active field session. GPS runs while this page is
 * open; browsers may suspend location updates when the page is backgrounded/locked.
 */
export function useSessionGpsTracker(activeSession) {
  const [trackingState, setTrackingState] = useState('idle');
  const [lastCoords, setLastCoords] = useState(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [retryCount, setRetryCount] = useState(0);
  const pendingRef = useRef([]);
  const flushingRef = useRef(false);

  const flushPendingPoints = useCallback(async () => {
    if (!navigator.onLine || flushingRef.current) return pendingRef.current.length === 0;
    flushingRef.current = true;
    try {
      while (pendingRef.current.length && navigator.onLine) {
        const point = pendingRef.current[0];
        try {
          await api.post('/tracking/location', point);
          pendingRef.current.shift();
          setPendingCount(pendingRef.current.length);
        } catch (error) {
          if (error.response && error.response.status >= 400 && error.response.status < 500 && error.response.status !== 429) {
            pendingRef.current.shift();
            setPendingCount(pendingRef.current.length);
            continue;
          }
          setTrackingState('network_interrupted');
          return false;
        }
      }
      return pendingRef.current.length === 0;
    } finally {
      flushingRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!activeSession?.id) {
      setTrackingState('idle');
      setLastCoords(null);
      pendingRef.current = [];
      setPendingCount(0);
      return undefined;
    }

    if (activeSession.status === 'paused') {
      setTrackingState('paused');
      return undefined;
    }
    if (activeSession.status !== 'active') {
      setTrackingState('idle');
      return undefined;
    }
    if (!navigator.geolocation) {
      setTrackingState('unsupported');
      return undefined;
    }

    let isCurrent = true;
    let watchId;
    const initialPoint = activeSession.start_latitude != null && activeSession.start_longitude != null
      ? {
          latitude: activeSession.start_latitude,
          longitude: activeSession.start_longitude,
          timestamp: new Date(activeSession.started_at).getTime(),
        }
      : null;
    const lastSent = { current: initialPoint };
    const mapError = (error) => {
      if (!isCurrent) return;
      if (error.code === 1) setTrackingState('permission_denied');
      else if (error.code === 3) setTrackingState('location_timeout');
      else setTrackingState('location_unavailable');
    };

    setTrackingState('waiting_for_gps');
    try {
      watchId = navigator.geolocation.watchPosition(
        (position) => {
          if (!isCurrent) return;
          const coords = {
            field_session_id: activeSession.id,
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy_meters: position.coords.accuracy,
            speed: position.coords.speed,
            heading: position.coords.heading,
            timestamp: position.timestamp || Date.now(),
          };
          setLastCoords(coords);
          if (!Number.isFinite(coords.accuracy_meters) || coords.accuracy_meters > 100) {
            setTrackingState('low_accuracy');
            return;
          }
          setTrackingState(document.visibilityState !== 'visible'
            ? 'background_limited'
            : (navigator.onLine ? 'tracking' : 'offline'));

          const previous = lastSent.current;
          const elapsed = previous ? coords.timestamp - previous.timestamp : Infinity;
          const moved = previous ? distanceMeters(previous, coords) : Infinity;
          const enoughMovement = moved >= 5 && elapsed >= 5000;
          const heartbeat = elapsed >= 10000;
          if (!previous || enoughMovement || heartbeat) {
            pendingRef.current.push({
              field_session_id: activeSession.id,
              latitude: coords.latitude,
              longitude: coords.longitude,
              accuracy_meters: coords.accuracy_meters,
              speed: coords.speed,
              heading: coords.heading,
              captured_at: new Date(coords.timestamp).toISOString(),
            });
            // Keep a bounded transient retry queue; the backend remains the route source of truth.
            if (pendingRef.current.length > 1000) pendingRef.current.shift();
            lastSent.current = { latitude: coords.latitude, longitude: coords.longitude, timestamp: coords.timestamp };
            setPendingCount(pendingRef.current.length);
            void flushPendingPoints();
          }
        },
        mapError,
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
      );
    } catch (error) {
      mapError(error);
    }

    const flushTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void flushPendingPoints();
    }, 5000);
    const onOnline = () => {
      if (isCurrent) {
        setTrackingState('tracking');
        void flushPendingPoints();
      }
    };
    const onOffline = () => isCurrent && setTrackingState('offline');
    const onVisibilityChange = () => {
      if (!isCurrent) return;
      if (document.visibilityState === 'hidden') setTrackingState('background_limited');
      else if (navigator.onLine && lastCoords) setTrackingState('tracking');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      isCurrent = false;
      if (watchId != null) navigator.geolocation.clearWatch(watchId);
      window.clearInterval(flushTimer);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [activeSession?.id, activeSession?.status, activeSession?.start_latitude, activeSession?.start_longitude, activeSession?.started_at, retryCount, flushPendingPoints]);

  return {
    trackingState,
    lastCoords,
    pendingCount,
    flushPendingPoints,
    retryTracking: () => setRetryCount((count) => count + 1),
  };
}
