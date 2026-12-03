import React from 'react';
import { Play, Square } from 'lucide-react';
import { buzzdetectPanel as copy } from '../../copy/ui';
import { stageLabel } from '../../utils/buzzdetectAnalysis';
import type { BuzzdetectRunApi } from '../../hooks/useBuzzdetectRun';

/** The small tab in the panel's top-right corner, left of the pop-out button:
 *  the run's progress, or the prompt to finish a partial analysis. */
const TAB_CLASS = 'flex items-center gap-2 bg-slate-900/90 border border-slate-700 rounded px-2 py-0.5 text-[11px] text-slate-300';

/** A rate as a multiple of real time: "×340", or "×2.5" below ten. */
const formatRate = (r: number) => `×${r >= 10 ? Math.round(r) : r.toFixed(1)}`;

interface Props {
  run: BuzzdetectRunApi;
  /** What the panel shows for this track: nothing, a partial file, or results. */
  results: 'none' | 'partial' | 'complete';
  /** Opens the settings where the analysis settings are chosen. */
  onOpenSettings: () => void;
}

/**
 * The buzzdetect panel's analysis controls, laid over the plot (the panel's
 * `analysis` slot fills it; everything here places itself):
 *
 * - while a run goes, a small tab in the top-right corner with its progress
 *   and Stop, clear of the pop-out button;
 * - with a partial file, the same tab prompting to finish it;
 * - with no results, Analyze this file under the panel's "no activations";
 * - why the last run failed.
 */
export default function AnalyzeControls({ run, results, onOpenSettings }: Props) {
  if (run.running) {
    const pct = run.fraction === null ? null : Math.round(run.fraction * 100);
    return (
      <div data-buzz-ui className={`absolute top-2 right-9 pointer-events-auto ${TAB_CLASS}`}>
        <div className="relative w-16 h-1 rounded bg-slate-700 overflow-hidden" role="progressbar"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined}>
          {pct === null
            ? <div className="absolute inset-y-0 w-1/3 bg-amber-400/70 animate-pulse" />
            : <div className="absolute inset-y-0 left-0 bg-amber-400 transition-[width] duration-300" style={{ width: `${pct}%` }} />}
        </div>
        <span className="tabular-nums whitespace-nowrap">
          {pct === null || run.stopping ? stageLabel(run.stage) : `${copy.analyzing} ${pct}%`}
        </span>
        {run.rate !== null && !run.stopping && (
          <span className="tabular-nums whitespace-nowrap text-slate-500" data-tooltip={copy.rateTooltip}>
            {formatRate(run.rate)}
          </span>
        )}
        <button
          type="button"
          onClick={run.stop}
          disabled={run.stopping}
          className="text-slate-400 hover:text-white disabled:opacity-40"
          data-tooltip={copy.stopAnalysisTooltip}
        >
          <Square size={10} />
        </button>
      </div>
    );
  }

  const button = (label: string) => (
    <button
      type="button"
      onClick={run.analyze}
      disabled={!!run.problem}
      data-tooltip={run.problem ?? copy.analyzeTooltip}
      className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-500/90 hover:bg-amber-400 text-slate-900 text-xs font-medium disabled:opacity-40 disabled:hover:bg-amber-500/90"
    >
      <Play size={11} />
      {label}
    </button>
  );
  const note = run.error
    ? <span className="text-red-400 text-xs max-w-md text-center">{run.error}</span>
    : run.problem && results !== 'complete'
      ? <span className="text-slate-500 text-xs max-w-md text-center">{run.problem}</span>
      : null;

  // Nothing to offer until there are settings to analyze with: say so, and
  // link straight to them, rather than a disabled button.
  if (results === 'none' && run.needsSettings && !run.error) {
    return (
      <div data-buzz-ui className="absolute inset-x-0 top-1/2 mt-4 pointer-events-auto flex justify-center">
        <span className="text-slate-400 text-xs">
          {copy.needsSettingsBefore}
          <button type="button" onClick={onOpenSettings} className="text-amber-400 hover:text-amber-300 underline underline-offset-2">
            {copy.needsSettingsLink}
          </button>
          {copy.needsSettingsAfter}
        </span>
      </div>
    );
  }
  if (results === 'none') {
    return (
      <div data-buzz-ui className="absolute inset-x-0 top-1/2 mt-4 pointer-events-auto flex flex-col items-center gap-1.5">
        {button(copy.analyzeButton)}
        {note}
      </div>
    );
  }
  if (results === 'partial') {
    return (
      <div data-buzz-ui className="absolute top-2 right-9 pointer-events-auto flex flex-col items-end gap-1">
        <div className={TAB_CLASS}>
          <span className="whitespace-nowrap">{copy.partialResults}</span>
          <button
            type="button"
            onClick={run.analyze}
            disabled={!!run.problem}
            data-tooltip={run.problem ?? copy.analyzeTooltip}
            className="flex items-center gap-1 px-1.5 rounded bg-amber-500/90 hover:bg-amber-400 text-slate-900 font-medium whitespace-nowrap disabled:opacity-40 disabled:hover:bg-amber-500/90"
          >
            <Play size={9} />
            {copy.finishAnalysisButton}
          </button>
        </div>
        {note}
      </div>
    );
  }
  return note && run.error
    ? <div data-buzz-ui className="absolute top-2 left-1/2 -translate-x-1/2 pointer-events-auto">{note}</div>
    : null;
}
