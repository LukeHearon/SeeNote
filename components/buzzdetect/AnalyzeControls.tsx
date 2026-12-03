import React from 'react';
import { Play, Square } from 'lucide-react';
import { buzzdetectPanel as copy } from '../../copy/ui';
import { stageLabel } from '../../utils/buzzdetectAnalysis';
import type { BuzzdetectRunApi } from '../../hooks/useBuzzdetectRun';

interface Props {
  run: BuzzdetectRunApi;
  /** Whether the panel already shows results for this track. */
  hasData: boolean;
}

/**
 * The buzzdetect panel's analysis strip: Analyze this file and the
 * auto-analysis checkbox while the track has no results, a progress bar with
 * Stop while a run goes, and why the last run failed. Nothing once the track
 * has results and no run is going.
 */
export default function AnalyzeControls({ run, hasData }: Props) {
  if (hasData && !run.running && !run.error) return null;

  if (run.running) {
    const pct = run.fraction === null ? null : Math.round(run.fraction * 100);
    return (
      <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-700 rounded px-2 py-1 text-xs text-slate-300 w-80">
        <div className="relative flex-1 h-1.5 rounded bg-slate-700 overflow-hidden" role="progressbar"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined}>
          {pct === null
            ? <div className="absolute inset-y-0 w-1/3 bg-amber-400/70 animate-pulse" />
            : <div className="absolute inset-y-0 left-0 bg-amber-400 transition-[width] duration-300" style={{ width: `${pct}%` }} />}
        </div>
        <span className="w-28 text-right tabular-nums truncate">
          {pct === null || run.stopping ? stageLabel(run.stage) : `${copy.analyzing} ${pct}%`}
        </span>
        <button
          type="button"
          onClick={run.stop}
          disabled={run.stopping}
          className="flex items-center gap-1 text-slate-400 hover:text-white disabled:opacity-40"
          data-tooltip={copy.stopAnalysisTooltip}
        >
          <Square size={11} />
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-1.5">
      {!hasData && (
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={run.analyze}
            disabled={!!run.problem}
            data-tooltip={run.problem ?? copy.analyzeTooltip}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-500/90 hover:bg-amber-400 text-slate-900 text-xs font-medium disabled:opacity-40 disabled:hover:bg-amber-500/90"
          >
            <Play size={11} />
            {copy.analyzeButton}
          </button>
          <label className="flex items-center gap-1.5 text-xs text-slate-400 cursor-pointer select-none" data-tooltip={copy.autoAnalyzeTooltip}>
            <input
              type="checkbox"
              checked={run.autoAnalyze}
              onChange={e => run.setAutoAnalyze(e.target.checked)}
              className="accent-amber-500"
            />
            {copy.autoAnalyzeLabel}
          </label>
        </div>
      )}
      {run.error && <span className="text-red-400 text-xs max-w-md text-center">{run.error}</span>}
      {!hasData && run.problem && !run.error && <span className="text-slate-500 text-xs max-w-md text-center">{run.problem}</span>}
    </div>
  );
}
