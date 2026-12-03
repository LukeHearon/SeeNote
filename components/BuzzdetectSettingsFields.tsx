import React, { useEffect } from 'react';
import { buzzdetectSettings as copy, projectBaseFields } from '../copy/ui';
import type { ProjectFormValues } from '../utils/projectForm';
import { useBuzzdetectManifest } from '../hooks/useBuzzdetectEngine';
import { lockToManifest, manifestBlocker } from '../utils/buzzdetectAnalysis';
import { resolveInputPath } from '../utils/projectPaths';
import DirectoryField from './DirectoryField';
import BuzzdetectReadingFields from './BuzzdetectReadingFields';
import BuzzdetectAnalysisFields from './buzzdetect/BuzzdetectAnalysisFields';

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
  const resultsDir = values.buzzdetectDir ? resolveInputPath(projectDir, values.buzzdetectDir) : null;
  const { manifest } = useBuzzdetectManifest(resultsDir);
  const blocker = manifestBlocker(manifest);
  const locked = manifest && !blocker ? manifest : null;
  const analysis = values.buzzdetectAnalysis;

  // A folder that already has results dictates the settings.
  useEffect(() => {
    if (!locked) return;
    const fromManifest = lockToManifest(analysis, locked);
    if (JSON.stringify(fromManifest) !== JSON.stringify(analysis)) onChange({ buzzdetectAnalysis: fromManifest });
  }, [locked]); // eslint-disable-line react-hooks/exhaustive-deps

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

      <BuzzdetectAnalysisFields
        analysis={analysis}
        onChange={a => onChange({ buzzdetectAnalysis: a })}
        locked={locked}
        notes={<>
          {!resultsDir && <p className="text-amber-400 text-xs">{copy.noDirectory}</p>}
          {blocker && <p className="text-red-400 text-xs">{blocker}</p>}
        </>}
      >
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
      </BuzzdetectAnalysisFields>
    </>
  );
}
