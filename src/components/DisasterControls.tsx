import React from 'react';
import {
  Flame,
  HeartHandshake,
  Layers,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Scale,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useSimStore } from '../store/useSimStore';
import type { DisasterType, NodeKind, RoutingAlgorithm, UserRole } from '../types/network';

interface DisasterControlsProps {
  deployKind: NodeKind | null;
  setDeployKind: (kind: NodeKind | null) => void;
  onOpenFeatures: () => void;
}

const DISASTERS: { id: DisasterType; label: string }[] = [
  { id: 'none', label: 'Normal' },
  { id: 'flood', label: 'Flood' },
  { id: 'cyclone', label: 'Cyclone' },
  { id: 'earthquake', label: 'Earthquake' },
  { id: 'wildfire', label: 'Wildfire' },
  { id: 'grid_blackout', label: 'Grid Out' },
  { id: 'landslide', label: 'Landslide' },
  { id: 'cyber_outage', label: 'Cyber/ISP' },
];

export const DisasterControls: React.FC<DisasterControlsProps> = ({
  deployKind,
  setDeployKind,
  onOpenFeatures,
}) => {
  const disaster = useSimStore((s) => s.disaster);
  const timelineHours = useSimStore((s) => s.timelineHours);
  const isPlaying = useSimStore((s) => s.isPlaying);
  const simSpeed = useSimStore((s) => s.simSpeed);
  const algorithm = useSimStore((s) => s.algorithm);
  const userRole = useSimStore((s) => s.userRole);
  const compareMode = useSimStore((s) => s.compareMode);
  const showElevationLayer = useSimStore((s) => s.showElevationLayer);
  const showCoverageRadius = useSimStore((s) => s.showCoverageRadius);
  const judgeMode = useSimStore((s) => s.judgeMode);

  const setDisaster = useSimStore((s) => s.setDisaster);
  const setTimelineHours = useSimStore((s) => s.setTimelineHours);
  const togglePlay = useSimStore((s) => s.togglePlay);
  const setSimSpeed = useSimStore((s) => s.setSimSpeed);
  const setAlgorithm = useSimStore((s) => s.setAlgorithm);
  const setUserRole = useSimStore((s) => s.setUserRole);
  const setCompareMode = useSimStore((s) => s.setCompareMode);
  const toggleLayer = useSimStore((s) => s.toggleLayer);
  const chaosFail = useSimStore((s) => s.chaosFail);
  const healAll = useSimStore((s) => s.healAll);
  const startJudgeMode = useSimStore((s) => s.startJudgeMode);

  return (
    <div className="control-panel rounded-xl p-3 space-y-2.5 text-xs">
      {/* Row 1: Scenarios + Chaos / Heal / Judge Mode */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase text-slate-400 mr-1">Disaster:</span>
          {DISASTERS.map((d) => (
            <button
              key={d.id}
              onClick={() => setDisaster(d.id, 0.78, d.id === 'none' ? 0 : Math.max(6, timelineHours))}
              className={`px-2.5 py-1 rounded-md font-semibold border cursor-pointer ${
                disaster === d.id
                  ? d.id === 'none'
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                    : 'bg-rose-500/25 border-rose-400 text-rose-200'
                  : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={chaosFail}
            className="px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 font-semibold flex items-center gap-1 cursor-pointer"
            title="Randomly fail 4 nodes"
          >
            <Flame className="w-3.5 h-3.5" /> Chaos
          </button>
          <button
            onClick={healAll}
            className="px-2.5 py-1 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 font-semibold flex items-center gap-1 cursor-pointer"
          >
            <HeartHandshake className="w-3.5 h-3.5" /> Heal
          </button>
          <button
            onClick={() => setCompareMode(!compareMode)}
            className={`px-2.5 py-1 rounded-md font-semibold border flex items-center gap-1 cursor-pointer ${
              compareMode
                ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Scale className="w-3.5 h-3.5" /> Compare Mode
          </button>
          <button
            onClick={startJudgeMode}
            className={`px-2.5 py-1 rounded-md font-semibold border flex items-center gap-1 cursor-pointer ${
              judgeMode.active
                ? 'bg-violet-500/30 border-violet-400 text-violet-100'
                : 'bg-violet-600 hover:bg-violet-500 border-violet-400 text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" /> Judge Mode
          </button>
          <button
            onClick={onOpenFeatures}
            className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5 text-amber-400" /> Field Tools & Morse
          </button>
        </div>
      </div>

      {/* Row 2: Timeline, Playback, Routing Algorithm, Deploy, Role */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-800/80">
        <div className="flex items-center gap-2">
          <button
            onClick={togglePlay}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 cursor-pointer"
            aria-label={isPlaying ? 'Pause simulation' : 'Play simulation'}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <select
            value={simSpeed}
            onChange={(e) => setSimSpeed(Number(e.target.value))}
            aria-label="Simulation speed"
            className="bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-slate-200"
          >
            <option value={1}>1x</option>
            <option value={2}>2x</option>
            <option value={4}>4x</option>
          </select>

          <div className="flex items-center gap-2 ml-1">
            <span className="text-[11px] font-mono text-sky-300">T+{timelineHours}h</span>
            <input
              type="range"
              min={0}
              max={72}
              step={2}
              value={timelineHours}
              onChange={(e) => setTimelineHours(Number(e.target.value))}
              aria-label="Disaster timeline hours"
              className="w-28 sm:w-36 accent-sky-400 cursor-pointer"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <span className="text-[10px] font-bold uppercase text-slate-400">Routing:</span>
            <select
              value={algorithm}
              onChange={(e) => setAlgorithm(e.target.value as RoutingAlgorithm)}
              aria-label="Routing algorithm"
              className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100"
            >
              <option value="priority_multi_metric">Priority Multi-Metric</option>
              <option value="shortest_path">Shortest Path (Dijkstra)</option>
              <option value="battery_aware">Battery-Aware (&gt;15%)</option>
              <option value="store_and_forward">Store-and-Forward (DTN)</option>
              <option value="flood_epidemic">Flood / Epidemic (TTL)</option>
            </select>
          </div>

          <div className="flex items-center gap-1">
            <span className="text-[10px] font-bold uppercase text-slate-400">View:</span>
            <select
              value={userRole}
              onChange={(e) => setUserRole(e.target.value as UserRole)}
              aria-label="User role view"
              className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100"
            >
              <option value="command">Command Center</option>
              <option value="rescuer">Rescuer</option>
              <option value="civilian">Civilian</option>
            </select>
          </div>

          <button
            onClick={() => setDeployKind(deployKind === 'lora_repeater' ? null : 'lora_repeater')}
            className={`px-2 py-1 rounded border flex items-center gap-1 cursor-pointer ${
              deployKind === 'lora_repeater'
                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                : 'bg-slate-900 border-slate-700 text-slate-300'
            }`}
          >
            <Plus className="w-3 h-3" /> LoRa Repeater
          </button>

          <button
            onClick={() => setDeployKind(deployKind === 'drone' ? null : 'drone')}
            className={`px-2 py-1 rounded border flex items-center gap-1 cursor-pointer ${
              deployKind === 'drone'
                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                : 'bg-slate-900 border-slate-700 text-slate-300'
            }`}
          >
            <Plus className="w-3 h-3" /> Drone
          </button>

          <button
            onClick={() => toggleLayer('elevation')}
            className={`px-2 py-1 rounded border flex items-center gap-1 cursor-pointer ${
              showElevationLayer ? 'bg-sky-500/20 border-sky-500/40 text-sky-200' : 'bg-slate-900 border-slate-700 text-slate-400'
            }`}
          >
            <Layers className="w-3 h-3" /> Flood/Elev
          </button>

          <button
            onClick={() => toggleLayer('coverage')}
            className={`px-2 py-1 rounded border flex items-center gap-1 cursor-pointer ${
              showCoverageRadius ? 'bg-sky-500/20 border-sky-500/40 text-sky-200' : 'bg-slate-900 border-slate-700 text-slate-400'
            }`}
          >
            <RotateCcw className="w-3 h-3" /> Range
          </button>
        </div>
      </div>
    </div>
  );
};
