import React from 'react';
import { Lock } from 'lucide-react';
import { buzzdetectSettings as copy } from '../../copy/ui';
import type { BuzzdetectAnalysisSettings } from '../../types';
import { useBuzzdetectEngine } from '../../hooks/useBuzzdetectEngine';
import { defaultAnalysisSettings, type LockingManifest } from '../../utils/buzzdetectAnalysis';
import DraftNumberInput from '../DraftNumberInput';

interface Props {
  /** null until a model is chosen. */
  analysis: BuzzdetectAnalysisSettings | null;
  onChange: (analysis: BuzzdetectAnalysisSettings | null) => void;
  /** The results folder's manifest when it locks these settings; the caller
   *  has already made `analysis` match it (lockToManifest). */
  locked: LockingManifest | null;
  /** Notes about where results go, above the fields. */
  notes?: React.ReactNode;
  /** More settings at the bottom of the block. */
  children?: React.ReactNode;
}

/**
 * The "Analysis settings" block: the model (from the buzzdetect install set in
 * Application Settings), the classes out, gain, decoding, GPU, precision and
 * priority. Shared by a project's buzzdetect tab and the Single File settings.
 */
export default function BuzzdetectAnalysisFields({ analysis, onChange, locked: lockedBy, notes, children }: Props) {
  const engine = useBuzzdetectEngine();
  const locked = !!lockedBy;
  const setAnalysis = (patch: Partial<BuzzdetectAnalysisSettings>) => analysis && onChange({ ...analysis, ...patch });

  const model = engine.models.find(m => m.name === analysis?.modelname);
  const classes = model?.classes ?? analysis?.classesOut ?? [];
  const toggleClass = (c: string) => {
    if (!analysis) return;
    const on = new Set(analysis.classesOut);
    if (on.has(c)) on.delete(c); else on.add(c);
    setAnalysis({ classesOut: classes.filter(x => on.has(x)) });
  };
  const allOn = !!analysis && classes.length > 0 && classes.every(c => analysis.classesOut.includes(c));
  // The number format is locked once a run has recorded it: fp16 pins the GPU
  // and reduced precision, fp32 rules reduced precision out.
  const dtypeLocked = lockedBy?.inferenceDtype ?? null;
  const checkbox = (
    label: string, hint: string, checked: boolean, disabled: boolean, onToggle: (on: boolean) => void,
  ) => (
    <label className={`flex items-start gap-2 select-none ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={e => onToggle(e.target.checked)}
        className="mt-0.5 accent-blue-500"
      />
      <span>
        <span className="block text-sm text-gray-200">{label}</span>
        <span className="block text-xs text-gray-500 mt-0.5">{hint}</span>
      </span>
    </label>
  );

  const inputClass = 'bg-gray-800 border border-gray-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500 disabled:opacity-60';

  return (
    <div className="border border-gray-700 rounded-lg p-4 space-y-4">
      <div>
        <h3 className="text-gray-300 text-sm font-medium flex items-center gap-2">
          {copy.analysisHeading}
          {locked && <Lock size={12} className="text-amber-400" />}
        </h3>
        <p className="text-gray-500 text-xs mt-1">{copy.analysisIntro}</p>
        {!engine.loading && (engine.error || !engine.appPath) && (
          <p className="text-amber-400 text-xs mt-1">{engine.error ? `${engine.error} ` : ''}{copy.appInApplicationSettings}</p>
        )}
      </div>

      {notes}
      {locked && <p className="text-amber-400/90 text-xs">{copy.locked}</p>}

        <div>
          <label className="text-gray-400 text-sm block mb-1">{copy.modelLabel}</label>
          <select
            value={analysis?.modelname ?? ''}
            disabled={locked || engine.models.length === 0}
            onChange={e => {
              const m = engine.models.find(x => x.name === e.target.value);
              onChange(m ? defaultAnalysisSettings(m) : null);
            }}
            className={`w-full ${inputClass}`}
          >
            <option value="">{copy.modelChoose}</option>
            {engine.models.map(m => <option key={m.name} value={m.name}>{m.name}</option>)}
            {analysis?.modelname && !model && !engine.loading && (
              <option value={analysis.modelname}>{analysis.modelname} {copy.modelMissing}</option>
            )}
          </select>
          {model?.description && <p className="text-gray-500 text-xs mt-1">{model.description}</p>}
        </div>

        {analysis && (
          <>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-gray-400 text-sm">{copy.classesLabel}</label>
                {!locked && classes.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setAnalysis({ classesOut: allOn ? [] : [...classes] })}
                    className="text-xs text-blue-400 hover:text-blue-300"
                  >
                    {copy.classesAll}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                {classes.map(c => (
                  <label key={c} className={`flex items-center gap-2 text-sm text-gray-200 select-none ${locked ? 'opacity-60' : 'cursor-pointer'}`}>
                    <input
                      type="checkbox"
                      checked={analysis.classesOut.includes(c)}
                      disabled={locked}
                      onChange={() => toggleClass(c)}
                      className="accent-blue-500"
                    />
                    {c}
                  </label>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <label className="text-gray-400 text-sm block">{copy.gainLabel}</label>
                <p className="text-gray-600 text-xs">{copy.gainHelp}</p>
              </div>
              {locked
                ? <span className="text-gray-300 text-sm w-20 text-right">{analysis.gain}</span>
                : <DraftNumberInput
                    value={analysis.gain}
                    onCommit={v => { if (v !== null && v > 0) setAnalysis({ gain: v }); }}
                    min={0.0001}
                    className={`w-20 ${inputClass}`}
                  />}
            </div>

            {checkbox(copy.fullQualityLabel, copy.fullQualityHint, analysis.fullQualityDecode, locked,
              on => setAnalysis({ fullQualityDecode: on }))}
            {checkbox(copy.gpuLabel, engine.gpu ? copy.gpuHint : copy.gpuUnavailable, !!analysis.useGpu,
              dtypeLocked === 'fp16' || (!engine.gpu && !analysis.useGpu),
              on => setAnalysis(on ? { useGpu: true } : { useGpu: false, fp16: false }))}
            {checkbox(copy.fp16Label, model && !model.hasFp16 ? copy.fp16Unavailable : copy.fp16Hint, !!analysis.fp16,
              !!dtypeLocked || !analysis.useGpu || (!!model && !model.hasFp16 && !analysis.fp16),
              on => setAnalysis({ fp16: on }))}
            {checkbox(copy.lowPriorityLabel, copy.lowPriorityHint, !!analysis.lowPriority, false,
              on => setAnalysis({ lowPriority: on }))}
          </>
        )}

      {children}
    </div>
  );
}
