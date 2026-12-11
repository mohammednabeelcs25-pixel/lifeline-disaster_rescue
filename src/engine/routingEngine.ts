import type {
  NetworkLink,
  NetworkMetrics,
  NetworkNode,
  PriorityLevel,
  RadioType,
  RejectedAlternative,
  RoutingAlgorithm,
  RoutingExplanation,
  SimMessage,
} from '../types/network';
import { isNodeOperational } from './linkModel';
import { FALLBACK_LADDER, RADIO_SPECS } from './radios';

export interface RoutePlan {
  found: boolean;
  path: string[];
  linksUsed: NetworkLink[];
  primaryChannel: RadioType;
  estimatedDelaySec: number;
  deliveryProbabilityPct: number;
  storeAndForward: boolean;
  mobileCarrierId?: string;
  explanation: RoutingExplanation;
}

interface AdjacencyEdge {
  to: string;
  link: NetworkLink;
}

function buildAdjacency(
  nodes: NetworkNode[],
  links: NetworkLink[],
  allowedRadios?: Set<RadioType>,
  minBatteryPct = 0
): Map<string, AdjacencyEdge[]> {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const adj = new Map<string, AdjacencyEdge[]>();

  for (const link of links) {
    if (!link.active) continue;
    if (allowedRadios && !allowedRadios.has(link.radio)) continue;

    const a = nodeMap.get(link.from);
    const b = nodeMap.get(link.to);
    if (!a || !b || !isNodeOperational(a) || !isNodeOperational(b)) continue;
    if (a.batteryPct < minBatteryPct || b.batteryPct < minBatteryPct) continue;

    if (!adj.has(link.from)) adj.set(link.from, []);
    adj.get(link.from)!.push({ to: link.to, link });

    if (!link.oneWay) {
      if (!adj.has(link.to)) adj.set(link.to, []);
      adj.get(link.to)!.push({ to: link.from, link });
    }
  }

  return adj;
}

function edgeWeight(
  edge: AdjacencyEdge,
  toNode: NetworkNode,
  algorithm: RoutingAlgorithm,
  priority: PriorityLevel
): number {
  const { link } = edge;
  const spec = RADIO_SPECS[link.radio];
  const congestionFactor = 1 + link.congestionQueue * (priority === 'P0' ? 0.15 : 0.45);
  const baseLatency = Math.max(0.05, link.latencyMs / 1000);

  switch (algorithm) {
    case 'shortest_path':
      return baseLatency * congestionFactor;

    case 'battery_aware': {
      const batteryPenalty = toNode.batteryPct < 15 ? 500 : toNode.batteryPct < 30 ? 8 : 1;
      const powerDrawPenalty = 1 + spec.powerDrawPerTx * 2;
      return (baseLatency + 0.5) * batteryPenalty * powerDrawPenalty * congestionFactor;
    }

    case 'priority_multi_metric': {
      const reliabilityPenalty = 1 / Math.max(0.15, link.quality * (1 - link.packetLoss));
      const batteryPenalty = toNode.batteryPct < 15 ? 12 : toNode.batteryPct < 30 ? 2.5 : 1;
      const bwBonus = link.bandwidthBps >= 100_000 ? 0.7 : link.bandwidthBps >= 1_000 ? 1.0 : 1.8;
      const prioFactor = priority === 'P0' || priority === 'P1' ? 0.85 : 1.0;
      return (baseLatency * 0.7 + 0.3) * reliabilityPenalty * batteryPenalty * congestionFactor * bwBonus * prioFactor;
    }

    case 'flood_epidemic':
      return 1 + link.packetLoss * 2;

    case 'store_and_forward':
      return (baseLatency + 0.4) * congestionFactor / Math.max(0.2, link.quality);
  }
}

