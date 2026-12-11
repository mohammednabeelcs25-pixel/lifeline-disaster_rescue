export type RadioType =
  | 'internet'
  | 'cellular'
  | 'wifi'
  | 'ble'
  | 'lora'
  | 'vhf'
  | 'hf'
  | 'satellite'
  | 'fm_broadcast'
  | 'acoustic';

export interface RadioSpec {
  type: RadioType;
  label: string;
  shortLabel: string;
  fallbackOrder: number; // Lower = preferred on fallback ladder
  rangeKm: number; // Nominal range in km (1 map unit = 100m, so 10 units = 1km; map is 1000x650 -> 100km x 65km or scaled)
  bandwidthBps: number;
  latencyMs: number;
  powerDrawPerTx: number; // % battery per transmission
  idleDrainPerHour: number; // % battery per hour when radio is on
  baseLoss: number; // 0..1
  maxPayloadBytes: number;
  oneWayOnly?: boolean;
  requiresBackhaul?: boolean;
  color: string; // Color-blind safe palette
  description: string;
}

export type NodeKind =
  | 'cell_tower'
  | 'wifi_router'
  | 'hospital'
  | 'shelter'
  | 'rescue_hq'
  | 'police_fire'
  | 'ngo_volunteer'
  | 'civilian_phone'
  | 'vehicle_boat'
  | 'drone'
  | 'lora_repeater'
  | 'ham_operator'
  | 'satellite_terminal'
  | 'fm_station';

export type NodeStatus = 'ok' | 'degraded' | 'dead' | 'flooded' | 'out_of_power';

export type PowerSource = 'grid' | 'solar' | 'generator' | 'battery_only';

export type TrustRole = 'command' | 'responder' | 'infrastructure' | 'volunteer' | 'civilian';

export interface Waypoint {
  x: number;
  y: number;
}

export interface NetworkNode {
  id: string;
  label: string;
  kind: NodeKind;
  x: number; // 0..1000 map coordinates (10 px = 1 km -> 100km x 65km region)
  y: number; // 0..650
  elevationM: number; // meters above sea level (coastal = 1-5m, city = 10-25m, hill = 60-220m)
  population: number; // people served / clustered at this node
  radios: RadioType[];
  disabledRadios: RadioType[]; // radios turned off for power-saving
  txPowerDbm: number;
  antennaHeightM: number;
  batteryPct: number; // 0..100
  batteryCapacityWh: number;
  drainRatePerHour: number;
  powerSource: PowerSource;
  generatorFuelPct: number; // 0..100 if generator
  hasGridPower: boolean;
  bufferSize: number; // max queued messages
  trustRole: TrustRole;
  status: NodeStatus;
  powerSavingMode: boolean;
  isMobile?: boolean;
  waypoints?: Waypoint[];
  waypointIndex?: number;
  speedKmH?: number;
  zone: 'city' | 'coast' | 'hill';
  notes?: string;
}

export interface NetworkLink {
  id: string;
  from: string;
  to: string;
  radio: RadioType;
  distanceKm: number;
  quality: number; // 0..1
  latencyMs: number;
  bandwidthBps: number;
  packetLoss: number; // 0..1
  congestionQueue: number; // number of queued packets
  oneWay: boolean;
  active: boolean;
  attenuationReason?: string;
}

export type PriorityLevel = 'P0' | 'P1' | 'P2' | 'P3' | 'P4' | 'P5';

export type MessageType =
  | 'sos'
  | 'medical'
  | 'evacuation'
  | 'resource'
  | 'safe_checkin'
  | 'official_alert'
  | 'family'
  | 'sitrep';

export type DeliveryState =
  | 'queued'
  | 'in_flight'
  | 'relayed'
  | 'delivered'
  | 'acknowledged'
  | 'expired'
  | 'failed';

export type RoutingAlgorithm =
  | 'shortest_path'
  | 'priority_multi_metric'
  | 'flood_epidemic'
  | 'store_and_forward'
  | 'battery_aware';

