import React, { useState } from 'react';
import { FolderOpen } from 'lucide-react';
import { buzzdetectSettings as copy } from '../../copy/ui';
import { useAppSettings, updateAppSettings } from '../../hooks/useAppSettings';
import { useBuzzdetectEngine } from '../../hooks/useBuzzdetectEngine';
import { openFileDialog } from '../../utils/tauriCommands';

/**
 * The buzzdetect install SeeNote analyzes with: the app, its install folder,
 * or a clone of the repository. App-wide (Application Settings), saved as it's
 * committed. Shows what the install answers: checking, an error, or that it
 * was found by itself.
 */
export default function BuzzdetectAppField() {
  const app = useAppSettings();
  // What's in the box while it's being edited; the engine check follows it.
  const [draft, setDraft] = useState<string | null>(null);
  const engine = useBuzzdetectEngine(draft ?? undefined);
  const commit = (path: string) => {
    const trimmed = path.trim();
    updateAppSettings(s => ({ ...s, buzzdetectAppPath: trimmed || undefined }))
      .finally(() => setDraft(null));
  };
  const browse = async () => {
    const picked = await openFileDialog(engine.appPath || null, []).catch(() => null);
    if (picked) commit(picked);
  };

  return (
    <div>
      <label className="text-gray-400 text-sm block mb-1">{copy.appLabel}</label>
      <div className="flex gap-2">
        <input
          type="text"
          value={draft ?? engine.appPath}
          onChange={e => setDraft(e.target.value)}
          onBlur={() => { if (draft !== null) commit(draft); }}
          onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          placeholder={copy.appPlaceholder}
          className="flex-1 bg-gray-800 border border-gray-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500"
        />
        <button
          type="button"
          onClick={browse}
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
  );
}
