/**
 * Rolling video prefetch policy that doesn't need the hook's state, so the
 * benchmark harness can share it and tests can pin it.
 */

/** Never wait for a keyframe if that would leave less than this much decoded
 *  video ahead of the playhead when the aligned chunk starts. One long GOP
 *  (~8 s, ~240 frames) decodes in about 1.2 s with software decode on a slow
 *  laptop, so this leaves room to spare. */
export const KEYFRAME_WAIT_MIN_LEAD_SEC = 3;

export interface KeyframeWaitArgs {
  /** Source time the chunk must reach to end just before the next keyframe
   *  (nextKeyframeEnd), or null with no keyframe after the chunk start. */
  nextKeyEndSrc: number | null;
  /** Furthest source time the chunk may reach now (the prefetch horizon, the
   *  kept span, the selection or file end). */
  hardSrc: number;
  /** The same without the horizon: what the chunk may reach once the playhead
   *  has moved on. */
  reachSrc: number;
  /** Display time minus source time within the chunk's last range. */
  srcToDisplay: number;
  /** How far ahead of the playhead (display seconds) prefetch may decode. */
  horizonSec: number;
  /** The buffer edge (display seconds): where the chunk would start. */
  bufferedTo: number;
}

/**
 * Whether to hold off a prefetch chunk that can't end on a keyframe yet.
 *
 * Every decode ends with a flush, after which the decoder needs a keyframe. A
 * chunk that ends mid-GOP makes the NEXT chunk decode again from that GOP's
 * keyframe: on long-GOP video, ~100 frames done twice. When the only thing in
 * the way is the prefetch horizon (the playhead hasn't moved far enough for
 * the keyframe to fit), waiting a moment lets the chunk end on the keyframe,
 * provided enough video stays buffered meanwhile.
 */
export function shouldWaitForKeyframe(a: KeyframeWaitArgs): boolean {
  const k = a.nextKeyEndSrc;
  // Aligns now, or never will (no keyframe, or past the span/selection/file end).
  if (k === null || k <= a.hardSrc || k > a.reachSrc) return false;
  const playheadWhenItFits = k + a.srcToDisplay - a.horizonSec;
  return a.bufferedTo - playheadWhenItFits >= KEYFRAME_WAIT_MIN_LEAD_SEC;
}
