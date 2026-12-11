import { create } from 'zustand';
import type {
  DisasterType,
  HazardReport,
  MessageType,
  MissingPersonRecord,
  NetworkLink,
  NetworkMetrics,
  NetworkNode,
  NodeKind,
  NodeStatus,
  PriorityLevel,
  RadioType,
  RescueAssignment,
  RoutingAlgorithm,
  SimMessage,
  UserRole,
  WeatherState,
} from '../types/network';
import { SEED_HAZARDS, SEED_MISSING_PERSONS, SEED_NODES } from '../data/seedRegion';
import { buildNetworkLinks, distanceKm, isNodeOperational } from '../engine/linkModel';
import { adaptMessageForChannel, RADIO_SPECS } from '../engine/radios';
import { computeNetworkMetrics, planRoute } from '../engine/routingEngine';
import { advanceMobileNodes, applyDisasterAtTime } from '../engine/disasterModel';
import { stepNodePower } from '../engine/powerModel';
import { SeededRNG } from '../engine/rng';

export interface NarrationEntry {
  id: string;
  simSec: number;
  level: 'info' | 'warn' | 'critical' | 'success';
  text: string;
}

export interface JudgeStep {
  title: string;
  caption: string;
  actionLabel: string;
}

export const JUDGE_STEPS: JudgeStep[] = [
  {
    title: '1. Normal Network Baseline',
    caption:
      'Region starts healthy: 40 nodes across City, Coast & Hill zones. Cellular & Fiber carry high-bandwidth traffic with ~99% population covered.',
    actionLabel: 'Next: Strike Flood Surge',
  },
  {
    title: '2. Coastal Flood Strikes',
    caption:
      'Storm surge (5.5m) floods low-elevation coastal nodes and knocks out Cell Tower T3 & Harbor Wi-Fi. Coast Village is cut off from cellular!',
    actionLabel: 'Next: Send One-Tap SOS',
  },
  {
    title: '3. One-Tap SOS + Auto Fallback to LoRa',
    caption:
      'Phone A sends a P0 SOS with photo. Cellular is dead, so LIFELINE drops the photo, compresses to a compact LoRa packet, and routes via Shelter-2 -> Repeater R1 -> Rescue HQ!',
    actionLabel: 'Next: Kill Relay Battery',
  },
  {
    title: '4. Relay Failure + Store-and-Forward Drone',
    caption:
      'Repeater R1 & R4 lose power, isolating Coast Village completely. LIFELINE switches to Store-and-Forward (DTN): Relay Drone-1 picks up the buffered SOS and carries it to Rescue HQ!',
    actionLabel: 'Next: Compare Mode Scoreboard',
  },
  {
    title: '5. Delivered & Before/After Comparison',
    caption:
      'SOS delivered to Rescue HQ & dispatched! Compare Mode proves traditional cellular-only drops to 0% coastal delivery while LIFELINE mesh keeps emergency comms alive.',
    actionLabel: 'Finish Walkthrough',
  },
];

interface SimState {
  seed: number;
  simTimeSec: number;
  timelineHours: number;
  isPlaying: boolean;
  simSpeed: number;
  disaster: DisasterType;
  severity: number;
  weather: WeatherState;
  algorithm: RoutingAlgorithm;
  userRole: UserRole;
  compareMode: boolean;
  showElevationLayer: boolean;
  showCoverageRadius: boolean;
  showCongestionHeat: boolean;

  nodes: NetworkNode[];
  links: NetworkLink[];
  cellularLinks: NetworkLink[];
  messages: SimMessage[];
  metrics: NetworkMetrics;
  cellularMetrics: NetworkMetrics;
  energyUsedWh: number;

  selectedNodeId: string | null;
  selectedMessageId: string | null;
  narrationLog: NarrationEntry[];

  hazards: HazardReport[];
  missingPersons: MissingPersonRecord[];
  rescueAssignments: RescueAssignment[];

  judgeMode: {
    active: boolean;
    stepIndex: number;
  };

  // Actions
  tick: () => void;
  togglePlay: () => void;
  setSimSpeed: (speed: number) => void;
  setAlgorithm: (alg: RoutingAlgorithm) => void;
  setUserRole: (role: UserRole) => void;
  setCompareMode: (enabled: boolean) => void;
  toggleLayer: (layer: 'elevation' | 'coverage' | 'congestion') => void;
  selectNode: (id: string | null) => void;
  selectMessage: (id: string | null) => void;

  setDisaster: (disaster: DisasterType, severity?: number, hours?: number) => void;
  setTimelineHours: (hours: number) => void;
  chaosFail: () => void;
  healAll: () => void;

