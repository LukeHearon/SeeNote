import { useMemo } from 'react';
import { Selection } from '../../types';
import type { CurrentTimeStore } from '../../utils/currentTimeStore';
import { clamp, formatTime, TimeDisplayUnit } from '../../utils/helpers';
import { formatDateTime, maxDateTimeLength, DateTimeFormat } from '../../utils/datetimeDisplay';
import { parseHMS, parseTimestamp } from '../../utils/timeAxis';
import { Timeline, identityTimeline, displayOfNearestKept, sourceIntervalOf } from '../../utils/subsetTimeline';
import { tooltips } from '../../copy/tooltips';
import { useDraftField } from '../../hooks/useDraftField';

type Field = 'selStart' | 'selEnd' | 'selDur';

export interface SelectionTimeFieldsProps {
  selection: Selection | null;
  isPlaying: boolean;
  duration: number;
  currentTimeStore: CurrentTimeStore;
  /** Display unit for the bounds — already resolved through effectiveTimeUnit. */
  unit?: TimeDisplayUnit;
  /** Wall-clock start of the track; null when its filename carries no
   *  parseable timestamp, which keeps the fields in elapsed time. */
  trackStartDate?: Date | null;
  dateTimeFormat?: DateTimeFormat;
  /** The display↔source map. The fields read and write SOURCE times, while
   *  onApply speaks display time, so the conversion happens here at the edge.
   *  A typed edge is held inside its own segment, exactly as a drag is.
   *  Identity (or omitted) when no subset is on. */
  timeline?: Timeline;
  /** Apply an edited selection. Called only with a non-empty region. */
  onApply: (selection: Selection) => void;
  /**
   * Set while several annotations are Shift-selected together. from / to go
   * blank (there is no one region), and dur shows `duration` — the length they
   * all share, or null (blank) when they differ. Typing a dur then goes to
   * `onApplyMultiDuration` instead of `onApply`. A length, so axis-independent.
   */
  multiSelection?: { duration: number | null } | null;
  onApplyMultiDuration?: (duration: number) => void;
  /**
   * The bound annotation's own bounds, in SOURCE time, or null when no
   * annotation is bound. The fields show these rather than the selection: a
   * subset can cut an annotation short, and the selection bound to it then
   * covers only the part on screen. A typed dur keeps this true start.
   */
  annotationBounds?: Selection | null;
}

/**
 * The from / to / dur trio beside the running time. Always visible, blank when
 * no selection is active (or, with several annotations selected, from / to are
 * blank and dur is editable only); when paused with no selection, typing into a field
 * creates one anchored at the playhead.
 *
 * Shared by the toolbar and the help guide's live copy of it.
 */
