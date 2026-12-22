import React, { useCallback, useRef, useState, RefObject } from 'react';
import { useScrollSync } from '../hooks/useScrollSync';
import { startDragSession } from '../utils/dragSession';

const SNAP_THRESHOLD = 50;

/**
 * The file panel's custom scrollbar: a track with a thumb, plus a red hash
 * marking the active file's position (the thumb snaps to it when dragged
 * near). Owns its own scroll state so the panel doesn't re-render per scroll
 * tick; `syncKey` changes when the content may have changed size.
 */
export default function FileTreeScrollbar({
  containerRef,
  syncKey,
  findActiveRow,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  syncKey: unknown;
  /** Where the active file's row sits in the scrolled content (px), if it's listed. */
  findActiveRow: (el: HTMLElement) => { top: number; bottom: number } | null;
}) {
  const [metrics, setMetrics] = useState({ scrollTop: 0, scrollHeight: 1, clientHeight: 1 });
  const [activeFraction, setActiveFraction] = useState<number | null>(null);
  const activeFractionRef = useRef<number | null>(null);

  const sync = useCallback((el: HTMLElement) => {
    const { scrollTop, scrollHeight, clientHeight } = el;
    setMetrics(prev => (prev.scrollTop === scrollTop && prev.scrollHeight === scrollHeight && prev.clientHeight === clientHeight
      ? prev : { scrollTop, scrollHeight, clientHeight }));
    const active = findActiveRow(el);
    const frac = active && scrollHeight > 0
      ? Math.max(0, Math.min(1, (active.top + active.bottom) / 2 / scrollHeight))
      : null;
    activeFractionRef.current = frac;
    setActiveFraction(frac);
  }, [findActiveRow]);
  useScrollSync(containerRef, sync, syncKey);

  const { scrollTop, scrollHeight, clientHeight } = metrics;
  const maxScrollTop = Math.max(0, scrollHeight - clientHeight);
  const showScrollbar = scrollHeight > clientHeight + 2;
  const thumbHeight = Math.max(20, (clientHeight / scrollHeight) * clientHeight);
  const thumbTop = maxScrollTop > 0 ? (scrollTop / maxScrollTop) * (clientHeight - thumbHeight) : 0;

  const handleThumbMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY;
    const startScrollTop = containerRef.current?.scrollTop ?? 0;

    startDragSession(ev => {
      const container = containerRef.current;
      if (!container) return;
      const { scrollHeight: sh, clientHeight: ch } = container;
      const maxST = Math.max(0, sh - ch);
      const thumbH = Math.max(20, (ch / sh) * ch);
      const trackH = ch - thumbH;
      if (trackH <= 0) return;
      let next = startScrollTop + ((ev.clientY - startY) / trackH) * maxST;
      const frac = activeFractionRef.current;
      if (frac !== null) {
        const snap = Math.max(0, Math.min(frac * sh - ch / 2, maxST));
        if (Math.abs(next - snap) < SNAP_THRESHOLD) next = snap;
      }
      container.scrollTop = Math.max(0, Math.min(next, maxST));
    });
  };

  const handleTrackMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const container = containerRef.current;
    if (!container) return;
    const track = e.currentTarget.getBoundingClientRect();
    const frac = (e.clientY - track.top) / track.height;
    container.scrollTop = frac * (container.scrollHeight - container.clientHeight);
  };

  return (
    // Always present so content is always bounded by it
    <div className="w-2 flex-none bg-[#1F2937] relative cursor-ns-resize" onMouseDown={handleTrackMouseDown}>
      {showScrollbar && (
        <>
          {activeFraction !== null && (
            <div
              className="absolute inset-x-0 pointer-events-none rounded-sm"
              style={{ top: `${activeFraction * 100}%`, height: '3px', background: '#e65161', transform: 'translateY(-50%)' }}
            />
          )}
          {/* Thumb on top, semi-transparent so the hash shows through */}
          <div
            className="absolute inset-x-0 rounded-full bg-slate-600/60 hover:bg-slate-500/70 transition-colors cursor-ns-resize"
            style={{ top: `${thumbTop}px`, height: `${thumbHeight}px` }}
            onMouseDown={handleThumbMouseDown}
          />
        </>
      )}
    </div>
  );
}
