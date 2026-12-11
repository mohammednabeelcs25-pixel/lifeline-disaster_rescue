import React from 'react';
import { Activity, AlertTriangle, Radio, ShieldCheck, Users, Zap } from 'lucide-react';
import { useSimStore } from '../store/useSimStore';

export const MetricsBar: React.FC = () => {
  const metrics = useSimStore((s) => s.metrics);
  const cellularMetrics = useSimStore((s) => s.cellularMetrics);
  const compareMode = useSimStore((s) => s.compareMode);
  const timelineHours = useSimStore((s) => s.timelineHours);
  const weather = useSimStore((s) => s.weather);

  const active = compareMode ? cellularMetrics : metrics;

  const scoreColor =
    active.resilienceScore >= 80
      ? 'text-emerald-400'
      : active.resilienceScore >= 50
        ? 'text-amber-400'
        : 'text-rose-400';

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
      <div className="control-panel rounded-lg px-3 py-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>Resilience Score</span>
          <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
        </div>
        <div className={`text-xl font-bold ${scoreColor}`}>{active.resilienceScore}/100</div>
      </div>

      <div className="control-panel rounded-lg px-3 py-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>Nodes Alive</span>
          <Radio className="w-3.5 h-3.5 text-emerald-400" />
        </div>
        <div className="text-xl font-bold text-slate-100">{active.nodesAlivePct}%</div>
      </div>

      <div className="control-panel rounded-lg px-3 py-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>Pop. Covered</span>
          <Users className="w-3.5 h-3.5 text-cyan-400" />
        </div>
        <div className="text-xl font-bold text-slate-100">{active.populationCoveredPct}%</div>
      </div>

      <div className="control-panel rounded-lg px-3 py-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>Clusters / SPOFs</span>
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
        </div>
        <div className="text-xl font-bold text-slate-100">
          {active.connectedComponents}{' '}
          <span className="text-xs font-normal text-amber-300">({active.articulationNodeIds.length} SPOF)</span>
        </div>
      </div>

      <div className="control-panel rounded-lg px-3 py-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>Avg / P95 Delay</span>
          <Activity className="w-3.5 h-3.5 text-violet-400" />
        </div>
        <div className="text-xl font-bold text-slate-100">
          {active.avgDelaySec}s <span className="text-xs font-normal text-slate-400">/ {active.p95DelaySec}s</span>
        </div>
      </div>

      <div className="control-panel rounded-lg px-3 py-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>1st SOS Contact</span>
          <Zap className="w-3.5 h-3.5 text-rose-400" />
        </div>
        <div className="text-xl font-bold text-slate-100">
          {active.timeToFirstContactSec !== null ? `${active.timeToFirstContactSec}s` : '—'}
        </div>
      </div>

      <div className="control-panel rounded-lg px-3 py-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400">
          <span>Timeline / Flood</span>
          <span className="text-[10px] font-mono text-sky-400">T+{timelineHours}h</span>
        </div>
        <div className="text-sm font-semibold text-slate-200 mt-1">
          {weather.floodLevelM > 0 ? `${weather.floodLevelM}m surge` : 'Dry'} · {weather.windSpeedKmH} km/h
        </div>
      </div>
    </div>
  );
};
