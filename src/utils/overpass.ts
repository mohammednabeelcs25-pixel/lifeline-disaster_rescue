import { haversineKm, type GpsCoords } from './gps';

export interface RealRescuePlace {
  id: string;
  name: string;
  category: 'hospital' | 'police' | 'fire_station' | 'shelter';
  emoji: string;
  priorityTier: 1 | 2 | 3;
  priorityBadge: string;
  gps: GpsCoords;
  distanceKm: number;
  etaMinutes: number;
}

const CACHE_PREFIX = 'lifeline_overpass_v1_';

function cacheKey(coords: GpsCoords): string {
  return `${CACHE_PREFIX}${coords.lat.toFixed(2)}_${coords.lng.toFixed(2)}`;
}

export function loadCachedRealPlaces(coords: GpsCoords): RealRescuePlace[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(cacheKey(coords));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RealRescuePlace[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Fetches real nearby hospitals, police stations, fire brigades, and shelters
 * from OpenStreetMap Overpass API within 8km, and caches results for offline use.
 */
export async function fetchRealRescuePlaces(coords: GpsCoords): Promise<{
  places: RealRescuePlace[];
  fromCache: boolean;
}> {
  const cached = loadCachedRealPlaces(coords);
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { places: cached, fromCache: true };
  }

  const query = `
    [out:json][timeout:10];
    (
      node["amenity"~"hospital|clinic|police|fire_station|shelter"](around:8000,${coords.lat},${coords.lng});
      way["amenity"~"hospital|police|fire_station"](around:8000,${coords.lat},${coords.lng});
    );
    out center 25;
  `;

  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: `data=${encodeURIComponent(query)}`,
    });
    if (!res.ok) throw new Error(`Overpass HTTP ${res.status}`);
    const data = (await res.json()) as {
      elements?: Array<{
        id: number;
        lat?: number;
        lon?: number;
        center?: { lat: number; lon: number };
        tags?: { name?: string; amenity?: string };
      }>;
    };

    const seen = new Set<string>();
    const places: RealRescuePlace[] = [];

    for (const el of data.elements ?? []) {
      const lat = el.lat ?? el.center?.lat;
      const lng = el.lon ?? el.center?.lon;
      const amenity = el.tags?.amenity;
      if (lat === undefined || lng === undefined || !amenity) continue;

      const name =
        el.tags?.name ||
        (amenity === 'hospital' || amenity === 'clinic'
          ? 'Local Hospital / Clinic'
          : amenity === 'police'
            ? 'Local Police Station'
            : amenity === 'fire_station'
              ? 'Local Fire Station'
              : 'Emergency Shelter');

      const key = `${amenity}:${name}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const gps = { lat: Number(lat.toFixed(5)), lng: Number(lng.toFixed(5)) };
      const dist = Number(haversineKm(coords, gps).toFixed(1));
      const etaMinutes = Math.max(2, Math.round((dist / 30) * 60));

      const category: RealRescuePlace['category'] =
        amenity === 'hospital' || amenity === 'clinic'
          ? 'hospital'
          : amenity === 'police'
            ? 'police'
            : amenity === 'fire_station'
              ? 'fire_station'
              : 'shelter';

      const meta =
        category === 'hospital'
          ? { emoji: '🏥', tier: 1 as const, badge: 'P0 Medical' }
          : category === 'police'
            ? { emoji: '🚓', tier: 2 as const, badge: 'P1 Police' }
            : category === 'fire_station'
              ? { emoji: '🚒', tier: 2 as const, badge: 'P1 Fire Brigade' }
              : { emoji: '🏠', tier: 3 as const, badge: 'P2 Shelter' };

      places.push({
        id: `OSM-${el.id}`,
        name,
        category,
        emoji: meta.emoji,
        priorityTier: meta.tier,
        priorityBadge: meta.badge,
        gps,
        distanceKm: dist,
        etaMinutes,
      });
    }

    places.sort((a, b) => a.priorityTier - b.priorityTier || a.distanceKm - b.distanceKm);
    const trimmed = places.slice(0, 15);

    try {
      if (typeof localStorage !== 'undefined' && trimmed.length > 0) {
        localStorage.setItem(cacheKey(coords), JSON.stringify(trimmed));
      }
    } catch {
      // Ignore storage quota errors
    }

    return { places: trimmed.length > 0 ? trimmed : cached, fromCache: false };
  } catch {
    return { places: cached, fromCache: true };
  }
}
