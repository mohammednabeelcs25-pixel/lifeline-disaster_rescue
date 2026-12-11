import React, { useRef, useState } from 'react';
import { useSimStore } from '../store/useSimStore';
import { isNodeOperational } from '../engine/linkModel';
import { RADIO_SPECS } from '../engine/radios';
import type { NetworkNode, NodeKind, PriorityLevel } from '../types/network';

const PRIORITY_COLORS: Record<PriorityLevel, string> = {
  P0: '#ef4444', // red-500
  P1: '#f97316', // orange-500
  P2: '#eab308', // yellow-500
  P3: '#22c55e', // green-500
  P4: '#38bdf8', // sky-400
  P5: '#94a3b8', // slate-400
};

const NODE_BADGE: Record<NodeKind, { short: string; color: string }> = {
  rescue_hq: { short: 'HQ', color: '#ef4444' },
  hospital: { short: 'H+', color: '#f43f5e' },
  police_fire: { short: 'PF', color: '#f97316' },
  cell_tower: { short: 'CT', color: '#22d3ee' },
  wifi_router: { short: 'WF', color: '#34d399' },
  shelter: { short: 'SH', color: '#10b981' },
  ngo_volunteer: { short: 'NG', color: '#a78bfa' },
  civilian_phone: { short: 'PH', color: '#60a5fa' },
  vehicle_boat: { short: 'VB', color: '#38bdf8' },
  drone: { short: 'DR', color: '#fbbf24' },
  lora_repeater: { short: 'LR', color: '#f59e0b' },
  ham_operator: { short: 'HM', color: '#f472b6' },
  satellite_terminal: { short: 'ST', color: '#818cf8' },
  fm_station: { short: 'FM', color: '#e879f9' },
};

interface NetworkMapProps {
  deployKind: NodeKind | null;
  onDeployed: () => void;
}

