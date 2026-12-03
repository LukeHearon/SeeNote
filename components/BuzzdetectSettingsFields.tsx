import React, { useEffect, useState } from 'react';
import { FolderOpen, Lock } from 'lucide-react';
import { buzzdetectSettings as copy, projectBaseFields } from '../copy/ui';
import type { ProjectFormValues } from '../utils/projectForm';
import type { BuzzdetectAnalysisSettings } from '../types';
import { useAppSettings, updateAppSettings } from '../hooks/useAppSettings';
import { useBuzzdetectEngine, useBuzzdetectManifest } from '../hooks/useBuzzdetectEngine';
import { defaultAnalysisSettings, lockToManifest, manifestBlocker } from '../utils/buzzdetectAnalysis';
import { openFileDialog } from '../utils/tauriCommands';
import { resolveInputPath } from '../utils/projectPaths';
import DirectoryField from './DirectoryField';
import BuzzdetectReadingFields from './BuzzdetectReadingFields';
import DraftNumberInput from './DraftNumberInput';

interface Props {
  projectDir: string;
  values: ProjectFormValues;
  onChange: (patch: Partial<ProjectFormValues>) => void;
  /** The user's auto-analysis preference, where there's a project to keep it in. */
  autoAnalyze?: boolean;
  onAutoAnalyzeChange?: (on: boolean) => void;
}

/**
 * The buzzdetect fields of a project: where its results are and how they are
 * read, then the settings SeeNote analyzes a track with. Once the results
 * directory has a manifest, the analysis settings are locked to it, because
 * buzzdetect refuses to add results with different settings to that folder.
 * Shared by Project Settings (its buzzdetect tab) and Create Project.
 */
export default function BuzzdetectSettingsFields({ projectDir, values, onChange, autoAnalyze, onAutoAnalyzeChange }: Props) {
  const app = useAppSettings();
  // The app path is app-wide and saved as it's committed, apart from the
  // project form. `draft` is what's in the box while it's being edited.
  const [draft, setDraft] = useState<string | null>(null);
  const engine = useBuzzdetectEngine(draft ?? undefined);
  const commitAppPath = (path: string) => {
    const trimmed = path.trim();
    updateAppSettings(s => ({ ...s, buzzdetectAppPath: trimmed || undefined }))
      .finally(() => setDraft(null));
  };
  const browseApp = async () => {
    const picked = await openFileDialog(engine.appPath || null, []).catch(() => null);
    if (picked) commitAppPath(picked);
  };

  const resultsDir = values.buzzdetectDir ? resolveInputPath(projectDir, values.buzzdetectDir) : null;
  const { manifest } = useBuzzdetectManifest(resultsDir);
  const blocker = manifestBlocker(manifest);
  const locked = !!manifest && !blocker;
  const analysis = values.buzzdetectAnalysis;
  const setAnalysis = (patch: Partial<BuzzdetectAnalysisSettings>) =>
    analysis && onChange({ buzzdetectAnalysis: { ...analysis, ...patch } });

  // A folder that already has results dictates the settings.
  useEffect(() => {
    if (!locked || !manifest) return;
    const fromManifest = lockToManifest(analysis, manifest);
    if (JSON.stringify(fromManifest) !== JSON.stringify(analysis)) onChange({ buzzdetectAnalysis: fromManifest });
  }, [locked, manifest]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const dtypeLocked = locked ? manifest?.inferenceDtype ?? null : null;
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
    <>
      <div>
        <DirectoryField
          label={projectBaseFields.buzzdetectLabel}
          projectDir={projectDir}
          value={values.buzzdetectDir}
          onChange={v => onChange({ buzzdetectDir: v })}
          placeholder={projectBaseFields.buzzdetectPlaceholder}
          notExistMessage="Directory does not exist."
        />
        <BuzzdetectReadingFields
          trimActivationPrefix={values.buzzdetectTrimActivationPrefix}
          onTrimActivationPrefixChange={v => onChange({ buzzdetectTrimActivationPrefix: v })}
        />
      </div>

      <div className="border border-gray-700 rounded-lg p-4 space-y-4">
        <div>
          <h3 className="text-gray-300 text-sm font-medium flex items-center gap-2">
            {copy.analysisHeading}
            {locked && <Lock size={12} className="text-amber-400" />}
          </h3>
          <p className="text-gray-500 text-xs mt-1">{copy.analysisIntro}</p>
        </div>

        <div>
          <label className="text-gray-400 text-sm block mb-1">{copy.appLabel}</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={draft ?? engine.appPath}
              onChange={e => setDraft(e.target.value)}
              onBlur={() => { if (draft !== null) commitAppPath(draft); }}
              onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
              placeholder={copy.appPlaceholder}
              className={`flex-1 ${inputClass}`}
            />
            <button
              type="button"
              onClick={browseApp}
              className="bg-gray-700 hover:bg-gray-600 text-white px-3 py-2 rounded-lg transition-colors"
              title={copy.browse}
            >
              <FolderOpen size={16} />
            </button>
          </div>
          <p className="text-xs mt-1">
            {engine.loading ? <span className="text-gray-500">{copy.appChecking}</span>
              : engine.error ? <span className="text-red-400">{engine.error}</span>
              : <span className="text-gray-500">
                  {engine.autoDetected && !app?.buzzdetectAppPath ? `${copy.appAutoDetected}. ` : ''}{copy.appHint}
                </span>}
          </p>
        </div>

        {!resultsDir && <p className="text-amber-400 text-xs">{copy.noDirectory}</p>}
        {blocker && <p className="text-red-400 text-xs">{blocker}</p>}
        {locked && <p className="text-amber-400/90 text-xs">{copy.locked}</p>}

        <div>
          <label className="text-gray-400 text-sm block mb-1">{copy.modelLabel}</label>
          <select
            value={analysis?.modelname ?? ''}
            disabled={locked || engine.models.length === 0}
            onChange={e => {
              const m = engine.models.find(x => x.name === e.target.value);
              onChange({ buzzdetectAnalysis: m ? defaultAnalysisSettings(m) : null });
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

        {onAutoAnalyzeChange && (
          <label className="flex items-start gap-2 cursor-pointer select-none border-t border-gray-700/70 pt-3">
            <input
              type="checkbox"
              checked={!!autoAnalyze}
              onChange={e => onAutoAnalyzeChange(e.target.checked)}
              className="mt-0.5 accent-blue-500"
            />
            <span>
              <span className="block text-sm text-gray-200">{copy.autoAnalyzeLabel}</span>
              <span className="block text-xs text-gray-500 mt-0.5">{copy.autoAnalyzeHint}</span>
            </span>
          </label>
        )}
      </div>
    </>
  );
}