export function SelectionTimeFields({
  selection,
  isPlaying,
  duration,
  currentTimeStore,
  unit = 'seconds',
  trackStartDate = null,
  dateTimeFormat = 'iso',
  timeline,
  onApply,
  multiSelection = null,
  onApplyMultiDuration,
  annotationBounds = null,
}: SelectionTimeFieldsProps) {
  // Memoised in the identity case so it isn't a fresh object per render.
  const fallbackTimeline = useMemo(() => identityTimeline(duration), [duration]);
  const tl = timeline ?? fallbackTimeline;

  // Shown in source time; the duration is axis-independent (nothing is
  // stretched, only cut), so it needs no conversion. A bound annotation shows
  // its own bounds, which a subset may have cut the selection short of.
  const bounds = selection ? annotationBounds : null;
  const region = bounds ?? (selection ? sourceIntervalOf(tl, selection.start, selection.end) : null) ?? { start: 0, end: 0 };
  const multi = multiSelection !== null;
  const has = !!selection;
  // Allow editing when paused and no selection, to create one from the playhead.
  // Never with several annotations selected — there is no one region to anchor.
  const canCreate = !has && !isPlaying && !multi;

  const datetimeMode = unit === 'datetime' && trackStartDate !== null;

  // Bounds follow the display unit; duration is an interval (there's no
  // datetime equivalent of one), so Date mode falls back to a plain
  // elapsed-seconds reading, while HMS formats it the same way as from/to.
  const formatBound = (t: number): string => {
    if (datetimeMode) return formatDateTime(trackStartDate!, t, 2, dateTimeFormat);
    if (unit === 'hms') return formatTime(t, 2);
    return t.toFixed(2);
  };
  const formatDur = (d: number): string => {
    if (unit === 'hms') return formatTime(d, 2);
    if (unit === 'datetime') return `${d.toFixed(2)}s`;
    return d.toFixed(2);
  };

  // Datetime bounds need more room than the elapsed-seconds readout the fields
  // were sized for. Width is the longest string the format could ever produce,
  // not what today's selection happens to need — an actual instant's length
  // would let a longer month name wrap onto a second line.
  const maxBoundLength = datetimeMode
    ? maxDateTimeLength(dateTimeFormat)
    : unit === 'hms' ? formatTime(tl.sourceDuration || 0, 2).length : 0;
  const fieldWidth = maxBoundLength ? `${maxBoundLength + 1}ch` : '3.8rem';
  const inputWidth = maxBoundLength ? `${maxBoundLength + 2}ch` : '4.5rem';

  const apply = (a: number, b: number) => {
    const lo = clamp(Math.min(a, b), 0, duration);
    const hi = clamp(Math.max(a, b), 0, duration);
    if (lo !== hi) onApply({ start: lo, end: hi });
  };

  const draft = useDraftField<Field>((editing, raw) => {
    // selDur accepts negative values (the anchor is always selection.start /
    // the playhead), so it can't go through parseTimestamp, which rejects them.
    if (editing === 'selDur') {
      const trimmed = raw.trim();
      const dur = parseHMS(trimmed) ?? parseFloat(trimmed);
      if (multi) {
        if (!isNaN(dur) && dur > 0) onApplyMultiDuration?.(dur);
      } else if (!isNaN(dur)) {
        const anchor = selection ? selection.start : (!isPlaying ? currentTimeStore.get() : null);
        // Same span clamp a drag gets, so a typed length can't run past the
        // end of its segment. A bound annotation's length counts from its true
        // start, which may lie off screen before the selection's.
        const hiddenLead = bounds && selection ? Math.max(0, sourceIntervalOf(tl, selection.start, selection.end).start - bounds.start) : 0;
        // A length that ends inside that off-screen part can't be shown, so it is not applied.
        if (anchor !== null && dur > hiddenLead) apply(anchor, tl.clampToSpanOfDisplay(anchor, anchor + dur - hiddenLead));
      }
    } else {
      const parsed = parseTimestamp(raw, datetimeMode ? { start: trackStartDate!, duration: tl.sourceDuration } : null);
      if (parsed !== null) {
        const clamped = clamp(displayOfNearestKept(tl, parsed), 0, duration);
        // The edge that isn't being typed anchors the selection, exactly as it
        // anchors a handle drag: the typed edge is held inside its segment.
        const other = editing === 'selStart'
          ? (selection ? selection.end : currentTimeStore.get())
          : (selection ? selection.start : currentTimeStore.get());
        apply(tl.clampToSpanOfDisplay(other, clamped), other);
      }
    }
  });

  const input = (
    <input
      autoFocus
      className="text-xs font-mono text-white bg-slate-700 border border-[#e65161] rounded px-1.5 h-5 outline-none text-right"
      style={{ width: inputWidth }}
      value={draft.raw}
      {...draft.fieldProps()}
    />
  );

  const renderField = (field: Field, display: string, label: string) => {
    // With several annotations selected only dur is live: it shows their shared
    // length (blank if they differ) and sets every one of them.
    const multiDur = multi && field === 'selDur';
    const editable = multiDur || (!multi && has);
    const shown = multiDur ? (multiSelection!.duration === null ? '' : display) : (has ? display : '');
    return (
    <div key={field} className="flex items-center gap-1.5">
      {draft.editing === field ? input : (
        <button
          style={{ width: fieldWidth }}
          className={`text-xs font-mono px-1.5 h-5 bg-slate-700/50 rounded text-center whitespace-nowrap transition-colors ${editable ? 'text-slate-300 hover:text-white hover:bg-slate-700 cursor-pointer' : canCreate ? 'text-slate-500 hover:text-slate-300 hover:bg-slate-700/70 cursor-pointer' : 'text-slate-600 cursor-default'}`}
          onClick={() => {
            if (editable) draft.begin(field, shown);
            else if (canCreate) draft.begin(field, '');
          }}
          data-tooltip={multiDur ? tooltips.setAllDurations : editable ? tooltips.editSelection(label) : canCreate ? tooltips.setSelection(label) : undefined}
        >
          {shown}
        </button>
      )}
      <span className="text-[10px] text-slate-500 select-none w-6">{label}</span>
    </div>
    );
  };

  return (
    <div className="flex flex-col justify-center gap-0.5" data-help-target="selection-time">
      {renderField('selStart', formatBound(region.start), 'from')}
      {renderField('selEnd', formatBound(region.end), 'to')}
      {renderField('selDur', formatDur(multiSelection?.duration ?? region.end - region.start), 'dur')}
    </div>
  );
}
