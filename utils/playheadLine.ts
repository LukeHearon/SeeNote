import type { CSSProperties } from 'react';

// The playhead is an element moved by transform, not a line painted on a canvas.
// It is the one thing that moves on every tick of playback, and painting it meant
// clearing and redrawing the whole overlay (ruler labels included) 60 times a
// second to shift a 2px line. A transform only recomposites.

/** Style for a playhead line's element; `movePlayheadLine` places it. */
export function playheadLineStyle(widthPx: number, color: string): CSSProperties {
  return {
    position: 'absolute', top: 0, bottom: 0, left: -widthPx / 2, width: widthPx,
    background: color, pointerEvents: 'none', visibility: 'hidden', willChange: 'transform',
  };
}

/** Centre the line on `x`, or hide it when that is outside the view. */
export function movePlayheadLine(el: HTMLElement | null, x: number, viewWidth: number): void {
  if (!el) return;
  const visible = x >= 0 && x <= viewWidth;
  el.style.visibility = visible ? 'visible' : 'hidden';
  if (visible) el.style.transform = `translate3d(${x}px, 0, 0)`;
}
