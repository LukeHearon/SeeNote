import React, { useCallback, useState, ReactNode, RefObject } from 'react';
import { flushSync } from 'react-dom';
import { useScrollSync } from '../hooks/useScrollSync';
import { rowRange } from '../utils/fileTreeRows';

// Rows kept ready beyond each edge of the view, px, so a scroll doesn't outrun them.
const OVERSCAN_PX = 480;
// The view is rounded out to this many px, so rows are swapped in batches
// rather than on every scrolled frame.
const STEP_PX = 192;

/**
 * The rows of a long list that are near the view, with padding standing in for
 * the rest so the scroller keeps its full height. Thousands of row elements make
 * every scrolled frame slow, on screen or not. Owns its state so the list's
 * owner doesn't re-render as it scrolls.
 */
export default function VirtualRows<T>({
  containerRef,
  listRef,
  rows,
  offsets,
  renderRow,
}: {
  /** The scroller. */
  containerRef: RefObject<HTMLDivElement | null>;
  /** Receives the list itself, whose top is where `offsets` count from. */
  listRef: RefObject<HTMLDivElement | null>;
  rows: readonly T[];
  /** Top of each row, then the total height (see rowOffsets). */
  offsets: Float64Array;
  renderRow: (row: T) => ReactNode;
}) {
  const [view, setView] = useState({ top: 0, bottom: 960 });

  const sync = useCallback((el: HTMLElement, duringCommit: boolean) => {
    const y = scrolledPast(el, listRef.current);
    const top = Math.floor(y / STEP_PX) * STEP_PX;
    const bottom = Math.ceil((y + el.clientHeight) / STEP_PX) * STEP_PX;
    const update = () => setView(prev => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom }));
    // Rendered before this frame paints: a jump further than the overscan would
    // otherwise show one frame of empty list.
    if (duringCommit) update();
    else flushSync(update);
  }, [listRef]);
  useScrollSync(containerRef, sync, offsets);

  const { start, end } = rowRange(offsets, view.top - OVERSCAN_PX, view.bottom + OVERSCAN_PX);
  return (
    <div ref={listRef} style={{ paddingTop: offsets[start], paddingBottom: offsets[rows.length] - offsets[end] }}>
      {rows.slice(start, end).map(renderRow)}
    </div>
  );
}

/** How far the scroller's top edge is below the top of the list, px. */
export function scrolledPast(scroller: HTMLElement, list: HTMLElement | null): number {
  return list ? scroller.getBoundingClientRect().top - list.getBoundingClientRect().top : scroller.scrollTop;
}
