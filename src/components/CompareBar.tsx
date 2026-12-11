import React from 'react';
import { Scale, X } from 'lucide-react';
import { useSimStore } from '../store/useSimStore';

export const CompareBar: React.FC = () => {
  const compareMode = useSimStore((s) => s.compareMode);
  const setCompareMode = useSimStore((s) => s.setCompareMode);
  const metrics = useSimStore((s) => s.metrics);
  const cellularMetrics = useSimStore((s) => s.cellularMetrics);
  const links = useSimStore((s) => s.links);
  const cellularLinks = useSimStore((s) => s.cellularLinks);

  if (!compareMode) return null;

  return (
    <div className="control-panel rounded-xl p-3.5 border-sky-500/50 bg-sky-950/20">
      <div className="flex items-center justify-between mb-2.5">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
          <Scale className="w-4 h-4" />
          Compare Mode: Traditional Cellular-Only vs. LIFELINE Resilient Mesh
        </div>
        <button
          onClick={() => setCompareMode(false)}
          className="text-slate-400 hover:text-slate-200 cursor-pointer"
          aria-label="Close Compare Mode"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="rounded-lg bg-rose-950/30 border border-rose-500/40 p-3 space-y-1.5">
          <div className="font-bold text-rose-300 flex items-center justify-between">
            <span>Traditional Cellular-Only Network</span>
            <span className="font-mono text-sm">{cellularMetrics.resilienceScore}/100</span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-[11px]">
            <div>
              <div className="text-slate-400">Pop. Covered</div>
              <div className="font-bold text-rose-200">{cellularMetrics.populationCoveredPct}%</div>
            </div>
            <div>
              <div className="text-slate-400">Isolated Clusters</div>
              <div className="font-bold text-rose-200">{cellularMetrics.isolatedClusters.length}</div>
            </div>
            <div>
              <div className="text-slate-400">Active Links</div>
              <div className="font-bold text-rose-200">{cellularLinks.length}</div>
            </div>
          </div>
        </div>

        <div className="rounded-lg bg-emerald-950/30 border border-emerald-500/40 p-3 space-y-1.5">
          <div className="font-bold text-emerald-300 flex items-center justify-between">
            <span>LIFELINE Multi-Band Mesh + DTN</span>
            <span className="font-mono text-sm">{metrics.resilienceScore}/100</span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-[11px]">
            <div>
              <div className="text-slate-400">Pop. Covered</div>
              <div className="font-bold text-emerald-200">{metrics.populationCoveredPct}%</div>
            </div>
            <div>
              <div className="text-slate-400">Isolated Clusters</div>
              <div className="font-bold text-emerald-200">{metrics.isolatedClusters.length}</div>
            </div>
            <div>
              <div className="text-slate-400">Active Links</div>
              <div className="font-bold text-emerald-200">{links.length}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
