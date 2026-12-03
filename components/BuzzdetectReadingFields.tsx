import React from 'react';
import { projectBaseFields } from '../copy/ui';

interface Props {
  trimActivationPrefix: boolean;
  onTrimActivationPrefixChange: (v: boolean) => void;
}

/**
 * How a buzzdetect CSV is read — whether `activation_` is trimmed from column
 * names. Edited for a project in its settings, and for single-file mode in the
 * application settings. (The frame length is not a setting: it comes from the
 * results folder's manifest, or else the rows' spacing.)
 */
export default function BuzzdetectReadingFields({ trimActivationPrefix, onTrimActivationPrefixChange }: Props) {
  return (
    <label className="flex items-start gap-2 cursor-pointer select-none mt-3">
      <input
        type="checkbox"
        checked={trimActivationPrefix}
        onChange={e => onTrimActivationPrefixChange(e.target.checked)}
        className="mt-0.5 accent-blue-500"
      />
      <span>
        <span className="block text-sm text-gray-200">{projectBaseFields.buzzdetectTrimPrefixLabel}</span>
        <span className="block text-xs text-gray-500 mt-0.5">{projectBaseFields.buzzdetectTrimPrefixHint}</span>
      </span>
    </label>
  );
}
