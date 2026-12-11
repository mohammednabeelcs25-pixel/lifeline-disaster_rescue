import type { DisasterType, NetworkMetrics, NetworkNode } from '../types/network';
import type { RescueServiceItem } from '../utils/gps';
import { formatGps, type GpsCoords } from '../utils/gps';

export interface AssistantResponse {
  answer: string;
  shouldAutoCall?: boolean;
  callService?: RescueServiceItem;
}

export function buildEmergencyCallBriefing(params: {
  originNode: NetworkNode;
  gps: GpsCoords;
  service: RescueServiceItem;
  peopleCount: number;
  disaster: DisasterType;
  emergencyNote?: string;
}): string {
  const { originNode, gps, service, peopleCount, disaster, emergencyNote } = params;
  const disText = disaster === 'none' ? 'active emergency' : `${disaster.replace('_', ' ')} emergency`;
  return (
    `Attention ${service.node.label} (${service.categoryLabel}). ` +
    `This is an automated LIFELINE emergency call from ${originNode.label}, GPS coordinates ${formatGps(gps)}. ` +
    `We have ${peopleCount} person(s) needing urgent assistance during a ${disText}. ` +
    `You are the nearest priority service at ${service.distanceKm} kilometers away. ` +
    `${emergencyNote ? `Details: ${emergencyNote}. ` : ''}` +
    `Please dispatch rescue immediately.`
  );
}

/**
 * Offline-capable emergency AI assistant that answers questions using live simulation state,
 * nearest rescue services, first-aid protocols, and triggers auto-call when requested.
 */
export function answerEmergencyQuery(params: {
  query: string;
  originNode: NetworkNode;
  gps: GpsCoords;
  services: RescueServiceItem[];
  metrics: NetworkMetrics;
  disaster: DisasterType;
  peopleCount: number;
}): AssistantResponse {
  const q = params.query.toLowerCase().trim();
  const { originNode, gps, services, metrics, disaster, peopleCount } = params;

  const nearestHospital = services.find((s) => s.node.kind === 'hospital' && s.operational);
  const nearestPolice = services.find((s) => s.node.kind === 'police_fire' && s.operational);
  const nearestShelter = services.find((s) => s.node.kind === 'shelter' && s.operational);
  const topService = services.find((s) => s.operational) ?? services[0];

  // Auto-call intent
  if (
    q.includes('call') ||
    q.includes('dial') ||
    q.includes('phone') ||
    q.includes('ambulance') ||
    q.includes('send help')
  ) {
    const target = q.includes('police') || q.includes('fire')
      ? nearestPolice ?? topService
      : q.includes('hospital') || q.includes('doctor') || q.includes('ambulance')
        ? nearestHospital ?? topService
        : topService;

    if (!target) {
      return { answer: 'No operational rescue service found nearby. Triggering SOS broadcast on all mesh channels.' };
    }
    return {
      answer: `Calling ${target.node.label} (${target.distanceKm} km away) and explaining your emergency at ${formatGps(gps)}.`,
      shouldAutoCall: true,
      callService: target,
    };
  }

  // Nearest hospital / medical
  if (q.includes('hospital') || q.includes('medical') || q.includes('doctor') || q.includes('clinic')) {
    if (nearestHospital) {
      return {
        answer: `The nearest hospital is ${nearestHospital.node.label}, ${nearestHospital.distanceKm} km away (~${nearestHospital.etaMinutes} min). Priority: ${nearestHospital.priorityBadge}. Tap Directions or ask me to call them.`,
      };
    }
    return { answer: 'No hospital is currently marked operational in range. Check Rescue HQ or Shelters.' };
  }

  // Police / fire
  if (q.includes('police') || q.includes('fire') || q.includes('brigade')) {
    if (nearestPolice) {
      return {
        answer: `The nearest Police & Fire station is ${nearestPolice.node.label}, ${nearestPolice.distanceKm} km away (~${nearestPolice.etaMinutes} min).`,
      };
    }
  }

  // Shelter
  if (q.includes('shelter') || q.includes('safe place') || q.includes('evacuate')) {
    if (nearestShelter) {
      return {
        answer: `The nearest emergency shelter is ${nearestShelter.node.label}, ${nearestShelter.distanceKm} km away (~${nearestShelter.etaMinutes} min).`,
      };
    }
  }

  // Network / internet / signal
  if (q.includes('network') || q.includes('internet') || q.includes('signal') || q.includes('tower') || q.includes('wifi')) {
    return {
      answer:
        disaster === 'none'
          ? `Network is healthy: ${metrics.nodesAlivePct}% nodes alive and ${metrics.populationCoveredPct}% population covered. Resilience score is ${metrics.resilienceScore}/100.`
          : `Under ${disaster.replace('_', ' ')}, LIFELINE is using off-grid fallback (LoRa/VHF/BLE/DTN). ${metrics.populationCoveredPct}% of people remain reachable with ${metrics.connectedComponents} cluster(s).`,
    };
  }

  // First aid / bleeding / CPR / flood / earthquake
  if (q.includes('bleed') || q.includes('wound') || q.includes('cut')) {
    return {
      answer:
        'First Aid for bleeding: Apply firm, continuous direct pressure with a clean cloth for 10–15 minutes. Elevate the injured limb if possible and keep the person warm.',
    };
  }
  if (q.includes('cpr') || q.includes('breath') || q.includes('unconscious')) {
    return {
      answer:
        'CPR guidance: Check responsiveness and breathing. Push hard and fast in the center of the chest at 100–120 compressions per minute (about 2 inches deep) until help arrives.',
    };
  }
  if (q.includes('flood') || q.includes('water') || q.includes('drown')) {
    return {
      answer:
        'Flood safety: Move immediately to higher ground or a multi-story roof. Never walk or drive through moving floodwater. Keep your phone in low-power mode so LoRa/BLE beacons last longer.',
    };
  }
  if (q.includes('earthquake') || q.includes('quake') || q.includes('shake')) {
    return {
      answer:
        'Earthquake safety: Drop, Cover, and Hold On under sturdy furniture away from windows. After shaking stops, exit carefully and watch for downed power lines.',
    };
  }
  if (q.includes('battery') || q.includes('power')) {
    return {
      answer: `Your node ${originNode.label} is at ${originNode.batteryPct.toFixed(0)}% battery. Turn off Wi-Fi/Cellular if towers are dead and keep LoRa or BLE active to double survival time.`,
    };
  }

  // Default helpful summary
  return {
    answer: `You are at ${originNode.label} (${formatGps(gps)}) with ${peopleCount} person(s). Nearest priority help is ${
      topService ? `${topService.node.label} (${topService.distanceKm} km away)` : 'Rescue HQ'
    }. You can ask me about nearest hospital, police, flood safety, first aid, or say "Call nearest rescue".`,
  };
}
