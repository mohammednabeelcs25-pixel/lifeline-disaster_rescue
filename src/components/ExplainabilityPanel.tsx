import React, { useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Cpu, Play, Radio, ShieldAlert, SkipForward } from 'lucide-react';
import { useSimStore } from '../store/useSimStore';
import { RADIO_SPECS } from '../engine/radios';

export const ExplainabilityPanel: React.FC = () => {
  const messages = useSimStore((s) => s.messages);
  const selectedMessageId = useSimStore((s) => s.selectedMessageId);
  const selectMessage = useSimStore((s) => s.selectMessage);
  const narrationLog = useSimStore((s) => s.narrationLog);
  const metrics = useSimStore((s) => s.metrics);

  const [replayStep, setReplayStep] = useState<number | null>(null);

  const msg = messages.find((m) => m.id === selectedMessageId) ?? messages[0];

  const handleReplay = () => {
    if (!msg) return;
    const steps = msg.explanation.algorithmSteps;
    if (steps.length === 0) return;
    if (replayStep === null || replayStep >= steps.length - 1) {
      setReplayStep(0);
    } else {
      setReplayStep(replayStep + 1);
    }
  };

  return (
    <div className="flex flex-col gap-3 h-full">
      {/* Why This Route? */}
      <div className="control-panel rounded-xl p-3.5 flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1.5">
            <Cpu className="w-4 h-4" />
            Why This Route? (Explainable AI)
          </h2>
          {msg && (
            <button
              onClick={handleReplay}
              className="px-2 py-1 rounded text-[11px] font-semibold bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 flex items-center gap-1 cursor-pointer"
            >
              {replayStep === null ? <Play className="w-3 h-3" /> : <SkipForward className="w-3 h-3" />}
              {replayStep === null ? 'Replay Decision' : `Step ${replayStep + 1}/${msg.explanation.algorithmSteps.length}`}
            </button>
          )}
        </div>

        {!msg ? (
          <p className="text-xs text-slate-400">
            Send a message or click <span className="text-rose-400 font-semibold">One-Tap SOS</span> to inspect live
            routing decisions, channel fallback, and payload adaptation.
          </p>
        ) : (
          <div className="flex flex-col gap-2 text-xs">
            <div className="flex items-center justify-between gap-2 bg-slate-900/90 border border-slate-700/80 rounded-lg px-2.5 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40">
                  {msg.priority}
                </span>
                <span className="font-mono font-semibold text-slate-100">{msg.id}</span>
                <span className="text-slate-400 truncate">{msg.explanation.headline}</span>
              </div>
              <span
                className="px-2 py-0.5 rounded text-[10px] font-bold uppercase shrink-0"
                style={{
                  backgroundColor: `${RADIO_SPECS[msg.channel].color}22`,
                  color: RADIO_SPECS[msg.channel].color,
                  border: `1px solid ${RADIO_SPECS[msg.channel].color}55`,
                }}
              >
                {RADIO_SPECS[msg.channel].shortLabel}
              </span>
            </div>

            <p className="text-slate-200 leading-relaxed">{msg.explanation.summary}</p>

            {/* Graceful Degradation / Payload Adaptation */}
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5 text-amber-200 flex items-start gap-2">
              <Radio className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-400" />
              <div>
                <span className="font-semibold">Payload Adaptation: </span>
                {msg.adaptation.summary}
              </div>
            </div>

            {/* Key stats */}
            <div className="grid grid-cols-3 gap-1.5 text-[11px]">
              <div className="bg-slate-900/80 rounded px-2 py-1 border border-slate-800">
                <div className="text-slate-400">Est. Delay</div>
                <div className="font-bold text-slate-100">{msg.explanation.estimatedDelaySec}s</div>
              </div>
              <div className="bg-slate-900/80 rounded px-2 py-1 border border-slate-800">
                <div className="text-slate-400">Delivery Prob.</div>
                <div className="font-bold text-emerald-400">{msg.explanation.deliveryProbabilityPct}%</div>
              </div>
              <div className="bg-slate-900/80 rounded px-2 py-1 border border-slate-800">
                <div className="text-slate-400">State</div>
                <div className="font-bold text-sky-300 uppercase">{msg.state.replace('_', ' ')}</div>
              </div>
            </div>

            {/* Replay Decision Steps */}
            {replayStep !== null && (
              <div className="bg-sky-950/40 border border-sky-500/40 rounded-lg p-2 space-y-1">
                <div className="text-[10px] font-bold uppercase text-sky-300">Decision Replay Trace</div>
                {msg.explanation.algorithmSteps.slice(0, replayStep + 1).map((step, i) => (
                  <div key={i} className="text-[11px] text-slate-200 flex items-start gap-1.5">
                    <span className="text-sky-400 font-mono">{i + 1}.</span>
                    <span>{step}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Rejected Alternatives */}
            {msg.explanation.rejectedAlternatives.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-bold uppercase text-slate-400">Rejected Alternatives</div>
                {msg.explanation.rejectedAlternatives.map((alt, idx) => (
                  <div key={idx} className="text-[11px] text-slate-300 flex items-start gap-1.5">
                    <AlertCircle className="w-3 h-3 text-rose-400 mt-0.5 shrink-0" />
                    <span>
                      <span className="font-semibold text-slate-200">{alt.channelOrPath}:</span> {alt.reason}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Contingency */}
            <div className="text-[11px] text-slate-400 border-t border-slate-800 pt-1.5">
              <span className="font-semibold text-slate-300">Contingency: </span>
              {msg.explanation.contingency}
            </div>

            {/* Hop-by-hop timeline */}
            {msg.hops.length > 0 && (
              <div className="space-y-1 border-t border-slate-800 pt-1.5">
                <div className="text-[10px] font-bold uppercase text-slate-400">Hop-by-Hop Timeline</div>
                <div className="max-h-28 overflow-y-auto space-y-1 pr-1">
                  {msg.hops.map((h) => (
                    <div key={h.step} className="text-[11px] flex items-center gap-1.5 text-slate-300">
                      <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                      <span className="font-mono text-slate-400">T+{h.timestampSimSec}s</span>
                      <span className="font-semibold">{h.fromNodeId}</span>
                      <ArrowRight className="w-3 h-3 text-slate-500" />
                      <span className="font-semibold">{h.toNodeId}</span>
                      <span className="text-amber-300">({RADIO_SPECS[h.radio].shortLabel})</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Disconnected Clusters & SPOF Recommendations */}
      <div className="control-panel rounded-xl p-3.5 space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
          <ShieldAlert className="w-4 h-4" />
          Topology & Recommendations
        </h3>
        {metrics.isolatedClusters.length > 0 ? (
          <div className="space-y-1">
            {metrics.isolatedClusters.map((c, idx) => (
              <div key={idx} className="text-xs bg-rose-500/10 border border-rose-500/30 rounded px-2 py-1 text-rose-200">
                <span className="font-semibold">{c.label}</span> — {c.population} people cut off
              </div>
            ))}
          </div>
        ) : (
          <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded px-2 py-1">
            All operational nodes connected to Rescue HQ.
          </div>
        )}
        <div className="space-y-1">
          {metrics.recommendations.map((rec, idx) => (
            <div key={idx} className="text-[11px] text-slate-300">
              • {rec}
            </div>
          ))}
        </div>
      </div>

      {/* Live Message & Event Log */}
      <div className="control-panel rounded-xl p-3.5 flex-1 min-h-[160px] flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">Live Message & Event Log</h3>
          <span className="text-[11px] text-slate-400">{messages.length} msgs</span>
        </div>

        {messages.length > 0 && (
          <div className="flex gap-1 overflow-x-auto pb-1">
            {messages.slice(0, 8).map((m) => (
              <button
                key={m.id}
                onClick={() => {
                  selectMessage(m.id);
                  setReplayStep(null);
                }}
                className={`px-2 py-1 rounded text-[11px] font-mono shrink-0 border cursor-pointer ${
                  msg?.id === m.id
                    ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                    : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                {m.id} ({m.priority})
              </button>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-y-auto space-y-1.5 max-h-44 pr-1">
          {narrationLog.map((entry) => (
            <div
              key={entry.id}
              className={`text-[11px] px-2 py-1 rounded border-l-2 bg-slate-900/70 ${
                entry.level === 'critical'
                  ? 'border-rose-500 text-rose-200'
                  : entry.level === 'warn'
                    ? 'border-amber-500 text-amber-200'
                    : entry.level === 'success'
                      ? 'border-emerald-500 text-emerald-200'
                      : 'border-sky-500 text-slate-300'
              }`}
            >
              <span className="font-mono text-slate-500 mr-1.5">[{entry.simSec}s]</span>
              {entry.text}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
