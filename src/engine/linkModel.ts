import type { NetworkLink, NetworkNode, RadioType, WeatherState } from '../types/network';
import { FALLBACK_LADDER, RADIO_SPECS } from './radios';

/** Map scale: 10 pixels = 1 km (1000x650 canvas = 100km x 65km region) */
export const PX_PER_KM = 10;

export function distanceKm(a: Pick<NetworkNode, 'x' | 'y'>, b: Pick<NetworkNode, 'x' | 'y'>): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy) / PX_PER_KM;
}

export function isNodeOperational(node: NetworkNode): boolean {
  return node.status !== 'dead' && node.status !== 'flooded' && node.status !== 'out_of_power' && node.batteryPct > 0;
}

export function getActiveRadios(node: NetworkNode): RadioType[] {
  if (!isNodeOperational(node)) return [];
  return node.radios.filter((r) => !node.disabledRadios.includes(r));
}

/**
 * Checks whether a ground-level RF link crosses the coastal-to-hill mountain ridge (~135m)
 * without sufficient antenna/node elevation clearance.
 * High-altitude nodes (elevation >= 90m, drones, satellites) and HF skywave clear the ridge.
 */
function isBlockedByTerrainRidge(a: NetworkNode, b: NetworkNode, radio: RadioType): boolean {
  if (radio === 'hf' || radio === 'satellite' || radio === 'internet') return false;
  if (a.isMobile || b.isMobile) return false;
  // Ridge barrier spans roughly (650, 140) to (710, 270) at 135m elevation
  const crossesRidge = segmentIntersectsCircle(a.x, a.y, b.x, b.y, 680, 210, 52);
  if (!crossesRidge) return false;
  const maxClearance = Math.max(a.elevationM + a.antennaHeightM, b.elevationM + b.antennaHeightM);
  return maxClearance < 115;
}