function dijkstra(
  sourceId: string,
  targetId: string,
  nodes: NetworkNode[],
  adj: Map<string, AdjacencyEdge[]>,
  algorithm: RoutingAlgorithm,
  priority: PriorityLevel
): { path: string[]; linksUsed: NetworkLink[] } | null {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const dist = new Map<string, number>([[sourceId, 0]]);
  const prev = new Map<string, { nodeId: string; link: NetworkLink }>();
  const visited = new Set<string>();
  const queue: string[] = [sourceId];

  while (queue.length > 0) {
    queue.sort((a, b) => (dist.get(a) ?? Infinity) - (dist.get(b) ?? Infinity));
    const u = queue.shift()!;
    if (visited.has(u)) continue;
    visited.add(u);
    if (u === targetId) break;

    const edges = adj.get(u) ?? [];
    for (const edge of edges) {
      if (visited.has(edge.to)) continue;
      const toNode = nodeMap.get(edge.to);
      if (!toNode) continue;

      const w = edgeWeight(edge, toNode, algorithm, priority);
      const alt = (dist.get(u) ?? Infinity) + w;
      if (alt < (dist.get(edge.to) ?? Infinity)) {
        dist.set(edge.to, alt);
        prev.set(edge.to, { nodeId: u, link: edge.link });
        queue.push(edge.to);
      }
    }
  }

  if (!prev.has(targetId) && sourceId !== targetId) return null;

  const path: string[] = [targetId];
  const linksUsed: NetworkLink[] = [];
  let curr = targetId;
  while (curr !== sourceId) {
    const step = prev.get(curr);
    if (!step) break;
    path.unshift(step.nodeId);
    linksUsed.unshift(step.link);
    curr = step.nodeId;
  }

  return { path, linksUsed };
}

/**
 * Plans a route from `sourceId` to `targetId` using the Channel Fallback Ladder and active routing algorithm.
 */
