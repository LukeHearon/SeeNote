import React from 'react';
import { projectBaseFields, projectSettingsModal } from '../copy/ui';
import type { SingleFileSettings } from '../types';
import { updateAppSettings, useAppSettings } from '../hooks/useAppSettings';
import { withSingleFileSettings } from '../utils/appSettings';
import FilenameTimeFields from './FilenameTimeFields';
import BuzzdetectReadingFields from './BuzzdetectReadingFields';
import BuzzdetectAnalysisFields from './buzzdetect/BuzzdetectAnalysisFields';
import { buzzdetectSettings } from '../copy/ui';

/**
 * Single-file mode's reading settings — the same fields a project carries in
 * Project Settings, kept app-wide here since a lone file has no project.
 * Persisted on every change, like the rest of the application settings.
 */
export default function SingleFileSettingsFields() {
  const app = useAppSettings();
  if (!app) return null;
  const s = app.singleFile ?? {};
  const set = (patch: Partial<SingleFileSettings>) => updateAppSettings(prev => withSingleFileSettings(prev, patch));

  return (
    <>
      <p className="text-xs text-gray-500">{projectSettingsModal.singleFileIntro}</p>

      <FilenameTimeFields
        format={s.filenameTimeFormat ?? ''}
        offsetSeparator={s.filenameTimeOffsetSeparator ?? ''}
        onFormatChange={v => set({ filenameTimeFormat: v.trim() ? v : undefined })}
        onOffsetSeparatorChange={v => set({ filenameTimeOffsetSeparator: v.trim() ? v : undefined })}
      />

      <div>
        <span className="text-gray-400 text-xs font-medium uppercase tracking-wider">{projectBaseFields.buzzdetectSectionLabel}</span>
        <BuzzdetectReadingFields
          trimActivationPrefix={s.buzzdetectTrimActivationPrefix ?? true}
          onTrimActivationPrefixChange={v => set({ buzzdetectTrimActivationPrefix: v })}
        />
      </div>

      <BuzzdetectAnalysisFields
        analysis={s.buzzdetectAnalysis ?? null}
        onChange={a => set({ buzzdetectAnalysis: a ?? undefined })}
        locked={null}
      >
        <label className="flex items-start gap-2 cursor-pointer select-none border-t border-gray-700/70 pt-3">
          <input
            type="checkbox"
            checked={s.buzzdetectSaveResults ?? true}
            onChange={e => set({ buzzdetectSaveResults: e.target.checked })}
            className="mt-0.5 accent-blue-500"
          />
          <span>
            <span className="block text-sm text-gray-200">{buzzdetectSettings.saveResultsLabel}</span>
            <span className="block text-xs text-gray-500 mt-0.5">{buzzdetectSettings.saveResultsHint}</span>
          </span>
        </label>
      </BuzzdetectAnalysisFields>
    </>
  );
}