  moveNode: (id: string, x: number, y: number) => void;
  setNodeStatus: (id: string, status: NodeStatus) => void;
  drainNodeBattery: (id: string, pct: number) => void;
  toggleNodeRadio: (id: string, radio: RadioType) => void;
  togglePowerSaving: (id: string) => void;
  addNode: (kind: NodeKind, x: number, y: number, label?: string) => void;

  sendMessage: (params: {
    sourceId: string;
    targetId: string;
    type: MessageType;
    priority: PriorityLevel;
    content: string;
    hasPhoto?: boolean;
    headCount?: number;
    injuryType?: string;
    language?: 'en' | 'hi' | 'kn' | 'ta' | 'te';
    encrypted?: boolean;
  }) => SimMessage;
  triggerOneTapSOS: (sourceId?: string) => void;
  triggerOfficialBroadcast: (text: string) => void;
  addHazardReport: (report: Omit<HazardReport, 'id' | 'timestampSimSec'>) => void;
  addMissingPerson: (name: string, zone: string, status: 'safe' | 'missing') => void;
  updateAssignmentStatus: (id: string, status: RescueAssignment['status']) => void;

  startJudgeMode: () => void;
  nextJudgeStep: () => void;
  stopJudgeMode: () => void;
  resetSimulation: (seed?: number) => void;
}

const initialWeather: WeatherState = {
  rainIntensity: 0.05,
  floodLevelM: 0,
  windSpeedKmH: 12,
  solarIrradiance: 0.85,
};

function recomputeGraph(
  nodes: NetworkNode[],
  weather: WeatherState,
  disaster: DisasterType,
  messages: SimMessage[],
  energyUsedWh: number
) {
  const cyber = disaster === 'cyber_outage';
  const links = buildNetworkLinks(nodes, weather, new Map(), false, cyber);
  const cellularLinks = buildNetworkLinks(nodes, weather, new Map(), true, cyber);
  const metrics = computeNetworkMetrics(nodes, links, messages, energyUsedWh);
  const cellularMetrics = computeNetworkMetrics(nodes, cellularLinks, messages, energyUsedWh);
  return { links, cellularLinks, metrics, cellularMetrics };
}

const initialNodes = SEED_NODES.map((n) => ({ ...n }));
const initialGraph = recomputeGraph(initialNodes, initialWeather, 'none', [], 0);

let msgCounter = 1;
let narrCounter = 1;

function makeNarration(simSec: number, level: NarrationEntry['level'], text: string): NarrationEntry {
  return { id: `N-${narrCounter++}`, simSec, level, text };
}

const STORAGE_KEY = 'lifeline_sim_state_v1';

interface PersistedSlice {
  messages: SimMessage[];
  hazards: HazardReport[];
  missingPersons: MissingPersonRecord[];
  rescueAssignments: RescueAssignment[];
}

function loadPersistedSlice(): Partial<PersistedSlice> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<PersistedSlice>;
  } catch {
    return {};
  }
}

function savePersistedSlice(slice: PersistedSlice): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(slice));
  } catch {
    // Ignore storage quota errors
  }
}

const persisted = loadPersistedSlice();