export function planRoute(params: {
  sourceId: string;
  targetId: string;
  nodes: NetworkNode[];
  links: NetworkLink[];
  algorithm: RoutingAlgorithm;
  priority: PriorityLevel;
}): RoutePlan {
  const { sourceId, targetId, nodes, links, algorithm, priority } = params;
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const srcNode = nodeMap.get(sourceId);
  const dstNode = nodeMap.get(targetId);

  const rejectedAlternatives: RejectedAlternative[] = [];
  const algorithmSteps: string[] = [];

  if (!srcNode || !dstNode || !isNodeOperational(srcNode) || !isNodeOperational(dstNode)) {
    return {
      found: false,
      path: [sourceId],
      linksUsed: [],
      primaryChannel: 'acoustic',
      estimatedDelaySec: 0,
      deliveryProbabilityPct: 0,
      storeAndForward: true,
      explanation: {
        headline: 'Source or destination offline',
        summary: `Cannot route from ${srcNode?.label ?? sourceId} to ${dstNode?.label ?? targetId}: endpoint is offline.`,
        channelChosen: 'acoustic',
        estimatedDelaySec: 0,
        deliveryProbabilityPct: 0,
        contingency: 'Queue message locally until endpoint power or link is restored.',
        rejectedAlternatives: [],
        algorithmSteps: ['Checked endpoint status -> offline.'],
      },
    };
  }

  // Track why top-ladder channels failed for plain-English explainability
  const deadTowers = nodes.filter((n) => n.kind === 'cell_tower' && !isNodeOperational(n));
  const deadIsps = nodes.filter((n) => n.kind === 'wifi_router' && !isNodeOperational(n));

  if (deadTowers.length > 0) {
    rejectedAlternatives.push({
      channelOrPath: 'Cellular (4G/5G/SMS)',
      reason: `${deadTowers.map((t) => t.id).join(', ')} offline (${deadTowers[0].status.replace('_', ' ')}).`,
    });
  }
  if (deadIsps.length > 0) {
    rejectedAlternatives.push({
      channelOrPath: 'Fiber / Wi-Fi ISP',
      reason: `${deadIsps.map((r) => r.id).join(', ')} down or no backhaul.`,
    });
  }

  // 1. Try progressive fallback ladder subsets (preferring higher-bandwidth tiers first)
  const tierGroups: { label: string; radios: RadioType[] }[] = [
    { label: 'Internet / Cellular', radios: ['internet', 'cellular'] },
    { label: 'Local Wi-Fi / BLE Mesh', radios: ['internet', 'cellular', 'wifi', 'ble'] },
    { label: 'LoRa Off-Grid Mesh', radios: ['lora', 'wifi', 'ble'] },
    { label: 'VHF / LoRa Responder Net', radios: ['lora', 'vhf', 'wifi', 'ble'] },
    { label: 'Multi-Band (incl. HF & Satellite)', radios: FALLBACK_LADDER.filter((r) => r !== 'fm_broadcast') },
  ];

  const minBattery = algorithm === 'battery_aware' ? 15 : 0;
  let chosen: { path: string[]; linksUsed: NetworkLink[]; tierLabel: string } | null = null;

  for (const tier of tierGroups) {
    algorithmSteps.push(`Evaluating tier: ${tier.label}...`);
    const adj = buildAdjacency(nodes, links, new Set(tier.radios), minBattery);
    const result = dijkstra(sourceId, targetId, nodes, adj, algorithm, priority);
    if (result && result.linksUsed.length > 0) {
      chosen = { ...result, tierLabel: tier.label };
      algorithmSteps.push(`Path found via ${tier.label}: ${result.path.join(' -> ')}`);
      break;
    } else {
      algorithmSteps.push(`No end-to-end path on ${tier.label}.`);
      if (!rejectedAlternatives.some((r) => r.channelOrPath === tier.label)) {
        rejectedAlternatives.push({
          channelOrPath: tier.label,
          reason: 'No connected end-to-end path available in this tier.',
        });
      }
    }
  }

  // If battery_aware with strict 15% cutoff failed, retry allowing low-battery nodes as last resort
  if (!chosen && algorithm === 'battery_aware') {
    algorithmSteps.push('Strict >15% battery filter found no path; retrying with all operational nodes...');
    const adjAll = buildAdjacency(nodes, links, new Set(FALLBACK_LADDER.filter((r) => r !== 'fm_broadcast')), 0);
    const res = dijkstra(sourceId, targetId, nodes, adjAll, algorithm, priority);
    if (res && res.linksUsed.length > 0) {
      chosen = { ...res, tierLabel: 'Emergency Low-Battery Fallback' };
    }
  }

  if (chosen) {
    // Primary channel = slowest/most constrained radio on the path (dictates payload adaptation)
    const bottleneckLink = chosen.linksUsed.reduce((worst, cur) =>
      RADIO_SPECS[cur.radio].fallbackOrder > RADIO_SPECS[worst.radio].fallbackOrder ? cur : worst
    );
    const primaryChannel = bottleneckLink.radio;
    const totalLatencyMs = chosen.linksUsed.reduce((sum, l) => sum + l.latencyMs + l.congestionQueue * 600, 0);
    const estimatedDelaySec = Math.max(1, Math.round(totalLatencyMs / 1000) + chosen.linksUsed.length * 2);
    const successProb = chosen.linksUsed.reduce((p, l) => p * (1 - l.packetLoss), 1);
    const deliveryProbabilityPct = Math.max(12, Math.min(99, Math.round(successProb * 100)));

    // Mention avoided low-battery nodes for explainability
    const lowBatNodes = nodes.filter((n) => isNodeOperational(n) && n.batteryPct < 20 && !chosen!.path.includes(n.id));
    if (lowBatNodes.length > 0) {
      rejectedAlternatives.push({
        channelOrPath: `Via ${lowBatNodes[0].id}`,
        reason: `Avoided ${lowBatNodes[0].label} (${lowBatNodes[0].batteryPct.toFixed(0)}% battery).`,
      });
    }

    const hopsText = chosen.path.slice(1).join(' -> ');
    const spec = RADIO_SPECS[primaryChannel];
    const headline = `${spec.shortLabel} Mesh (${chosen.linksUsed.length} hop${chosen.linksUsed.length > 1 ? 's' : ''})`;
    const summary = `${srcNode.label} switched to ${spec.label} (${chosen.linksUsed.length} hops via ${hopsText}). Est. delay ${estimatedDelaySec}s, delivery probability ${deliveryProbabilityPct}%.`;

    return {
      found: true,
      path: chosen.path,
      linksUsed: chosen.linksUsed,
      primaryChannel,
      estimatedDelaySec,
      deliveryProbabilityPct,
      storeAndForward: false,
      explanation: {
        headline,
        summary,
        channelChosen: primaryChannel,
        estimatedDelaySec,
        deliveryProbabilityPct,
        contingency:
          'If next hop fails, packet buffers locally (DTN) and reroutes via nearest Drone/Boat or HF/Satellite.',
        rejectedAlternatives: rejectedAlternatives.slice(0, 4),
        algorithmSteps,
      },
    };
  }

  // 2. Store-and-Forward / Mobile Data-Mule fallback when disconnected!
  const mobileMules = nodes.filter((n) => n.isMobile && isNodeOperational(n));
  let nearestMule: NetworkNode | undefined;
  let bestDist = Infinity;
  for (const m of mobileMules) {
    const d = Math.hypot(m.x - srcNode.x, m.y - srcNode.y);
    if (d < bestDist) {
      bestDist = d;
      nearestMule = m;
    }
  }

  const fallbackChannel: RadioType = srcNode.radios.includes('lora')
    ? 'lora'
    : srcNode.radios.includes('ble')
      ? 'ble'
      : 'acoustic';

  algorithmSteps.push(
    `All end-to-end RF paths failed. Entering Store-and-Forward (DTN) mode; nearest mobile relay: ${nearestMule?.label ?? 'none'}.`
  );

  return {
    found: false,
    path: [sourceId],
    linksUsed: [],
    primaryChannel: fallbackChannel,
    estimatedDelaySec: 45,
    deliveryProbabilityPct: nearestMule ? 74 : 35,
    storeAndForward: true,
    mobileCarrierId: nearestMule?.id,
    explanation: {
      headline: 'Store-and-Forward (DTN) Active',
      summary: `${srcNode.label} is in an isolated cluster. Message queued in local buffer for ${
        nearestMule ? `${nearestMule.label} (mobile data mule)` : 'any returning link'
      }.`,
      channelChosen: fallbackChannel,
      estimatedDelaySec: 45,
      deliveryProbabilityPct: nearestMule ? 74 : 35,
      contingency: 'Continues periodic beacon on LoRa/BLE/Acoustic until a mobile relay or link comes into range.',
      rejectedAlternatives: rejectedAlternatives.slice(0, 4),
      algorithmSteps,
    },
  };
}

