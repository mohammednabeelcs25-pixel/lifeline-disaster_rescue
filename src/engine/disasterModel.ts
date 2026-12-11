import type { DisasterType, NetworkNode, WeatherState } from '../types/network';
import { SeededRNG } from './rng';
import { PX_PER_KM } from './linkModel';

/**
 * Applies progressive disaster effects for a given disaster type, severity, and timeline hour (0..72h).
 * Deterministic given the same seed.
 */
export function applyDisasterAtTime(
  baseNodes: NetworkNode[],
  disaster: DisasterType,
  timelineHours: number,
  severity: number,
  seed: number
): { nodes: NetworkNode[]; weather: WeatherState; eventNotes: string[] } {
  const rng = new SeededRNG(seed + Math.round(timelineHours * 10));
  const eventNotes: string[] = [];

  // Diurnal solar irradiance (peak at noon, 0 at night)
  const hourOfDay = (10 + timelineHours) % 24;
  const diurnalSolar = hourOfDay >= 6 && hourOfDay <= 18 ? Math.sin(((hourOfDay - 6) / 12) * Math.PI) : 0.05;

  let weather: WeatherState = {
    rainIntensity: 0.05,
    floodLevelM: 0,
    windSpeedKmH: 12,
    solarIrradiance: Number(diurnalSolar.toFixed(2)),
  };

  if (disaster === 'none') {
    return {
      nodes: baseNodes.map((n) => ({ ...n })),
      weather,
      eventNotes: ['All systems nominal.'],
    };
  }

  const progress = Math.min(1, timelineHours / 24);
  const impact = severity * (0.35 + 0.65 * progress);

  if (disaster === 'flood') {
    const floodLevelM = Number((2.5 + 7.0 * impact).toFixed(1));
    weather = {
      rainIntensity: Number((0.45 + 0.45 * impact).toFixed(2)),
      floodLevelM,
      windSpeedKmH: Math.round(30 + 35 * impact),
      solarIrradiance: Number((diurnalSolar * 0.35).toFixed(2)),
    };
    eventNotes.push(`Flood surge at ${floodLevelM}m; low-elevation coastal nodes (<${floodLevelM}m) submerged.`);
  } else if (disaster === 'cyclone') {
    const floodLevelM = Number((1.5 + 5.5 * impact).toFixed(1));
    weather = {
      rainIntensity: Number((0.65 + 0.35 * impact).toFixed(2)),
      floodLevelM,
      windSpeedKmH: Math.round(70 + 95 * impact),
      solarIrradiance: Number((diurnalSolar * 0.15).toFixed(2)),
    };
    eventNotes.push(`Cyclone winds ${weather.windSpeedKmH} km/h; grid power severed and cell towers offline.`);
  } else if (disaster === 'earthquake') {
    weather = {
      rainIntensity: 0.1,
      floodLevelM: 0,
      windSpeedKmH: 14,
      solarIrradiance: Number((diurnalSolar * 0.8).toFixed(2)),
      landslideBlockedZone: { x: 860, y: 180, radius: Math.round(55 + 35 * impact) },
    };
    eventNotes.push('Seismic damage to urban fiber/towers; landslide isolates Pine Valley.');
  } else if (disaster === 'wildfire') {
    weather = {
      rainIntensity: 0,
      floodLevelM: 0,
      windSpeedKmH: Math.round(35 + 45 * impact),
      solarIrradiance: Number((diurnalSolar * 0.45).toFixed(2)),
      landslideBlockedZone: { x: 740, y: 200, radius: Math.round(50 + 30 * impact) },
    };
    eventNotes.push('Wildfire smoke & heat damage ridge/foothill infrastructure.');
  } else if (disaster === 'grid_blackout') {
    weather = {
      rainIntensity: 0.05,
      floodLevelM: 0,
      windSpeedKmH: 10,
      solarIrradiance: Number((diurnalSolar * 0.9).toFixed(2)),
    };
    eventNotes.push('Regional power grid offline. Grid-dependent cell & Wi-Fi hubs draining on backup.');
  } else if (disaster === 'landslide') {
    weather = {
      rainIntensity: 0.55,
      floodLevelM: 1.5,
      windSpeedKmH: 22,
      solarIrradiance: Number((diurnalSolar * 0.4).toFixed(2)),
      landslideBlockedZone: { x: 830, y: 185, radius: 85 },
    };
    eventNotes.push('Major landslide blocks mountain corridor, cutting off hill villages.');
  } else if (disaster === 'cyber_outage') {
    eventNotes.push('Cyberattack disables IP/ISP backbone & cellular core; RF mesh unaffected.');
  }

  const nodes = baseNodes.map((n) => {
    const copy: NetworkNode = { ...n };

    // Grid blackout affects grid-powered nodes
    if (
      disaster === 'cyclone' ||
      disaster === 'grid_blackout' ||
      (disaster === 'flood' && timelineHours >= 2) ||
      (disaster === 'earthquake' && timelineHours >= 1)
    ) {
      copy.hasGridPower = false;
    }

    // Floods submerge low-elevation ground nodes (boats & drones stay operational)
    if ((disaster === 'flood' || disaster === 'cyclone') && !copy.isMobile && copy.elevationM < weather.floodLevelM) {
      copy.status = 'flooded';
      eventNotes.push(`${copy.label} (${copy.elevationM}m) flooded.`);
      return copy;
    }

    // Cell towers & ISP routers fail progressively
    if (copy.kind === 'cell_tower' || copy.kind === 'wifi_router') {
      if (disaster === 'cyber_outage') {
        copy.status = 'dead';
        return copy;
      }
      if (disaster === 'cyclone' && impact > 0.45) {
        copy.status = 'dead';
        return copy;
      }
      if (disaster === 'flood' && copy.zone === 'coast') {
        copy.status = 'dead';
        return copy;
      }
      if (disaster === 'earthquake' && copy.zone === 'city' && rng.chance(0.75 * impact)) {
        copy.status = 'dead';
        return copy;
      }
      if (disaster === 'grid_blackout' && timelineHours > 6) {
        // Backup battery depleted on grid towers
        const drained = Math.max(0, copy.batteryPct - timelineHours * 7.5);
        copy.batteryPct = Number(drained.toFixed(1));
        if (copy.batteryPct <= 0) copy.status = 'out_of_power';
        return copy;
      }
    }

    // Wildfire damages hill repeaters/towers
    if (disaster === 'wildfire' && copy.zone === 'hill' && copy.kind === 'cell_tower') {
      copy.status = 'dead';
      return copy;
    }

    // Degrade some nodes under high severity
    if (impact > 0.65 && copy.trustRole === 'infrastructure' && copy.status === 'ok' && rng.chance(0.25)) {
      copy.status = 'degraded';
    }

    return copy;
  });

  return { nodes, weather, eventNotes: [...new Set(eventNotes)].slice(0, 5) };
}

/**
 * Moves mobile relays (drones, boats, rescue vans) along their waypoints.
 */
export function advanceMobileNodes(nodes: NetworkNode[], deltaHours: number): NetworkNode[] {
  return nodes.map((node) => {
    if (!node.isMobile || !node.waypoints || node.waypoints.length < 2 || node.status === 'dead' || node.status === 'out_of_power') {
      return node;
    }
    const idx = node.waypointIndex ?? 0;
    const target = node.waypoints[idx];
    const dx = target.x - node.x;
    const dy = target.y - node.y;
    const distPx = Math.hypot(dx, dy);
    const stepPx = (node.speedKmH ?? 30) * PX_PER_KM * deltaHours;

    if (distPx <= stepPx || distPx < 1) {
      return {
        ...node,
        x: target.x,
        y: target.y,
        waypointIndex: (idx + 1) % node.waypoints.length,
      };
    }

    const ratio = stepPx / distPx;
    return {
      ...node,
      x: Math.round(node.x + dx * ratio),
      y: Math.round(node.y + dy * ratio),
    };
  });
}
