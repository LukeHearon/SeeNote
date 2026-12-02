import { Scissors } from 'lucide-react';
import { buzzdetectPanel as copy } from '../copy/ui';

/**
 * Laid over the spectrogram when a subset is on but kept no audio, so an empty
 * track reads as "your criteria matched nothing" rather than a broken file.
 * Offers the way out directly, as the file tree does for its filters.
 */
export default function SubsetEmptyNotice({ onTurnOff }: { onTurnOff: () => void }) {
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none">
      <div className="flex flex-col items-center text-center text-slate-500 px-4">
        <Scissors size={28} className="mb-2 opacity-50" />
        <p className="text-lg font-medium">{copy.subsetEmptyTitle}</p>
        <p className="text-sm">{copy.subsetEmptyHint}</p>
        <button
          type="button"
          onClick={onTurnOff}
          className="pointer-events-auto mt-3 px-3 py-1 rounded text-sm text-slate-200 bg-slate-700 hover:bg-slate-600 transition-colors"
        >
          {copy.subsetTurnOff}
        </button>
      </div>
    </div>
  );
}
