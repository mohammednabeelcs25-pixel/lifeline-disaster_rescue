import React from 'react';
import { Battery, BatteryCharging, Power, Radio, Send, Shield, ZapOff } from 'lucide-react';
import { useSimStore } from '../store/useSimStore';
import { getBatterySaverAdvice } from '../engine/powerModel';
import { RADIO_SPECS } from '../engine/radios';
import type { NodeStatus } from '../types/network';

export const NodeInspector: React.FC = () => {
  const nodes = useSimStore((s) => s.nodes);
  const selectedNodeId = useSimStore((s) => s.selectedNodeId);
  const setNodeStatus = useSimStore((s) => s.setNodeStatus);
  const drainNodeBattery = useSimStore((s) => s.drainNodeBattery);
  const toggleNodeRadio = useSimStore((s) => s.toggleNodeRadio);
  const togglePowerSaving = useSimStore((s) => s.togglePowerSaving);
  const triggerOneTapSOS = useSimStore((s) => s.triggerOneTapSOS);

  const node = nodes.find((n) => n.id === selectedNodeId);

  if (!node) {
    return (
      <div className="control-panel rounded-xl p-3.5 text-xs text-slate-400">
        Click any node on the map to inspect radios, battery, and failure controls.
      </div>
    );
  }

  const advice = getBatterySaverAdvice(node);
  const statuses: { value: NodeStatus; label: string }[] = [
    { value: 'ok', label: 'OK' },
    { value: 'degraded', label: 'Degrade' },
    { value: 'dead', label: 'Kill' },
    { value: 'flooded', label: 'Flood' },
  ];

  return (
    <div className="control-panel rounded-xl p-3.5 space-y-3 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-bold text-sm text-slate-100">{node.label}</div>
          <div className="text-[11px] text-slate-400 font-mono">
            {node.id} · {node.zone.toUpperCase()} · {node.elevationM}m elev · {node.population} pop
          </div>
        </div>
        <button
          onClick={() => triggerOneTapSOS(node.id)}
          className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold flex items-center gap-1 cursor-pointer shrink-0"
        >
          <Send className="w-3 h-3" />
          SOS
        </button>
      </div>

      {/* Status controls */}
      <div className="grid grid-cols-4 gap-1.5">
        {statuses.map((st) => (
          <button
            key={st.value}
            onClick={() => setNodeStatus(node.id, st.value)}
            className={`py-1.5 rounded font-semibold border cursor-pointer ${
              node.status === st.value
                ? st.value === 'ok'
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                  : 'bg-rose-500/20 border-rose-400 text-rose-200'
                : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
            }`}
          >
            {st.label}
          </button>
        ))}
      </div>

      {/* Battery & Power */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-semibold text-slate-200">
            {node.powerSource === 'solar' ? (
              <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Battery className="w-3.5 h-3.5 text-sky-400" />
            )}
            Battery: {node.batteryPct.toFixed(0)}% ({node.powerSource.replace('_', ' ')})
          </span>
          <button
            onClick={() => togglePowerSaving(node.id)}
            className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
              node.powerSavingMode
                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                : 'bg-slate-800 border-slate-700 text-slate-400'
            }`}
          >
            {node.powerSavingMode ? 'ECO ON' : 'ECO OFF'}
          </button>
        </div>

        <input
          type="range"
          min={0}
          max={100}
          value={node.batteryPct}
          onChange={(e) => drainNodeBattery(node.id, Number(e.target.value))}
          aria-label="Node battery percentage"
          className="w-full accent-sky-400 cursor-pointer"
        />

        <div className="text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-500/20 rounded px-2 py-1">
          <span className="font-semibold">Battery-Saver Advisor: </span>
          {advice.recommendation}
        </div>
      </div>

      {/* Radios toggle */}
      <div className="space-y-1.5">
        <div className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
          <Radio className="w-3 h-3" /> Installed Radios (click to toggle)
        </div>
        <div className="flex flex-wrap gap-1.5">
          {node.radios.map((r) => {
            const enabled = !node.disabledRadios.includes(r);
            return (
              <button
                key={r}
                onClick={() => toggleNodeRadio(node.id, r)}
                className={`px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer flex items-center gap-1 ${
                  enabled
                    ? 'bg-slate-900 border-slate-600 text-slate-100'
                    : 'bg-slate-950 border-slate-800 text-slate-500 line-through'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: enabled ? RADIO_SPECS[r].color : '#475569' }}
                />
                {RADIO_SPECS[r].shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {node.notes && (
        <div className="text-[11px] text-slate-400 flex items-start gap-1.5">
          <Shield className="w-3.5 h-3.5 mt-0.5 text-slate-500 shrink-0" />
          <span>{node.notes}</span>
        </div>
      )}

      <div className="flex gap-1.5 pt-1">
        <button
          onClick={() => drainNodeBattery(node.id, 10)}
          className="flex-1 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center justify-center gap-1 cursor-pointer"
        >
          <ZapOff className="w-3 h-3 text-amber-400" /> Drain to 10%
        </button>
        <button
          onClick={() => {
            setNodeStatus(node.id, 'ok');
            drainNodeBattery(node.id, 100);
          }}
          className="flex-1 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center justify-center gap-1 cursor-pointer"
        >
          <Power className="w-3 h-3 text-emerald-400" /> Restore 100%
        </button>
      </div>
    </div>
  );
};
