import React from 'react';
import { ChevronRight, Sparkles, X } from 'lucide-react';
import { JUDGE_STEPS, useSimStore } from '../store/useSimStore';

export const JudgeBanner: React.FC = () => {
  const judgeMode = useSimStore((s) => s.judgeMode);
  const nextJudgeStep = useSimStore((s) => s.nextJudgeStep);
  const stopJudgeMode = useSimStore((s) => s.stopJudgeMode);

  if (!judgeMode.active) return null;

  const step = JUDGE_STEPS[judgeMode.stepIndex] ?? JUDGE_STEPS[0];

  return (
    <div className="rounded-xl border border-violet-500/60 bg-gradient-to-r from-violet-950/70 via-slate-900/95 to-sky-950/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-lg">
      <div className="space-y-0.5 max-w-3xl">
        <div className="flex items-center gap-2 text-xs font-bold text-violet-300 uppercase tracking-wider">
          <Sparkles className="w-3.5 h-3.5" />
          Judge Mode Walkthrough · Step {judgeMode.stepIndex + 1} / {JUDGE_STEPS.length} — {step.title}
        </div>
        <p className="text-xs sm:text-sm text-slate-100">{step.caption}</p>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={nextJudgeStep}
          className="px-3.5 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
        >
          {step.actionLabel}
          <ChevronRight className="w-4 h-4" />
        </button>
        <button
          onClick={stopJudgeMode}
          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          aria-label="Exit Judge Mode"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
