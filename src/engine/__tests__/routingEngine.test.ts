import { describe, expect, it } from 'vitest';
import { SEED_NODES } from '../../data/seedRegion';
import { buildNetworkLinks } from '../linkModel';
import { adaptMessageForChannel, decodeMorse, encodeMorse } from '../radios';
import { computeNetworkMetrics, planRoute } from '../routingEngine';
import { applyDisasterAtTime } from '../disasterModel';
import { getNearbyRescueServices, nodeToGps } from '../../utils/gps';
import { answerEmergencyQuery } from '../aiAssistant';
import type { WeatherState } from '../../types/network';

const calmWeather: WeatherState = {
  rainIntensity: 0.05,
  floodLevelM: 0,
  windSpeedKmH: 10,
  solarIrradiance: 0.85,
};

describe('LIFELINE Routing & Fallback Engine', () => {
  it('routes over cellular/internet when network is healthy', () => {
    const nodes = SEED_NODES.map((n) => ({ ...n }));
    const links = buildNetworkLinks(nodes, calmWeather);
    const plan = planRoute({
      sourceId: 'A-1',
      targetId: 'HQ-1',
      nodes,
      links,
      algorithm: 'priority_multi_metric',
      priority: 'P0',
    });

    expect(plan.found).toBe(true);
    expect(['internet', 'cellular']).toContain(plan.primaryChannel);
    expect(plan.path[0]).toBe('A-1');
    expect(plan.path[plan.path.length - 1]).toBe('HQ-1');
  });

  it('automatically falls back to LoRa/VHF when cell towers and ISPs are dead', () => {
    const nodes = SEED_NODES.map((n) =>
      n.kind === 'cell_tower' || n.kind === 'wifi_router' ? { ...n, status: 'dead' as const } : { ...n }
    );
    const links = buildNetworkLinks(nodes, calmWeather);
    const plan = planRoute({
      sourceId: 'A-1',
      targetId: 'HQ-1',
      nodes,
      links,
      algorithm: 'priority_multi_metric',
      priority: 'P0',
    });

    expect(plan.found).toBe(true);
    expect(['lora', 'vhf', 'ble', 'hf']).toContain(plan.primaryChannel);
    expect(plan.explanation.rejectedAlternatives.length).toBeGreaterThan(0);
  });

  it('avoids nodes below 15% battery in battery_aware mode', () => {
    const nodes = SEED_NODES.map((n) => {
      if (n.kind === 'cell_tower' || n.kind === 'wifi_router') return { ...n, status: 'dead' as const };
      if (n.id === 'R4') return { ...n, batteryPct: 8 };
      return { ...n };
    });
    const links = buildNetworkLinks(nodes, calmWeather);
    const plan = planRoute({
      sourceId: 'A-1',
      targetId: 'HQ-1',
      nodes,
      links,
      algorithm: 'battery_aware',
      priority: 'P1',
    });

    expect(plan.found).toBe(true);
    expect(plan.path).not.toContain('R4');
  });

  it('enters Store-and-Forward (DTN) mode when a node is completely isolated', () => {
    const nodes = SEED_NODES.map((n) =>
      n.id === 'A-1' || n.id === 'HQ-1' || n.id === 'DRONE-1'
        ? { ...n }
        : { ...n, status: 'dead' as const }
    );
    // Move Drone-1 far away from A-1 so no immediate RF link exists
    const isolatedNodes = nodes.map((n) => (n.id === 'DRONE-1' ? { ...n, x: 950, y: 50 } : n));
    const links = buildNetworkLinks(isolatedNodes, calmWeather);

    const plan = planRoute({
      sourceId: 'A-1',
      targetId: 'HQ-1',
      nodes: isolatedNodes,
      links,
      algorithm: 'store_and_forward',
      priority: 'P0',
    });

    expect(plan.found).toBe(false);
    expect(plan.storeAndForward).toBe(true);
    expect(plan.explanation.headline).toContain('Store-and-Forward');
  });

  it('gracefully compresses/adapts payloads for LoRa and Morse channels', () => {
    const loraAdapt = adaptMessageForChannel({
      content: '6 people trapped on rooftop with rising floodwater',
      hasPhoto: true,
      type: 'sos',
      priority: 'P0',
      sourceId: 'A-1',
      headCount: 6,
      channel: 'lora',
    });

    expect(loraAdapt.adaptedBytes).toBeLessThanOrEqual(200);
    expect(loraAdapt.summary).toContain('Photo dropped');

    const morseAdapt = adaptMessageForChannel({
      content: '6 people trapped',
      hasPhoto: true,
      type: 'sos',
      priority: 'P0',
      sourceId: 'A-1',
      headCount: 6,
      channel: 'acoustic',
    });

    expect(morseAdapt.format).toBe('morse_code');
    expect(morseAdapt.adaptedBytes).toBeLessThanOrEqual(28);
    expect(encodeMorse('SOS')).toBe('... --- ...');
  });

  it('detects isolated clusters under flood disaster and lowers resilience score', () => {
    const { nodes, weather } = applyDisasterAtTime(SEED_NODES, 'flood', 18, 0.85, 2026);
    const links = buildNetworkLinks(nodes, weather);
    const metrics = computeNetworkMetrics(nodes, links, [], 0);

    expect(metrics.nodesAlivePct).toBeLessThan(100);
    expect(metrics.resilienceScore).toBeLessThan(100);
  });

  it('sorts nearby rescue services by priority tier and nearest distance', () => {
    const origin = SEED_NODES.find((n) => n.id === 'A-1')!;
    const byPriority = getNearbyRescueServices(SEED_NODES, origin, null, 'priority_nearest');
    expect(byPriority.length).toBeGreaterThan(3);
    expect(byPriority[0].priorityTier).toBe(1);

    const byNearest = getNearbyRescueServices(SEED_NODES, origin, null, 'nearest');
    expect(byNearest[0].distanceKm).toBeLessThanOrEqual(byNearest[1].distanceKm);
  });

  it('encodes and decodes Morse code accurately', () => {
    const encoded = encodeMorse('SOS A1');
    expect(encoded).toBe('... --- ... / .- .----');
    expect(decodeMorse(encoded)).toBe('SOS A1');
  });

  it('AI assistant answers hospital queries and triggers auto-call on call intent', () => {
    const origin = SEED_NODES.find((n) => n.id === 'A-1')!;
    const links = buildNetworkLinks(SEED_NODES, calmWeather);
    const metrics = computeNetworkMetrics(SEED_NODES, links, [], 0);
    const services = getNearbyRescueServices(SEED_NODES, origin, null, 'priority_nearest');
    const gps = nodeToGps(origin);

    const hospRes = answerEmergencyQuery({
      query: 'Where is the nearest hospital?',
      originNode: origin,
      gps,
      services,
      metrics,
      disaster: 'none',
      peopleCount: 3,
    });
    expect(hospRes.answer).toContain('nearest hospital');

    const callRes = answerEmergencyQuery({
      query: 'Call nearest police right now!',
      originNode: origin,
      gps,
      services,
      metrics,
      disaster: 'flood',
      peopleCount: 4,
    });
    expect(callRes.shouldAutoCall).toBe(true);
    expect(callRes.callService).toBeDefined();
  });
});