export const useSimStore = create<SimState>((set, get) => ({
  seed: 2026,
  simTimeSec: 0,
  timelineHours: 0,
  isPlaying: true,
  simSpeed: 1,
  disaster: 'none',
  severity: 0.75,
  weather: initialWeather,
  algorithm: 'priority_multi_metric',
  userRole: 'command',
  compareMode: false,
  showElevationLayer: true,
  showCoverageRadius: false,
  showCongestionHeat: true,

  nodes: initialNodes,
  links: initialGraph.links,
  cellularLinks: initialGraph.cellularLinks,
  messages: persisted.messages ?? [],
  metrics: initialGraph.metrics,
  cellularMetrics: initialGraph.cellularMetrics,
  energyUsedWh: 0,

  selectedNodeId: 'HQ-1',
  selectedMessageId: null,
  narrationLog: [
    makeNarration(0, 'info', 'LIFELINE Control Room initialized with 40 nodes across City, Coast & Hill zones.'),
  ],

  hazards: persisted.hazards ?? SEED_HAZARDS,
  missingPersons: persisted.missingPersons ?? SEED_MISSING_PERSONS,
  rescueAssignments: persisted.rescueAssignments ?? [],

  judgeMode: {
    active: false,
    stepIndex: 0,
  },

  togglePlay: () => set((s) => ({ isPlaying: !s.isPlaying })),
  setSimSpeed: (simSpeed) => set({ simSpeed }),
  setAlgorithm: (algorithm) =>
    set((s) => ({
      algorithm,
      narrationLog: [
        makeNarration(s.simTimeSec, 'info', `Routing engine switched to ${algorithm.replace(/_/g, ' ')}.`),
        ...s.narrationLog.slice(0, 40),
      ],
    })),
  setUserRole: (userRole) => set({ userRole }),
  setCompareMode: (compareMode) => set({ compareMode }),
  toggleLayer: (layer) =>
    set((s) => ({
      showElevationLayer: layer === 'elevation' ? !s.showElevationLayer : s.showElevationLayer,
      showCoverageRadius: layer === 'coverage' ? !s.showCoverageRadius : s.showCoverageRadius,
      showCongestionHeat: layer === 'congestion' ? !s.showCongestionHeat : s.showCongestionHeat,
    })),
  selectNode: (selectedNodeId) => set({ selectedNodeId }),
  selectMessage: (selectedMessageId) => set({ selectedMessageId }),

  setDisaster: (disaster, severity = 0.78, hours = 6) => {
    const state = get();
    const { nodes: disNodes, weather, eventNotes } = applyDisasterAtTime(
      SEED_NODES,
      disaster,
      hours,
      severity,
      state.seed
    );
    const graph = recomputeGraph(disNodes, weather, disaster, state.messages, state.energyUsedWh);
    const logs = eventNotes.map((t) =>
      makeNarration(state.simTimeSec, disaster === 'none' ? 'success' : 'critical', t)
    );
    set({
      disaster,
      severity,
      timelineHours: hours,
      weather,
      nodes: disNodes,
      ...graph,
      narrationLog: [...logs, ...state.narrationLog].slice(0, 40),
    });
  },

  setTimelineHours: (hours) => {
    const state = get();
    const { nodes: disNodes, weather, eventNotes } = applyDisasterAtTime(
      SEED_NODES,
      state.disaster,
      hours,
      state.severity,
      state.seed
    );
    const graph = recomputeGraph(disNodes, weather, state.disaster, state.messages, state.energyUsedWh);
    set({
      timelineHours: hours,
      weather,
      nodes: disNodes,
      ...graph,
      narrationLog: [
        makeNarration(state.simTimeSec, 'info', `Timeline set to T+${hours}h: ${eventNotes[0] ?? 'updated'}`),
        ...state.narrationLog,
      ].slice(0, 40),
    });
  },

  chaosFail: () => {
    const state = get();
    const rng = new SeededRNG(state.seed + state.simTimeSec + 7);
    const candidates = state.nodes.filter((n) => n.id !== 'HQ-1' && isNodeOperational(n));
    const toFail = new Set<string>();
    for (let i = 0; i < Math.min(4, candidates.length); i++) {
      toFail.add(rng.pick(candidates).id);
    }
    const nextNodes = state.nodes.map((n) => (toFail.has(n.id) ? { ...n, status: 'dead' as NodeStatus } : n));
    const graph = recomputeGraph(nextNodes, state.weather, state.disaster, state.messages, state.energyUsedWh);
    set({
      nodes: nextNodes,
      ...graph,
      narrationLog: [
        makeNarration(state.simTimeSec, 'critical', `CHAOS event failed nodes: ${[...toFail].join(', ')}.`),
        ...state.narrationLog,
      ].slice(0, 40),
    });
  },

  healAll: () => {
    const state = get();
    const healed = SEED_NODES.map((n) => ({ ...n, status: 'ok' as NodeStatus, batteryPct: Math.max(75, n.batteryPct) }));
    const graph = recomputeGraph(healed, initialWeather, 'none', state.messages, state.energyUsedWh);
    set({
      disaster: 'none',
      timelineHours: 0,
      weather: initialWeather,
      nodes: healed,
      ...graph,
      narrationLog: [
        makeNarration(state.simTimeSec, 'success', 'All nodes & links healed to nominal status.'),
        ...state.narrationLog,
      ].slice(0, 40),
    });
  },

  moveNode: (id, x, y) => {
    const state = get();
    const clampedX = Math.max(20, Math.min(980, Math.round(x)));
    const clampedY = Math.max(20, Math.min(630, Math.round(y)));
    const nextNodes = state.nodes.map((n) => (n.id === id ? { ...n, x: clampedX, y: clampedY } : n));
    const graph = recomputeGraph(nextNodes, state.weather, state.disaster, state.messages, state.energyUsedWh);
    set({ nodes: nextNodes, ...graph });
  },

  setNodeStatus: (id, status) => {
    const state = get();
    const nextNodes = state.nodes.map((n) =>
      n.id === id ? { ...n, status, batteryPct: status === 'ok' && n.batteryPct <= 0 ? 50 : n.batteryPct } : n
    );
    const graph = recomputeGraph(nextNodes, state.weather, state.disaster, state.messages, state.energyUsedWh);
    const target = state.nodes.find((n) => n.id === id);
    set({
      nodes: nextNodes,
      ...graph,
      narrationLog: [
        makeNarration(
          state.simTimeSec,
          status === 'ok' ? 'success' : 'warn',
          `${target?.label ?? id} status changed to ${status.toUpperCase()}.`
        ),
        ...state.narrationLog,
      ].slice(0, 40),
    });
  },

  drainNodeBattery: (id, pct) => {
    const state = get();
    const nextNodes = state.nodes.map((n) => {
      if (n.id !== id) return n;
      const batteryPct = Math.max(0, Math.min(100, pct));
      return {
        ...n,
        batteryPct,
        status: batteryPct <= 0 ? ('out_of_power' as NodeStatus) : n.status === 'out_of_power' ? 'ok' : n.status,
      };
    });
    const graph = recomputeGraph(nextNodes, state.weather, state.disaster, state.messages, state.energyUsedWh);
    set({ nodes: nextNodes, ...graph });
  },

  toggleNodeRadio: (id, radio) => {
    const state = get();
    const nextNodes = state.nodes.map((n) => {
      if (n.id !== id) return n;
      const disabled = n.disabledRadios.includes(radio)
        ? n.disabledRadios.filter((r) => r !== radio)
        : [...n.disabledRadios, radio];
      return { ...n, disabledRadios: disabled };
    });
    const graph = recomputeGraph(nextNodes, state.weather, state.disaster, state.messages, state.energyUsedWh);
    set({ nodes: nextNodes, ...graph });
  },

  togglePowerSaving: (id) => {
    const state = get();
    const nextNodes = state.nodes.map((n) => (n.id === id ? { ...n, powerSavingMode: !n.powerSavingMode } : n));
    const graph = recomputeGraph(nextNodes, state.weather, state.disaster, state.messages, state.energyUsedWh);
    set({ nodes: nextNodes, ...graph });
  },

  addNode: (kind, x, y, label) => {
    const state = get();
    const id = `${kind.slice(0, 3).toUpperCase()}-${state.nodes.length + 1}`;
    const radiosByKind: Record<NodeKind, RadioType[]> = {
      lora_repeater: ['lora', 'ble'],
      cell_tower: ['internet', 'cellular', 'lora'],
      wifi_router: ['internet', 'wifi', 'ble'],
      hospital: ['internet', 'cellular', 'wifi', 'lora', 'vhf'],
      shelter: ['cellular', 'wifi', 'ble', 'lora', 'fm_broadcast'],
      rescue_hq: ['internet', 'cellular', 'wifi', 'lora', 'vhf', 'hf', 'satellite'],
      police_fire: ['cellular', 'wifi', 'lora', 'vhf'],
      ngo_volunteer: ['ble', 'lora', 'vhf', 'acoustic'],
      civilian_phone: ['cellular', 'wifi', 'ble', 'acoustic'],
      vehicle_boat: ['lora', 'vhf', 'hf', 'ble'],
      drone: ['wifi', 'ble', 'lora', 'vhf'],
      ham_operator: ['hf', 'vhf', 'lora', 'acoustic'],
      satellite_terminal: ['satellite', 'wifi', 'lora'],
      fm_station: ['fm_broadcast', 'vhf'],
    };

    const newNode: NetworkNode = {
      id,
      label: label ?? `Deployed ${kind.replace(/_/g, ' ')}`,
      kind,
      x: Math.round(x),
      y: Math.round(y),
      elevationM: 45,
      population: kind === 'shelter' ? 150 : 0,
      radios: radiosByKind[kind],
      disabledRadios: [],
      txPowerDbm: 26,
      antennaHeightM: kind === 'drone' ? 120 : 15,
      batteryPct: 100,
      batteryCapacityWh: 800,
      drainRatePerHour: 1.5,
      powerSource: 'solar',
      generatorFuelPct: 0,
      hasGridPower: false,
      bufferSize: 50,
      trustRole: 'responder',
      status: 'ok',
      powerSavingMode: false,
      isMobile: kind === 'drone' || kind === 'vehicle_boat',
      zone: x < 320 ? 'coast' : x > 660 ? 'hill' : 'city',
    };

    const nextNodes = [...state.nodes, newNode];
    const graph = recomputeGraph(nextNodes, state.weather, state.disaster, state.messages, state.energyUsedWh);
    set({
      nodes: nextNodes,
      ...graph,
      selectedNodeId: id,
      narrationLog: [
        makeNarration(state.simTimeSec, 'success', `Deployed ${newNode.label} (${id}) at (${Math.round(x / 10)}km, ${Math.round(y / 10)}km).`),
        ...state.narrationLog,
      ].slice(0, 40),
    });
  },

  sendMessage: (params) => {
    const state = get();
    const plan = planRoute({
      sourceId: params.sourceId,
      targetId: params.targetId,
      nodes: state.nodes,
      links: state.links,
      algorithm: state.algorithm,
      priority: params.priority,
    });

    const adaptation = adaptMessageForChannel({
      content: params.content,
      hasPhoto: Boolean(params.hasPhoto),
      type: params.type,
      priority: params.priority,
      sourceId: params.sourceId,
      headCount: params.headCount,
      channel: plan.primaryChannel,
    });

    const msg: SimMessage = {
      id: `MSG-${String(msgCounter++).padStart(3, '0')}`,
      type: params.type,
      priority: params.priority,
      sourceId: params.sourceId,
      targetId: params.targetId,
      currentNodeId: params.sourceId,
      content: params.content,
      hasPhoto: Boolean(params.hasPhoto),
      headCount: params.headCount,
      injuryType: params.injuryType,
      language: params.language ?? 'en',
      encrypted: params.encrypted ?? true,
      ttl: 12,
      retries: 0,
      maxRetries: 4,
      createdAtSimSec: state.simTimeSec,
      state: plan.found ? 'in_flight' : 'queued',
      channel: plan.primaryChannel,
      adaptation,
      routePath: plan.path,
      activeHopIndex: 0,
      hopProgress: 0,
      hops: [],
      explanation: plan.explanation,
      carriedByMobileId: plan.mobileCarrierId,
    };

    // Priority preemption: keep higher-priority messages at the front
    const priorityRank: Record<PriorityLevel, number> = { P0: 0, P1: 1, P2: 2, P3: 3, P4: 4, P5: 5 };
    const nextMessages = [msg, ...state.messages].sort(
      (a, b) => priorityRank[a.priority] - priorityRank[b.priority] || b.createdAtSimSec - a.createdAtSimSec
    );

    const newAssignments = [...state.rescueAssignments];
    if (params.priority === 'P0' || params.priority === 'P1' || params.type === 'sos') {
      newAssignments.unshift({
        id: `ASN-${newAssignments.length + 1}`,
        messageId: msg.id,
        sourceNodeId: params.sourceId,
        priority: params.priority,
        summary: params.content,
        assignedTeam: params.sourceId.startsWith('A') || params.sourceId.startsWith('C-3') ? 'Boat-1 / Coastal Team' : 'Alpha Rescue Squad',
        status: 'pending',
        createdAtSimSec: state.simTimeSec,
      });
    }

    const metrics = computeNetworkMetrics(state.nodes, state.links, nextMessages, state.energyUsedWh);
    const cellularMetrics = computeNetworkMetrics(state.nodes, state.cellularLinks, nextMessages, state.energyUsedWh);

    set({
      messages: nextMessages.slice(0, 60),
      selectedMessageId: msg.id,
      rescueAssignments: newAssignments.slice(0, 20),
      metrics,
      cellularMetrics,
      narrationLog: [
        makeNarration(
          state.simTimeSec,
          plan.found ? 'info' : 'warn',
          `${msg.id} [${msg.priority}] ${plan.explanation.summary} ${adaptation.summary}`
        ),
        ...state.narrationLog,
      ].slice(0, 40),
    });

    return msg;
  },

  triggerOneTapSOS: (sourceId = 'A-1') => {
    const state = get();
    const node = state.nodes.find((n) => n.id === sourceId) ?? state.nodes.find((n) => n.kind === 'civilian_phone');
    if (!node) return;
    get().sendMessage({
      sourceId: node.id,
      targetId: 'HQ-1',
      type: 'sos',
      priority: 'P0',
      content: `SOS from ${node.label}! Water rising, 6 trapped incl. 1 injured. Need boat/medevac.`,
      hasPhoto: true,
      headCount: 6,
      injuryType: 'Fracture / Hypothermia',
      encrypted: true,
    });
  },

  triggerOfficialBroadcast: (text) => {
    const state = get();
    const fmNode = state.nodes.find((n) => n.id === 'FM-1') ?? state.nodes[0];
    const msg: SimMessage = {
      id: `BCAST-${String(msgCounter++).padStart(3, '0')}`,
      type: 'official_alert',
      priority: 'P0',
      sourceId: fmNode.id,
      targetId: 'broadcast',
      currentNodeId: fmNode.id,
      content: text,
      hasPhoto: false,
      language: 'en',
      encrypted: false,
      ttl: 1,
      retries: 0,
      maxRetries: 1,
      createdAtSimSec: state.simTimeSec,
      deliveredAtSimSec: state.simTimeSec + 2,
      state: 'delivered',
      channel: 'fm_broadcast',
      adaptation: adaptMessageForChannel({
        content: text,
        hasPhoto: false,
        type: 'official_alert',
        priority: 'P0',
        sourceId: fmNode.id,
        channel: 'fm_broadcast',
      }),
      routePath: [fmNode.id],
      activeHopIndex: 0,
      hopProgress: 1,
      hops: [
        {
          step: 1,
          fromNodeId: fmNode.id,
          toNodeId: 'ALL_FM_RECEIVERS',
          radio: 'fm_broadcast',
          timestampSimSec: state.simTimeSec + 2,
          delayMs: 300,
          note: 'One-way FM 91.2 MHz emergency broadcast reached all battery radios.',
        },
      ],
      explanation: {
        headline: 'FM One-Way Emergency Broadcast',
        summary: 'Community FM 91.2 MHz broadcasts official alert one-way to all shelters and civilian battery radios without needing uplink.',
        channelChosen: 'fm_broadcast',
        estimatedDelaySec: 2,
        deliveryProbabilityPct: 97,
        contingency: 'Simultaneously mirrored on LoRa & VHF responder channels.',
        rejectedAlternatives: [],
        algorithmSteps: ['Selected one-way FM broadcast downlink for maximum reach.'],
      },
    };

    set({
      messages: [msg, ...state.messages].slice(0, 60),
      selectedMessageId: msg.id,
      narrationLog: [
        makeNarration(state.simTimeSec, 'success', `Official FM Alert broadcasted: "${text}"`),
        ...state.narrationLog,
      ].slice(0, 40),
    });
  },

  addHazardReport: (report) => {
    const state = get();
    const newReport: HazardReport = {
      ...report,
      id: `HZ-${state.hazards.length + 1}`,
      timestampSimSec: state.simTimeSec,
    };
    set({
      hazards: [newReport, ...state.hazards],
      narrationLog: [
        makeNarration(state.simTimeSec, 'warn', `Hazard reported: ${report.title} (${report.category.replace(/_/g, ' ')}).`),
        ...state.narrationLog,
      ].slice(0, 40),
    });
  },

  addMissingPerson: (name, lastSeenZone, status) => {
    const state = get();
    const rec: MissingPersonRecord = {
      id: `MP-${state.missingPersons.length + 1}`,
      name,
      lastSeenZone,
      status,
      updatedAtSimSec: state.simTimeSec,
      syncedVia: state.disaster === 'none' ? 'cellular' : 'lora',
    };
    set({
      missingPersons: [rec, ...state.missingPersons],
      narrationLog: [
        makeNarration(state.simTimeSec, 'info', `Registry updated: ${name} marked ${status.toUpperCase()} (${lastSeenZone}).`),
        ...state.narrationLog,
      ].slice(0, 40),
    });
  },

  updateAssignmentStatus: (id, status) =>
    set((s) => ({
      rescueAssignments: s.rescueAssignments.map((a) => (a.id === id ? { ...a, status } : a)),
    })),

  tick: () => {
    const state = get();
    if (!state.isPlaying) return;

    const dtSec = 2 * state.simSpeed;
    const dtHours = dtSec / 3600;
    const nextSimSec = state.simTimeSec + dtSec;

    // 1. Move mobile nodes (drones, boats, rescue vans)
    let nextNodes = advanceMobileNodes(state.nodes, dtHours * 6); // Scaled visual patrol speed

    // 2. Power step (drain + solar + generator)
    const powerRes = stepNodePower(nextNodes, dtHours * 20, state.weather);
    nextNodes = powerRes.updatedNodes;
    const nextEnergy = state.energyUsedWh + powerRes.energyUsedWh;

    // 3. Recompute links
    const cyber = state.disaster === 'cyber_outage';
    const nextLinks = buildNetworkLinks(nextNodes, state.weather, new Map(), false, cyber);
    const nextCellularLinks = buildNetworkLinks(nextNodes, state.weather, new Map(), true, cyber);

    const nodeMap = new Map(nextNodes.map((n) => [n.id, n]));
    const newLogs: NarrationEntry[] = [];

    // 4. Advance in-flight, delivered (awaiting ACK), and queued DTN messages
    const nextMessages = state.messages.map((m) => {
      if (m.state === 'acknowledged' || m.state === 'expired' || m.state === 'failed') {
        return m;
      }

      // Confirm ACK one tick after delivery
      if (m.state === 'delivered') {
        newLogs.push(
          makeNarration(nextSimSec, 'success', `ACK received for ${m.id} from ${m.targetId === 'broadcast' ? 'FM Receivers' : m.targetId}.`)
        );
        return { ...m, state: 'acknowledged' as const };
      }

      // Store-and-forward / DTN queued message check
      if (m.state === 'queued') {
        // Check if a mobile carrier is within 6km of currentNodeId to pick it up
        const currNode = nodeMap.get(m.currentNodeId);
        if (currNode) {
          const nearbyMule = nextNodes.find(
            (n) => n.isMobile && isNodeOperational(n) && distanceKm(currNode, n) <= 6.5
          );
          if (nearbyMule && m.carriedByMobileId !== nearbyMule.id) {
            newLogs.push(
              makeNarration(
                nextSimSec,
                'info',
                `${m.id} picked up by mobile relay ${nearbyMule.label} (Store-and-Forward DTN).`
              )
            );
            return {
              ...m,
              carriedByMobileId: nearbyMule.id,
              currentNodeId: nearbyMule.id,
              hops: [
                ...m.hops,
                {
                  step: m.hops.length + 1,
                  fromNodeId: currNode.id,
                  toNodeId: nearbyMule.id,
                  radio: 'lora' as RadioType,
                  timestampSimSec: nextSimSec,
                  delayMs: 900,
                  note: `Picked up by mobile data mule ${nearbyMule.label}.`,
                },
              ],
            };
          }
        }

        // Re-try routing from currentNodeId (or carriedByMobileId)
        const originId = m.carriedByMobileId ?? m.currentNodeId;
        const retryPlan = planRoute({
          sourceId: originId,
          targetId: m.targetId,
          nodes: nextNodes,
          links: nextLinks,
          algorithm: state.algorithm,
          priority: m.priority,
        });

        if (retryPlan.found) {
          newLogs.push(
            makeNarration(
              nextSimSec,
              'success',
              `${m.id} DTN link restored! Forwarding from ${originId} via ${RADIO_SPECS[retryPlan.primaryChannel].shortLabel}.`
            )
          );
          return {
            ...m,
            state: 'in_flight' as const,
            routePath: retryPlan.path,
            activeHopIndex: 0,
            hopProgress: 0,
            channel: retryPlan.primaryChannel,
            explanation: retryPlan.explanation,
          };
        }

        return m;
      }

      // Advance packet along current hop
      const speedStep = m.priority === 'P0' ? 0.55 : m.priority === 'P1' ? 0.45 : 0.35;
      const nextProgress = m.hopProgress + speedStep * state.simSpeed;

      if (nextProgress < 1) {
        return { ...m, hopProgress: nextProgress };
      }

      // Arrived at next hop node
      const fromId = m.routePath[m.activeHopIndex];
      const toId = m.routePath[m.activeHopIndex + 1];
      if (!toId) {
        return {
          ...m,
          state: 'delivered' as const,
          deliveredAtSimSec: nextSimSec,
          hopProgress: 1,
        };
      }

      const toNode = nodeMap.get(toId);
      if (!toNode || !isNodeOperational(toNode)) {
        const nextRetries = m.retries + 1;
        if (nextRetries > m.maxRetries) {
          newLogs.push(makeNarration(nextSimSec, 'critical', `${m.id} failed after ${m.maxRetries} retries.`));
          return { ...m, retries: nextRetries, state: 'failed' as const };
        }
        // Mid-flight link failure -> reroute from fromId!
        const reroute = planRoute({
          sourceId: fromId,
          targetId: m.targetId,
          nodes: nextNodes,
          links: nextLinks,
          algorithm: state.algorithm,
          priority: m.priority,
        });
        newLogs.push(
          makeNarration(
            nextSimSec,
            'warn',
            `${m.id} hit failed node ${toId} (retry ${nextRetries}/${m.maxRetries}); rerouting from ${fromId} (${reroute.explanation.headline}).`
          )
        );
        return {
          ...m,
          retries: nextRetries,
          currentNodeId: fromId,
          state: reroute.found ? ('in_flight' as const) : ('queued' as const),
          routePath: reroute.path,
          activeHopIndex: 0,
          hopProgress: 0,
          channel: reroute.primaryChannel,
          explanation: reroute.explanation,
        };
      }

      const nextTtl = m.ttl - 1;
      if (nextTtl <= 0 && toId !== m.targetId) {
        newLogs.push(makeNarration(nextSimSec, 'warn', `${m.id} TTL expired at ${toId}.`));
        return { ...m, ttl: 0, state: 'expired' as const };
      }

      const hopLink = nextLinks.find(
        (l) => (l.from === fromId && l.to === toId) || (!l.oneWay && l.from === toId && l.to === fromId)
      );
      const hopRadio: RadioType = hopLink?.radio ?? m.channel;

      const updatedHops = [
        ...m.hops,
        {
          step: m.hops.length + 1,
          fromNodeId: fromId,
          toNodeId: toId,
          radio: hopRadio,
          timestampSimSec: nextSimSec,
          delayMs: hopLink?.latencyMs ?? 600,
          note: `Relayed via ${RADIO_SPECS[hopRadio].shortLabel} to ${toNode.label}`,
        },
      ];

      // Reached final destination!
      if (m.activeHopIndex + 1 >= m.routePath.length - 1 || toId === m.targetId) {
        newLogs.push(
          makeNarration(
            nextSimSec,
            'success',
            `${m.id} [${m.priority}] DELIVERED to ${toNode.label} in ${updatedHops.length} hop(s) via ${RADIO_SPECS[m.channel].shortLabel}.`
          )
        );
        return {
          ...m,
          currentNodeId: toId,
          state: 'delivered' as const,
          deliveredAtSimSec: nextSimSec,
          hopProgress: 1,
          hops: updatedHops,
        };
      }

      return {
        ...m,
        ttl: nextTtl,
        currentNodeId: toId,
        activeHopIndex: m.activeHopIndex + 1,
        hopProgress: 0,
        hops: updatedHops,
      };
    });

    const metrics = computeNetworkMetrics(nextNodes, nextLinks, nextMessages, nextEnergy);
    const cellularMetrics = computeNetworkMetrics(nextNodes, nextCellularLinks, nextMessages, nextEnergy);

    savePersistedSlice({
      messages: nextMessages,
      hazards: state.hazards,
      missingPersons: state.missingPersons,
      rescueAssignments: state.rescueAssignments,
    });

    set({
      simTimeSec: nextSimSec,
      nodes: nextNodes,
      links: nextLinks,
      cellularLinks: nextCellularLinks,
      messages: nextMessages,
      metrics,
      cellularMetrics,
      energyUsedWh: nextEnergy,
      narrationLog: [...newLogs, ...state.narrationLog].slice(0, 40),
    });
  },

  startJudgeMode: () => {
    get().healAll();
    set({
      compareMode: false,
      isPlaying: true,
      judgeMode: { active: true, stepIndex: 0 },
    });
  },

  nextJudgeStep: () => {
    const state = get();
    const nextIdx = state.judgeMode.stepIndex + 1;
    if (nextIdx >= JUDGE_STEPS.length) {
      set({ judgeMode: { active: false, stepIndex: 0 } });
      return;
    }

    if (nextIdx === 1) {
      // Step 2: Flood strikes
      state.setDisaster('flood', 0.78, 12);
    } else if (nextIdx === 2) {
      // Step 3: One-tap SOS from Phone A (Coast Village)
      state.triggerOneTapSOS('A-1');
    } else if (nextIdx === 3) {
      // Step 4: Kill R1 & R4 repeaters so Coast Village is isolated and Drone-1 carries DTN
      state.setNodeStatus('R1', 'dead');
      state.setNodeStatus('R4', 'out_of_power');
      state.triggerOneTapSOS('A-1');
    } else if (nextIdx === 4) {
      // Step 5: Enable Compare Mode to show Traditional Cellular vs LIFELINE Mesh
      state.setCompareMode(true);
    }

    set({ judgeMode: { active: true, stepIndex: nextIdx } });
  },

  stopJudgeMode: () => set({ judgeMode: { active: false, stepIndex: 0 } }),

  resetSimulation: (seed = 2026) => {
    const nodes = SEED_NODES.map((n) => ({ ...n }));
    const graph = recomputeGraph(nodes, initialWeather, 'none', [], 0);
    savePersistedSlice({
      messages: [],
      hazards: SEED_HAZARDS,
      missingPersons: SEED_MISSING_PERSONS,
      rescueAssignments: [],
    });
    set({
      seed,
      simTimeSec: 0,
      timelineHours: 0,
      disaster: 'none',
      weather: initialWeather,
      nodes,
      ...graph,
      messages: [],
      energyUsedWh: 0,
      rescueAssignments: [],
      narrationLog: [makeNarration(0, 'info', `Simulation reset with seed ${seed}.`)],
    });
  },
}));
