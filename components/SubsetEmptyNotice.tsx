import { Scissors } from 'lucide-react';
import type { BuzzdetectApi } from '../hooks/useBuzzdetect';
import type { SubsetTimelineApi } from '../hooks/useSubsetTimeline';
import { MinDetectionRateInput, SubsetThresholdInput } from './buzzdetect/SubsetInputs';
import { buzzdetectPanel as copy, neuronPalette } from '../copy/ui';

const FIELD_CLASS = 'pointer-events-auto w-16 bg-slate-900 border border-slate-600 rounded px-1.5 py-0.5 text-sm text-right font-mono text-[#e65161] placeholder:text-[#e65161]/40 outline-none focus:border-[#e65161]';

/**
 * Laid over the spectrogram when a subset is on but kept no audio, so an empty
 * track reads as "your criteria matched nothing" rather than a broken file.
 * Shows the values doing the cutting, editable in place, and offers the way
 * out directly, as the file tree does for its filters.
 */
export default function SubsetEmptyNotice({ buzzdetect: b, subset }: {
  buzzdetect: BuzzdetectApi;
  subset: SubsetTimelineApi;
}) {
  const criteria = subset.subsetCriteria;
  if (!criteria) return null;
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none">
      <div className="flex flex-col items-center text-center text-slate-500 px-4">
        <Scissors size={28} className="mb-2 opacity-50" />
        <p className="text-lg font-medium">{copy.subsetEmptyTitle}</p>
        <p className="text-sm">{copy.subsetEmptyHint}</p>
        <div className="mt-3 flex flex-col items-end gap-1 text-sm text-slate-400">
          {criteria.mode === 'detectionRate' ? (
            <label className="flex items-center gap-2">
              {neuronPalette.subsetMinRateLabel}
              <MinDetectionRateInput
                value={b.buzzdetectMinDetectionRate}
                onChange={b.setBuzzdetectMinDetectionRate}
                className={FIELD_CLASS}
              />
            </label>
          ) : criteria.neurons.map(n => (
            <label key={n} className="flex items-center gap-2">
              <span className="truncate max-w-[16rem]">{n}</span>
              <span className="text-slate-600">{neuronPalette.settingsSubsetThreshold}</span>
              <SubsetThresholdInput
                value={b.buzzdetectSubsetThresholds[n] ?? null}
                onCommit={(v) => b.handleBuzzdetectSubsetThresholdChange(n, v)}
                className={FIELD_CLASS}
              />
            </label>
          ))}
        </div>
        <button
          type="button"
          onClick={() => b.setBuzzdetectSubsetEnabled(false)}
          className="pointer-events-auto mt-3 px-3 py-1 rounded text-sm text-slate-200 bg-slate-700 hover:bg-slate-600 transition-colors"
        >
          {copy.subsetTurnOff}
        </button>
      </div>
    </div>
  );
}