/**
 * Computes connected components, isolated clusters, articulation points (SPOF),
 * placement recommendations, and overall network resilience score (0-100).
 */
export function computeNetworkMetrics(
  nodes: NetworkNode[],
  links: NetworkLink[],
  messages: SimMessage[],
  energyUsedWh: number
): NetworkMetrics {
  const opNodes = nodes.filter(isNodeOperational);
  const opIds = new Set(opNodes.map((n) => n.id));
  const adj = new Map<string, Set<string>>();
  for (const id of opIds) adj.set(id, new Set());

  for (const l of links) {
    if (!l.active || l.oneWay) continue;
    if (opIds.has(l.from) && opIds.has(l.to)) {
      adj.get(l.from)!.add(l.to);
      adj.get(l.to)!.add(l.from);
    }
  }

  // Connected components via BFS
  const visited = new Set<string>();
  const components: string[][] = [];
  for (const id of opIds) {
    if (visited.has(id)) continue;
    const comp: string[] = [];
    const q = [id];
    visited.add(id);
    while (q.length > 0) {
      const u = q.shift()!;
      comp.push(u);
      for (const v of adj.get(u) ?? []) {
        if (!visited.has(v)) {
          visited.add(v);
          q.push(v);
        }
      }
    }
    components.push(comp);
  }

  // Identify which component contains Rescue HQ (or largest component)
  const hqCompIdx = components.findIndex((c) => c.includes('HQ-1'));
  const mainIdx = hqCompIdx >= 0 ? hqCompIdx : 0;

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const isolatedClusters = components
    .filter((_, idx) => idx !== mainIdx)
    .map((comp, i) => ({
      nodeIds: comp,
      label: `Isolated Cluster #${i + 1} (${comp.map((id) => nodeMap.get(id)?.label ?? id).slice(0, 2).join(', ')})`,
      population: comp.reduce((sum, id) => sum + (nodeMap.get(id)?.population ?? 0), 0),
    }));

  // Tarjan's algorithm for articulation points (Single Points of Failure)
  const articulationSet = new Set<string>();
  const disc = new Map<string, number>();
  const low = new Map<string, number>();
  const parent = new Map<string, string | null>();
  let time = 0;

  function dfs(u: string) {
    disc.set(u, ++time);
    low.set(u, time);
    let children = 0;
    for (const v of adj.get(u) ?? []) {
      if (!disc.has(v)) {
        children++;
        parent.set(v, u);
        dfs(v);
        low.set(u, Math.min(low.get(u)!, low.get(v)!));
        if (parent.get(u) === null && children > 1) articulationSet.add(u);
        if (parent.get(u) !== null && low.get(v)! >= disc.get(u)!) articulationSet.add(u);
      } else if (v !== parent.get(u)) {
        low.set(u, Math.min(low.get(u)!, disc.get(v)!));
      }
    }
  }

  for (const id of opIds) {
    if (!disc.has(id)) {
      parent.set(id, null);
      dfs(id);
    }
  }

  // Bridge links: links where both endpoints are articulation points or connect isolated subtrees
  const bridgeLinkIds = links
    .filter((l) => l.active && articulationSet.has(l.from) && articulationSet.has(l.to))
    .slice(0, 6)
    .map((l) => l.id);

  const recommendations: string[] = [];
  if (isolatedClusters.length > 0) {
    const largestIso = [...isolatedClusters].sort((a, b) => b.population - a.population)[0];
    const sampleNode = nodeMap.get(largestIso.nodeIds[0]);
    if (sampleNode) {
      recommendations.push(
        `Deploy a portable LoRa repeater or Drone relay near (${Math.round(sampleNode.x / 10)}km, ${Math.round(
          sampleNode.y / 10
        )}km) to reconnect ~${largestIso.population || largestIso.nodeIds.length * 50} people.`
      );
    }
  }
  if (articulationSet.size > 0) {
    const firstSpof = nodeMap.get([...articulationSet][0]);
    if (firstSpof) {
      recommendations.push(
        `Single-point-of-failure detected at ${firstSpof.label}: add redundant VHF/LoRa relay nearby.`
      );
    }
  }
  if (recommendations.length === 0) {
    recommendations.push('Mesh topology has redundant paths to Rescue HQ. Continue monitoring battery reserves.');
  }

  const totalPop = nodes.reduce((s, n) => s + n.population, 0);
  const coveredPop = (components[mainIdx] ?? []).reduce((s, id) => s + (nodeMap.get(id)?.population ?? 0), 0);
  const nodesAlivePct = Math.round((opNodes.length / Math.max(1, nodes.length)) * 100);
  const populationCoveredPct = totalPop > 0 ? Math.round((coveredPop / totalPop) * 100) : nodesAlivePct;

  const priorities: PriorityLevel[] = ['P0', 'P1', 'P2', 'P3', 'P4', 'P5'];
  const deliveryRatioByPriority = {} as Record<PriorityLevel, { sent: number; delivered: number }>;
  for (const p of priorities) {
    const sub = messages.filter((m) => m.priority === p);
    deliveryRatioByPriority[p] = {
      sent: sub.length,
      delivered: sub.filter((m) => m.state === 'delivered' || m.state === 'acknowledged').length,
    };
  }

  const deliveredMsgs = messages.filter(
    (m) => (m.state === 'delivered' || m.state === 'acknowledged') && m.deliveredAtSimSec !== undefined
  );
  const delays = deliveredMsgs.map((m) => Math.max(1, (m.deliveredAtSimSec ?? 0) - m.createdAtSimSec)).sort((a, b) => a - b);
  const avgDelaySec = delays.length ? Math.round(delays.reduce((a, b) => a + b, 0) / delays.length) : 0;
  const p95DelaySec = delays.length ? delays[Math.min(delays.length - 1, Math.floor(delays.length * 0.95))] : 0;

  const avgHopCount = deliveredMsgs.length
    ? Number((deliveredMsgs.reduce((s, m) => s + Math.max(1, m.hops.length), 0) / deliveredMsgs.length).toFixed(1))
    : 0;

  const activeLinks = links.filter((l) => l.active);
  const packetLossPct = activeLinks.length
    ? Number(((activeLinks.reduce((s, l) => s + l.packetLoss, 0) / activeLinks.length) * 100).toFixed(1))
    : 0;

  const throughputBps = activeLinks.slice(0, 12).reduce((s, l) => s + l.bandwidthBps, 0);
  const totalQueueDepth = messages.filter((m) => m.state === 'queued' || m.state === 'in_flight' || m.state === 'relayed').length;

  const firstSos = deliveredMsgs.find((m) => m.priority === 'P0' || m.priority === 'P1');
  const timeToFirstContactSec = firstSos ? Math.max(1, (firstSos.deliveredAtSimSec ?? 0) - firstSos.createdAtSimSec) : null;

  // Resilience score 0..100
  const connectivityScore = populationCoveredPct * 0.5;
  const aliveScore = nodesAlivePct * 0.25;
  const redundancyPenalty = Math.min(20, articulationSet.size * 3 + isolatedClusters.length * 6);
  const resilienceScore = Math.max(0, Math.min(100, Math.round(connectivityScore + aliveScore + 25 - redundancyPenalty)));
  const resilienceReason =
    resilienceScore >= 80
      ? 'High multi-path redundancy across cellular, LoRa, and VHF layers.'
      : resilienceScore >= 50
        ? `Degraded: ${isolatedClusters.length} isolated cluster(s) and ${articulationSet.size} single-point-of-failure node(s).`
        : `Critical: ${100 - populationCoveredPct}% population cut off from Rescue HQ; relying on DTN data mules.`;

  return {
    nodesAlivePct,
    populationCoveredPct,
    connectedComponents: components.length,
    isolatedClusters,
    articulationNodeIds: [...articulationSet],
    bridgeLinkIds,
    recommendations,
    resilienceScore,
    resilienceReason,
    deliveryRatioByPriority,
    avgDelaySec,
    p95DelaySec,
    throughputBps,
    totalQueueDepth,
    avgHopCount,
    packetLossPct,
    energyUsedWh: Number(energyUsedWh.toFixed(1)),
    timeToFirstContactSec,
  };
}