function segmentIntersectsCircle(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  r: number
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(cx - ax, cy - ay) <= r;
  let t = ((cx - ax) * dx + (cy - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const nearX = ax + t * dx;
  const nearY = ay + t * dy;
  return Math.hypot(cx - nearX, cy - nearY) <= r;
}

/**
 * Computes effective range multiplier from antenna height, power-saving mode, and weather.
 */
export function effectiveRangeKm(
  radio: RadioType,
  a: NetworkNode,
  b: NetworkNode,
  weather: WeatherState
): number {
  const spec = RADIO_SPECS[radio];
  let range = spec.rangeKm;

  // Antenna height & elevation bonus for RF links (LoRa, VHF, Cellular)
  if (radio === 'lora' || radio === 'vhf' || radio === 'cellular') {
    const avgHeight = (a.antennaHeightM + b.antennaHeightM) / 2;
    const elevDiff = Math.abs(a.elevationM - b.elevationM);
    const heightBonus = 1 + Math.min(0.35, avgHeight / 100) + Math.min(0.2, elevDiff / 400);
    range *= heightBonus;
  }

  // Weather attenuation
  if (radio === 'satellite' || radio === 'wifi' || radio === 'cellular') {
    range *= 1 - weather.rainIntensity * 0.22;
  }
  if (radio === 'acoustic') {
    // Wind & rain severely degrade acoustic/line-of-sight range
    range *= Math.max(0.35, 1 - weather.rainIntensity * 0.45 - (weather.windSpeedKmH / 200) * 0.35);
  }
  if (a.powerSavingMode || b.powerSavingMode) {
    range *= 0.85;
  }

  return range;
}

/**
 * Builds all feasible links between operational nodes across the fallback ladder.
 * If `cellularOnlyMode` is true, only internet/cellular/wifi-ISP links are generated (for Compare Mode).
 */
export function buildNetworkLinks(
  nodes: NetworkNode[],
  weather: WeatherState,
  existingCongestion: Map<string, number> = new Map(),
  cellularOnlyMode = false,
  cyberOutage = false
): NetworkLink[] {
  const links: NetworkLink[] = [];
  const allowedRadios: RadioType[] = cellularOnlyMode
    ? ['internet', 'cellular']
    : FALLBACK_LADDER;

  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i];
    if (!isNodeOperational(a)) continue;
    const aRadios = getActiveRadios(a);

    for (let j = i + 1; j < nodes.length; j++) {
      const b = nodes[j];
      if (!isNodeOperational(b)) continue;
      const bRadios = getActiveRadios(b);

      const dist = distanceKm(a, b);
      const blockedByLandslide =
        weather.landslideBlockedZone !== undefined &&
        segmentIntersectsCircle(
          a.x,
          a.y,
          b.x,
          b.y,
          weather.landslideBlockedZone.x,
          weather.landslideBlockedZone.y,
          weather.landslideBlockedZone.radius
        );

      for (const radio of allowedRadios) {
        if (!aRadios.includes(radio) || !bRadios.includes(radio)) continue;
        if (cyberOutage && (radio === 'internet' || radio === 'cellular')) continue;

        // Cellular requires at least one end to be a cell tower
        if (radio === 'cellular' && a.kind !== 'cell_tower' && b.kind !== 'cell_tower') continue;

        // Internet requires at least one infrastructure/HQ/sat/router end
        if (
          radio === 'internet' &&
          !['cell_tower', 'wifi_router', 'rescue_hq', 'hospital', 'fm_station'].includes(a.kind) &&
          !['cell_tower', 'wifi_router', 'rescue_hq', 'hospital', 'fm_station'].includes(b.kind)
        ) {
          continue;
        }

        const maxRange = effectiveRangeKm(radio, a, b, weather);
        if (dist > maxRange) continue;

        // Landslide or mountain ridge blocks ground line-of-sight unless high elevation/drone/hf/sat
        if (
          (blockedByLandslide &&
            (radio === 'acoustic' || radio === 'ble' || radio === 'wifi') &&
            !a.isMobile &&
            !b.isMobile) ||
          isBlockedByTerrainRidge(a, b, radio)
        ) {
          continue;
        }

        const spec = RADIO_SPECS[radio];
        const distRatio = Math.min(1, dist / Math.max(0.1, maxRange));
        const degradedPenalty = a.status === 'degraded' || b.status === 'degraded' ? 0.22 : 0;
        const weatherPenalty =
          (radio === 'satellite' || radio === 'cellular' ? weather.rainIntensity * 0.18 : weather.rainIntensity * 0.08) +
          (blockedByLandslide && radio === 'lora' ? 0.18 : 0);

        const quality = Math.max(0.08, Math.min(1, 1 - distRatio * 0.55 - degradedPenalty - weatherPenalty));
        const packetLoss = Math.min(0.85, spec.baseLoss + distRatio * 0.12 + degradedPenalty * 0.6 + weatherPenalty * 0.5);
        const latencyMs = Math.round(spec.latencyMs * (1 + distRatio * 0.5 + (1 - quality) * 0.6));
        const linkId = `${a.id}--${b.id}--${radio}`;
        const congestionQueue = existingCongestion.get(linkId) ?? 0;

        let attenuationReason: string | undefined;
        if (degradedPenalty > 0) attenuationReason = 'Node hardware degraded';
        else if (weather.rainIntensity > 0.5 && (radio === 'satellite' || radio === 'cellular'))
          attenuationReason = 'Heavy rain fade';
        else if (blockedByLandslide) attenuationReason = 'Terrain/landslide obstruction';

        links.push({
          id: linkId,
          from: a.id,
          to: b.id,
          radio,
          distanceKm: Number(dist.toFixed(2)),
          quality: Number(quality.toFixed(2)),
          latencyMs,
          bandwidthBps: Math.round(spec.bandwidthBps * quality),
          packetLoss: Number(packetLoss.toFixed(3)),
          congestionQueue,
          oneWay: Boolean(spec.oneWayOnly),
          active: true,
          attenuationReason,
        });
      }
    }
  }

  return links;
}
