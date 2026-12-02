import DraftNumberInput from '../DraftNumberInput';
import { clamp } from '../../utils/helpers';
import { tooltips } from '../../copy/tooltips';
import { neuronPalette as copy } from '../../copy/ui';

// The two numbers that decide what a subset keeps, as fields. Shared by the
// palette, its graph settings and the empty-subset notice, so each place
// commits them the same way; only the styling is the caller's.

/** A neuron's "Subset at" value. Clearing it commits null, which unpicks the neuron. */
export function SubsetThresholdInput({ value, onCommit, className }: {
  value: number | null;
  onCommit: (v: number | null) => void;
  className: string;
}) {
  return (
    <DraftNumberInput
      value={value}
      onCommit={onCommit}
      allowEmpty
      placeholder={copy.settingsSubsetOff}
      className={className}
      tooltip={tooltips.buzzdetectSubsetThreshold}
    />
  );
}

/** The detection-rate subset's minimum rate, a fraction kept within 0–1. */
export function MinDetectionRateInput({ value, onChange, className }: {
  value: number;
  onChange: (rate: number) => void;
  className: string;
}) {
  return (
    <DraftNumberInput
      value={value}
      onCommit={(v) => { if (v !== null) onChange(clamp(v, 0, 1)); }}
      min={0}
      className={className}
    />
  );
}
