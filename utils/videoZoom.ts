/**
 * videoZoom — shared zoom/pan model for the video panel.
 *
 * Single source of truth for both render paths (the frame-accurate
 * CanvasVideoPlayer and the <video>-element fallback). The model is a
 * `Viewport`: a uniform zoom factor plus the normalized centre of the
 * visible region in *source-frame* space. At zoom 1 the frame is letterboxed
 * in the pane; zooming scales that picture up, so it first grows into the
 * black bars and is cropped only once it reaches the pane's edges. Both paths
 * place the whole frame at `pictureRect` and let the pane clip it, so they
 * stay in lockstep.
 */

export interface Viewport {
  /** Uniform zoom factor, ≥ 1. 1 = whole frame visible. */
  zoom: number;
  /** Normalized centre of the visible region in frame space, [0,1]. */
  cx: number;
  cy: number;
}

/** Axis-aligned rect, units depend on caller (CSS px or normalized). */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 16;
/** Multiplicative step for the +/- buttons and wheel. */
export const ZOOM_STEP = 1.4;

export const DEFAULT_VIEWPORT: Viewport = { zoom: 1, cx: 0.5, cy: 0.5 };

/** How much room the pane has around the frame at zoom 1, per axis: pane size /
 *  letterboxed picture size. 1 on the axis that already fills the pane, more on
 *  the axis with black bars. */
export interface Fit {
  x: number;
  y: number;
}

export const NO_BARS: Fit = { x: 1, y: 1 };

export function computeFit(boxW: number, boxH: number, frameW: number, frameH: number): Fit {
  const c = computeContentRect(boxW, boxH, frameW, frameH);
  return c.w > 0 && c.h > 0 ? { x: boxW / c.w, y: boxH / c.h } : NO_BARS;
}

export function isZoomed(vp: Viewport): boolean {
  return vp.zoom > MIN_ZOOM + 1e-4;
}

/** Normalized size of the visible part of the frame along each axis. */
function visibleSpan(zoom: number, fit: Fit): { w: number; h: number } {
  return { w: Math.min(1, fit.x / zoom), h: Math.min(1, fit.y / zoom) };
}

/** Clamp zoom to range and keep the visible region fully inside [0,1]. An axis
 *  that is wholly visible is centred. */
export function clampViewport(vp: Viewport, fit: Fit = NO_BARS): Viewport {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, vp.zoom));
  const span = visibleSpan(zoom, fit);
  const clamp = (c: number, size: number) =>
    size >= 1 ? 0.5 : Math.min(1 - size / 2, Math.max(size / 2, c));
  return { zoom, cx: clamp(vp.cx, span.w), cy: clamp(vp.cy, span.h) };
}

/**
 * object-contain letterbox rect: where a frameW×frameH image sits inside a
 * boxW×boxH box, preserving aspect. Used by the overlay (coord mapping) and
 * the fallback player (absolute positioning of the <video>).
 */
export function computeContentRect(
  boxW: number,
  boxH: number,
  frameW: number,
  frameH: number,
): Rect {
  if (frameW <= 0 || frameH <= 0 || boxW <= 0 || boxH <= 0) {
    return { x: 0, y: 0, w: boxW, h: boxH };
  }
  const scale = Math.min(boxW / frameW, boxH / frameH);
  const w = frameW * scale;
  const h = frameH * scale;
  return { x: (boxW - w) / 2, y: (boxH - h) / 2, w, h };
}

/**
 * Draw `source` (a whole frame / video element) fitted into a boxW×boxH
 * context, object-contain letterboxed. Clears the box first. Shared by the
 * minimap's canvas path (VideoFrame cache) and its <video> fallback so the
 * two stay pixel-identical.
 */
export function drawLetterboxed(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  boxW: number,
  boxH: number,
  srcW: number,
  srcH: number,
): void {
  const r = computeContentRect(boxW, boxH, srcW, srcH);
  ctx.clearRect(0, 0, boxW, boxH);
  try {
    ctx.drawImage(source, r.x, r.y, r.w, r.h);
  } catch {
    /* source not yet drawable */
  }
}

/**
 * The visible window as a normalized rect in frame space, [0,1], clamped so
 * it stays fully inside the frame. Single source of truth for "where the
 * viewport is looking" — `pictureRect` places the frame by it, the minimap
 * renders it as a percentage overlay.
 */
export function regionNorm(vp: Viewport, fit: Fit = NO_BARS): Rect {
  const { cx, cy, zoom } = clampViewport(vp, fit);
  const { w, h } = visibleSpan(zoom, fit);
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

/** Where the WHOLE frame sits, in pane coordinates, for this viewport. Larger
 *  than the pane on an axis that is cropped; the pane clips the overflow. */
export function pictureRect(
  vp: Viewport,
  boxW: number,
  boxH: number,
  frameW: number,
  frameH: number,
): Rect {
  const c = computeContentRect(boxW, boxH, frameW, frameH);
  const fit = computeFit(boxW, boxH, frameW, frameH);
  const { zoom } = clampViewport(vp, fit);
  const r = regionNorm(vp, fit);
  const w = c.w * zoom;
  const h = c.h * zoom;
  return {
    x: r.w >= 1 ? (boxW - w) / 2 : -r.x * w,
    y: r.h >= 1 ? (boxH - h) / 2 : -r.y * h,
    w,
    h,
  };
}

/**
 * Derive a new viewport from a marquee drawn over the pane (`rect`, in pane
 * coordinates). The zoom makes the marquee's picture content as large as fits
 * the pane, undistorted, and centres on it. Tiny drags, and drags wholly over
 * the black bars, are no-ops.
 */
export function viewportFromDragRect(
  vp: Viewport,
  boxW: number,
  boxH: number,
  frameW: number,
  frameH: number,
  rect: Rect,
): Viewport {
  if (rect.w < 6 || rect.h < 6 || boxW <= 0 || boxH <= 0) return vp;
  const pic = pictureRect(vp, boxW, boxH, frameW, frameH);

  // Only the part of the marquee that is over the picture counts.
  const left = Math.max(rect.x, pic.x);
  const top = Math.max(rect.y, pic.y);
  const w = Math.min(rect.x + rect.w, pic.x + pic.w) - left;
  const h = Math.min(rect.y + rect.h, pic.y + pic.h) - top;
  if (w <= 0 || h <= 0 || pic.w <= 0 || pic.h <= 0) return vp;

  return clampViewport(
    {
      zoom: vp.zoom * Math.max(1, Math.min(boxW / w, boxH / h)),
      cx: (left + w / 2 - pic.x) / pic.w,
      cy: (top + h / 2 - pic.y) / pic.h,
    },
    computeFit(boxW, boxH, frameW, frameH),
  );
}

/** Multiply zoom about the current centre (used by the +/- buttons). */
export function zoomBy(vp: Viewport, factor: number, fit: Fit = NO_BARS): Viewport {
  const from = clampViewport(vp, fit);
  return clampViewport({ ...from, zoom: from.zoom * factor }, fit);
}

/** Re-centre on a normalized frame point (used by the minimap viewfinder). */
export function panToFraction(vp: Viewport, fx: number, fy: number, fit: Fit = NO_BARS): Viewport {
  return clampViewport({ ...vp, cx: fx, cy: fy }, fit);
}

/** Translate the viewport by (dx, dy) in normalized frame space (used by scroll-to-pan). */
export function panViewport(vp: Viewport, dx: number, dy: number, fit: Fit = NO_BARS): Viewport {
  const from = clampViewport(vp, fit);
  return clampViewport({ ...from, cx: from.cx + dx, cy: from.cy + dy }, fit);
}
