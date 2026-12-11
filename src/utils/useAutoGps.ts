import { useCallback, useEffect, useState } from 'react';
import type { GpsCoords } from './gps';

const LAST_GPS_KEY = 'lifeline_last_gps_v1';

function readCachedGps(): GpsCoords | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LAST_GPS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GpsCoords;
    return typeof parsed.lat === 'number' && typeof parsed.lng === 'number' ? parsed : null;
  } catch {
    return null;
  }
}

function saveCachedGps(coords: GpsCoords): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LAST_GPS_KEY, JSON.stringify(coords));
  } catch {
    // Ignore storage quota errors
  }
}

export function useAutoGps() {
  const [userGps, setUserGps] = useState<GpsCoords | null>(() => readCachedGps());
  const [gpsSource, setGpsSource] = useState<'live' | 'cached' | 'simulated'>(() =>
    readCachedGps() ? 'cached' : 'simulated'
  );
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const refreshGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('Device GPS not supported; using saved/area coordinates.');
      return;
    }
    setLocating(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords: GpsCoords = {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        };
        setUserGps(coords);
        setGpsSource('live');
        saveCachedGps(coords);
        setLocating(false);
      },
      (err) => {
        const cached = readCachedGps();
        if (cached) {
          setUserGps(cached);
          setGpsSource('cached');
        }
        setGpsError(err.message || 'GPS signal unavailable; using saved/area coordinates.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
  }, []);

  // Automatically detect current location on mount (works online & offline via GPS chip)
  useEffect(() => {
    refreshGps();
  }, [refreshGps]);

  const resetToSimulated = useCallback(() => {
    setUserGps(null);
    setGpsSource('simulated');
  }, []);

  return { userGps, gpsSource, locating, gpsError, refreshGps, resetToSimulated };
}