export interface AdaptationInfo {
  originalBytes: number;
  adaptedBytes: number;
  summary: string; // e.g., "Photo dropped, message compressed to 42 bytes"
  format: 'rich_media' | 'short_text' | 'compact_packet' | 'morse_code';
  encodedPayload: string;
}

export interface HopTrace {
  step: number;
  fromNodeId: string;
  toNodeId: string;
  radio: RadioType;
  timestampSimSec: number;
  delayMs: number;
  note: string;
}

export interface RejectedAlternative {
  channelOrPath: string;
  reason: string;
}

export interface RoutingExplanation {
  headline: string;
  summary: string;
  channelChosen: RadioType;
  estimatedDelaySec: number;
  deliveryProbabilityPct: number;
  contingency: string;
  rejectedAlternatives: RejectedAlternative[];
  algorithmSteps: string[];
}

export interface SimMessage {
  id: string;
  type: MessageType;
  priority: PriorityLevel;
  sourceId: string;
  targetId: string; // 'broadcast' for official alerts
  currentNodeId: string;
  content: string;
  hasPhoto: boolean;
  headCount?: number;
  injuryType?: string;
  language: 'en' | 'hi' | 'kn' | 'ta' | 'te';
  encrypted: boolean;
  ttl: number;
  retries: number;
  maxRetries: number;
  createdAtSimSec: number;
  deliveredAtSimSec?: number;
  state: DeliveryState;
  channel: RadioType;
  adaptation: AdaptationInfo;
  routePath: string[]; // planned or traversed node IDs
  activeHopIndex: number;
  hopProgress: number; // 0..1 for packet animation
  hops: HopTrace[];
  explanation: RoutingExplanation;
  carriedByMobileId?: string;
}

export type DisasterType =
  | 'none'
  | 'flood'
  | 'cyclone'
  | 'earthquake'
  | 'wildfire'
  | 'grid_blackout'
  | 'landslide'
  | 'cyber_outage';

export interface WeatherState {
  rainIntensity: number; // 0..1
  floodLevelM: number; // 0..15m
  windSpeedKmH: number;
  solarIrradiance: number; // 0..1 (affected by time of day & storm)
  landslideBlockedZone?: { x: number; y: number; radius: number };
}

export interface HazardReport {
  id: string;
  title: string;
  category: 'flooded_road' | 'blocked_bridge' | 'power_line_down' | 'shelter_full' | 'medical_camp' | 'drinking_water';
  x: number;
  y: number;
  severity: 'high' | 'medium' | 'low';
  reportedBy: string;
  timestampSimSec: number;
}

export interface MissingPersonRecord {
  id: string;
  name: string;
  lastSeenZone: string;
  status: 'safe' | 'missing' | 'rescued';
  updatedAtSimSec: number;
  syncedVia: RadioType;
}

export interface RescueAssignment {
  id: string;
  messageId: string;
  sourceNodeId: string;
  priority: PriorityLevel;
  summary: string;
  assignedTeam: string;
  status: 'pending' | 'dispatched' | 'on_site' | 'resolved';
  createdAtSimSec: number;
}

export type UserRole = 'command' | 'rescuer' | 'civilian';

export interface NetworkMetrics {
  nodesAlivePct: number;
  populationCoveredPct: number;
  connectedComponents: number;
  isolatedClusters: { nodeIds: string[]; label: string; population: number }[];
  articulationNodeIds: string[];
  bridgeLinkIds: string[];
  recommendations: string[];
  resilienceScore: number; // 0..100
  resilienceReason: string;
  deliveryRatioByPriority: Record<PriorityLevel, { sent: number; delivered: number }>;
  avgDelaySec: number;
  p95DelaySec: number;
  throughputBps: number;
  totalQueueDepth: number;
  avgHopCount: number;
  packetLossPct: number;
  energyUsedWh: number;
  timeToFirstContactSec: number | null;
}

export interface ScenarioPreset {
  id: string;
  name: string;
  disaster: DisasterType;
  description: string;
  severity: number; // 0..1
  timelineHours: number;
  weather: WeatherState;
}