export const NetworkMap: React.FC<NetworkMapProps> = ({ deployKind, onDeployed }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const nodes = useSimStore((s) => s.nodes);
  const links = useSimStore((s) => s.links);
  const cellularLinks = useSimStore((s) => s.cellularLinks);
  const compareMode = useSimStore((s) => s.compareMode);
  const messages = useSimStore((s) => s.messages);
  const metrics = useSimStore((s) => s.metrics);
  const weather = useSimStore((s) => s.weather);
  const hazards = useSimStore((s) => s.hazards);
  const selectedNodeId = useSimStore((s) => s.selectedNodeId);
  const selectedMessageId = useSimStore((s) => s.selectedMessageId);
  const showElevationLayer = useSimStore((s) => s.showElevationLayer);
  const showCoverageRadius = useSimStore((s) => s.showCoverageRadius);

  const selectNode = useSimStore((s) => s.selectNode);
  const moveNode = useSimStore((s) => s.moveNode);
  const addNode = useSimStore((s) => s.addNode);

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const selectedMsg = messages.find((m) => m.id === selectedMessageId);
  const activeLinks = compareMode ? cellularLinks : links;

  const toMapCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 500, y: 325 };
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * 1000;
    const y = ((clientY - rect.top) / rect.height) * 650;
    return { x, y };
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!deployKind) return;
    const { x, y } = toMapCoords(e.clientX, e.clientY);
    addNode(deployKind, x, y);
    onDeployed();
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingId) return;
    const { x, y } = toMapCoords(e.clientX, e.clientY);
    moveNode(draggingId, x, y);
  };

  const handlePointerUp = () => {
    setDraggingId(null);
  };

  const isLinkOnSelectedPath = (from: string, to: string) => {
    if (!selectedMsg || selectedMsg.routePath.length < 2) return false;
    for (let i = 0; i < selectedMsg.routePath.length - 1; i++) {
      const a = selectedMsg.routePath[i];
      const b = selectedMsg.routePath[i + 1];
      if ((a === from && b === to) || (a === to && b === from)) return true;
    }
    return false;
  };

  const isolatedNodeSet = new Set(metrics.isolatedClusters.flatMap((c) => c.nodeIds));
  const spofSet = new Set(metrics.articulationNodeIds);

  return (
    <div className="relative w-full h-full min-h-[420px] rounded-xl overflow-hidden border border-slate-700/80 bg-[#070b14] grid-bg select-none">
      {/* Top-left map legend / mode badge */}
      <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2 pointer-events-none">
        <span className="px-2.5 py-1 rounded-md text-xs font-semibold bg-slate-900/90 border border-slate-700 text-slate-200">
          {compareMode ? 'COMPARE: CELLULAR-ONLY VIEW' : 'LIFELINE MULTI-BAND MESH (100 km × 65 km)'}
        </span>
        {deployKind && (
          <span className="px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-500/20 border border-amber-400 text-amber-200 animate-pulse">
            Click anywhere on map to deploy {deployKind.replace(/_/g, ' ')}
          </span>
        )}
      </div>

      {/* Bottom-left radio color legend */}
      <div className="absolute bottom-2.5 left-3 z-10 hidden sm:flex flex-wrap gap-1.5 bg-slate-950/85 border border-slate-800 rounded-lg px-2.5 py-1.5 text-[11px]">
        {(['cellular', 'wifi', 'ble', 'lora', 'vhf', 'hf', 'satellite', 'acoustic'] as const).map((r) => (
          <span key={r} className="inline-flex items-center gap-1 text-slate-300">
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: RADIO_SPECS[r].color }} />
            {RADIO_SPECS[r].shortLabel}
          </span>
        ))}
      </div>

      <svg
        ref={svgRef}
        viewBox="0 0 1000 650"
        className={`w-full h-full ${deployKind ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
        onClick={handleSvgClick}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        role="img"
        aria-label="Interactive emergency communication network map"
      >
        <defs>
          <radialGradient id="floodGrad" cx="20%" cy="85%" r="55%">
            <stop offset="0%" stopColor="#0284c7" stopOpacity={Math.min(0.45, weather.floodLevelM / 16)} />
            <stop offset="100%" stopColor="#0284c7" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="hillGrad" cx="85%" cy="18%" r="45%">
            <stop offset="0%" stopColor="#334155" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Elevation & Flood Zones */}
        {showElevationLayer && (
          <g>
            <rect x="0" y="0" width="1000" height="650" fill="url(#hillGrad)" />
            {weather.floodLevelM > 0 && <rect x="0" y="0" width="1000" height="650" fill="url(#floodGrad)" />}
            {/* Coastal shoreline contour */}
            <path
              d="M 0 380 Q 170 400 280 510 T 410 650 L 0 650 Z"
              fill={weather.floodLevelM > 3 ? 'rgba(14, 116, 144, 0.22)' : 'rgba(15, 23, 42, 0.45)'}
              stroke="rgba(56, 189, 248, 0.25)"
              strokeWidth="1.5"
              strokeDasharray="6 4"
            />
            <text x="26" y="625" fill="#7dd3fc" fontSize="12" opacity="0.7" fontWeight="600">
              COASTAL ZONE (1–8m elev)
            </text>
            <text x="435" y="625" fill="#94a3b8" fontSize="12" opacity="0.65" fontWeight="600">
              METRO / CITY ZONE (12–32m)
            </text>
            <text x="770" y="34" fill="#cbd5e1" fontSize="12" opacity="0.7" fontWeight="600">
              HILL / RIDGE ZONE (75–220m)
            </text>
          </g>
        )}

        {/* Landslide / Wildfire blocked zone */}
        {weather.landslideBlockedZone && (
          <g>
            <circle
              cx={weather.landslideBlockedZone.x}
              cy={weather.landslideBlockedZone.y}
              r={weather.landslideBlockedZone.radius}
              fill="rgba(239, 68, 68, 0.14)"
              stroke="#ef4444"
              strokeWidth="2"
              strokeDasharray="6 4"
            />
            <text
              x={weather.landslideBlockedZone.x}
              y={weather.landslideBlockedZone.y - weather.landslideBlockedZone.radius - 6}
              textAnchor="middle"
              fill="#fca5a5"
              fontSize="11"
              fontWeight="700"
            >
              OBSTRUCTION / HAZARD ZONE
            </text>
          </g>
        )}

        {/* Coverage radius rings */}
        {showCoverageRadius &&
          nodes.filter(isNodeOperational).map((n) => (
            <circle
              key={`cov-${n.id}`}
              cx={n.x}
              cy={n.y}
              r={n.radios.includes('lora') ? 160 : n.radios.includes('cellular') ? 110 : 40}
              fill="none"
              stroke={NODE_BADGE[n.kind].color}
              strokeOpacity="0.18"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
          ))}

        {/* Links */}
        {activeLinks.map((link) => {
          const a = nodeMap.get(link.from);
          const b = nodeMap.get(link.to);
          if (!a || !b) return null;
          const onPath = isLinkOnSelectedPath(link.from, link.to);
          const isBridge = metrics.bridgeLinkIds.includes(link.id);
          const color = onPath ? '#facc15' : RADIO_SPECS[link.radio].color;

          return (
            <line
              key={link.id}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke={color}
              strokeWidth={onPath ? 3.5 : isBridge ? 2.4 : 0.8 + link.quality * 1.4}
              strokeOpacity={onPath ? 0.95 : link.radio === 'hf' ? 0.22 : 0.35 + link.quality * 0.35}
              strokeDasharray={link.oneWay || link.quality < 0.45 ? '5 4' : undefined}
            />
          );
        })}

        {/* Hazard markers */}
        {hazards.map((h) => (
          <g key={h.id} transform={`translate(${h.x}, ${h.y})`}>
            <polygon points="0,-9 8,6 -8,6" fill="#f59e0b" stroke="#0f172a" strokeWidth="1.5" />
            <text y="18" textAnchor="middle" fill="#fde68a" fontSize="9.5" fontWeight="600">
              {h.title}
            </text>
          </g>
        ))}

        {/* Nodes */}
        {nodes.map((node: NetworkNode) => {
          const op = isNodeOperational(node);
          const isSelected = node.id === selectedNodeId;
          const isIsolated = op && isolatedNodeSet.has(node.id);
          const isSpof = op && spofSet.has(node.id);
          const badge = NODE_BADGE[node.kind];
          const r = node.kind === 'rescue_hq' || node.kind === 'hospital' ? 16 : node.isMobile ? 14 : 12;

          // Battery ring circumference
          const ringR = r + 4;
          const circ = 2 * Math.PI * ringR;
          const dashOffset = circ * (1 - node.batteryPct / 100);
          const batColor = node.batteryPct > 50 ? '#22c55e' : node.batteryPct > 20 ? '#eab308' : '#ef4444';

          return (
            <g
              key={node.id}
              transform={`translate(${node.x}, ${node.y})`}
              onPointerDown={(e) => {
                e.stopPropagation();
                selectNode(node.id);
                if (!node.isMobile) setDraggingId(node.id);
              }}
              className="cursor-pointer"
            >
              {/* Isolated cluster warning halo */}
              {isIsolated && (
                <circle r={r + 12} fill="rgba(239, 68, 68, 0.14)" stroke="#ef4444" strokeWidth="1.5" strokeDasharray="3 3" />
              )}

              {/* Selected ring */}
              {isSelected && <circle r={r + 9} fill="none" stroke="#38bdf8" strokeWidth="2.2" />}

              {/* Battery ring */}
              <circle
                r={ringR}
                fill="none"
                stroke="#1e293b"
                strokeWidth="2.5"
              />
              {op && (
                <circle
                  r={ringR}
                  fill="none"
                  stroke={batColor}
                  strokeWidth="2.5"
                  strokeDasharray={circ}
                  strokeDashoffset={dashOffset}
                  transform="rotate(-90)"
                />
              )}

              {/* Main node circle */}
              <circle
                r={r}
                fill={op ? '#0f172a' : '#1e1b24'}
                stroke={
                  !op
                    ? '#ef4444'
                    : node.status === 'degraded'
                      ? '#f59e0b'
                      : isSpof
                        ? '#f43f5e'
                        : badge.color
                }
                strokeWidth={isSpof ? 2.8 : 2}
                opacity={op ? 1 : 0.6}
              />

              <text
                textAnchor="middle"
                dy="0.35em"
                fill={op ? '#f8fafc' : '#fca5a5'}
                fontSize={r >= 15 ? '10' : '8.5'}
                fontWeight="700"
              >
                {op ? badge.short : 'OFF'}
              </text>

              {/* Label */}
              <text
                y={r + 15}
                textAnchor="middle"
                fill={op ? '#cbd5e1' : '#f87171'}
                fontSize="10"
                fontWeight="600"
              >
                {node.id}
              </text>
            </g>
          );
        })}

        {/* Animated in-flight packets */}
        {messages
          .filter((m) => m.state === 'in_flight' && m.routePath.length > m.activeHopIndex + 1)
          .map((m) => {
            const fromNode = nodeMap.get(m.routePath[m.activeHopIndex]);
            const toNode = nodeMap.get(m.routePath[m.activeHopIndex + 1]);
            if (!fromNode || !toNode) return null;
            const px = fromNode.x + (toNode.x - fromNode.x) * m.hopProgress;
            const py = fromNode.y + (toNode.y - fromNode.y) * m.hopProgress;
            return (
              <g key={`pkt-${m.id}`} transform={`translate(${px}, ${py})`}>
                <circle r="7" fill={PRIORITY_COLORS[m.priority]} opacity="0.35" />
                <circle r="4.2" fill={PRIORITY_COLORS[m.priority]} stroke="#ffffff" strokeWidth="1.2" />
              </g>
            );
          })}
      </svg>
    </div>
  );
};
