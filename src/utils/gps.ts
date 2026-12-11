import type { NetworkNode, NodeKind } from '../types/network';
import { isNodeOperational } from '../engine/linkModel';

/**
 * Anchor origin (Coastal-Metro-Hill region: ~12.85°N to 13.45°N, ~74.80°E to 75.70°E)
 * 1000x650 canvas = 100 km x 65 km.
 */
const ORIGIN_LAT = 13.35;
const ORIGIN_LNG = 74.75;
const KM_PER_DEG_LAT = 110.574;
const KM_PER_DEG_LNG = 108.0;

export interface GpsCoords {
  lat: number;
  lng: number;
}

export function nodeToGps(node: Pick<NetworkNode, 'x' | 'y'>): GpsCoords {
  const kmEast = node.x / 10;
  const kmSouth = node.y / 10;
  const lat = Number((ORIGIN_LAT - kmSouth / KM_PER_DEG_LAT).toFixed(5));
  const lng = Number((ORIGIN_LNG + kmEast / KM_PER_DEG_LNG).toFixed(5));
  return { lat, lng };
}

export function haversineKm(a: GpsCoords, b: GpsCoords): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLng / 2);
  const h = s1 * s1 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * s2 * s2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatGps(coords: GpsCoords): string {
  const ns = coords.lat >= 0 ? 'N' : 'S';
  const ew = coords.lng >= 0 ? 'E' : 'W';
  return `${Math.abs(coords.lat).toFixed(4)}° ${ns}, ${Math.abs(coords.lng).toFixed(4)}° ${ew}`;
}

export function googleMapsEmbedUrl(coords: GpsCoords, zoom = 13): string {
  return `https://maps.google.com/maps?q=${coords.lat},${coords.lng}&z=${zoom}&output=embed`;
}

export function googleMapsOpenUrl(coords: GpsCoords): string {
  return `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`;
}

export function googleMapsDirectionsUrl(from: GpsCoords, to: GpsCoords): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lng}&destination=${to.lat},${to.lng}&travelmode=driving`;
}

export function googleMapsNearbySearchUrl(coords: GpsCoords, query: string): string {
  return `https://www.google.com/maps/search/${encodeURIComponent(query)}/@${coords.lat},${coords.lng},14z`;
}

export interface RescueServiceItem {
  node: NetworkNode;
  categoryLabel: string;
  emoji: string;
  priorityTier: 1 | 2 | 3 | 4;
  priorityBadge: string;
  gps: GpsCoords;
  distanceKm: number;
  etaMinutes: number;
  operational: boolean;
}

const RESCUE_KINDS: Partial<
  Record<NodeKind, { tier: 1 | 2 | 3 | 4; badge: string; label: string; emoji: string }>
> = {
  hospital: { tier: 1, badge: 'P0 Medical', label: 'Hospital / Clinic', emoji: '🏥' },
  rescue_hq: { tier: 1, badge: 'P0 Command', label: 'Rescue HQ', emoji: '🚨' },
  police_fire: { tier: 2, badge: 'P1 Police & Fire', label: 'Police & Fire Brigade', emoji: '🚓' },
  vehicle_boat: { tier: 2, badge: 'P1 Mobile Unit', label: 'Rescue Boat / Van', emoji: '🚒' },
  shelter: { tier: 3, badge: 'P2 Shelter', label: 'Emergency Shelter', emoji: '🏠' },
  ngo_volunteer: { tier: 4, badge: 'P3 Volunteer', label: 'NGO Relief Team', emoji: '🤝' },
};

/**
 * Returns rescue services sorted either by (Priority Tier -> Nearest Distance) or (Nearest Distance first).
 * If `userLiveGps` is provided, anchors realistic local offsets around the user's real GPS so
 * directions and distances are meaningful anywhere in the world.
 */
export function getNearbyRescueServices(
  nodes: NetworkNode[],
  originNode: NetworkNode,
  userLiveGps: GpsCoords | null,
  sortMode: 'priority_nearest' | 'nearest' = 'priority_nearest'
): RescueServiceItem[] {
  const originGps = userLiveGps ?? nodeToGps(originNode);

  const items: RescueServiceItem[] = [];
  for (const n of nodes) {
    const meta = RESCUE_KINDS[n.kind];
    if (!meta) continue;

    let gps: GpsCoords;
    if (userLiveGps) {
      // Project relative offset from originNode scaled to realistic 1–12 km city/district radius
      const dxKm = ((n.x - originNode.x) / 10) * 0.25;
      const dyKm = ((n.y - originNode.y) / 10) * 0.25;
      gps = {
        lat: Number((userLiveGps.lat - dyKm / KM_PER_DEG_LAT).toFixed(5)),
        lng: Number((userLiveGps.lng + dxKm / KM_PER_DEG_LNG).toFixed(5)),
      };
    } else {
      gps = nodeToGps(n);
    }

    const dist = Number(haversineKm(originGps, gps).toFixed(1));
    const etaMinutes = Math.max(2, Math.round((dist / 32) * 60));

    items.push({
      node: n,
      categoryLabel: meta.label,
      emoji: meta.emoji,
      priorityTier: meta.tier,
      priorityBadge: meta.badge,
      gps,
      distanceKm: dist,
      etaMinutes,
      operational: isNodeOperational(n),
    });
  }

  items.sort((a, b) => {
    // Operational services always ahead of offline ones
    if (a.operational !== b.operational) return a.operational ? -1 : 1;
    if (sortMode === 'priority_nearest') {
      if (a.priorityTier !== b.priorityTier) return a.priorityTier - b.priorityTier;
      return a.distanceKm - b.distanceKm;
    }
    return a.distanceKm - b.distanceKm;
  });

  return items;
}
