import { describe, it, expect } from 'vitest';
import { shouldWaitForKeyframe, KEYFRAME_WAIT_MIN_LEAD_SEC } from '../utils/prefetchPlan';

// Next keyframe ends a chunk at source 715.3; no subset (display = source).
const base = { nextKeyEndSrc: 715.3, reachSrc: Infinity, srcToDisplay: 0, horizonSec: 17, bufferedTo: 707 };

describe('shouldWaitForKeyframe', () => {
  it('waits when only the horizon is in the way and enough stays buffered', () => {
    // Fits once the playhead reaches 698.3, leaving 8.7 s buffered.
    expect(shouldWaitForKeyframe({ ...base, hardSrc: 714 })).toBe(true);
  });
  it('does not wait when the keyframe already fits', () => {
    expect(shouldWaitForKeyframe({ ...base, hardSrc: 716 })).toBe(false);
  });
  it('does not wait when the buffer would run too low first', () => {
    // Horizon 10: fits at playhead 705.3, only 1.7 s before the buffer edge.
    expect(shouldWaitForKeyframe({ ...base, hardSrc: 712, horizonSec: 10 })).toBe(false);
    // Exactly the minimum lead still waits.
    const bufferedTo = 715.3 - 10 + KEYFRAME_WAIT_MIN_LEAD_SEC;
    expect(shouldWaitForKeyframe({ ...base, hardSrc: 712, horizonSec: 10, bufferedTo })).toBe(true);
  });
  it('does not wait for a keyframe past the span, selection or file end', () => {
    expect(shouldWaitForKeyframe({ ...base, hardSrc: 714, reachSrc: 715 })).toBe(false);
  });
  it('does not wait with no keyframe ahead', () => {
    expect(shouldWaitForKeyframe({ ...base, hardSrc: 714, nextKeyEndSrc: null })).toBe(false);
  });
  it('converts the keyframe to display time under a subset', () => {
    // Source 715.3 is display 15.3; fits at display playhead -1.7, edge 7 → waits.
    expect(shouldWaitForKeyframe({ ...base, hardSrc: 714, srcToDisplay: -700, bufferedTo: 7 })).toBe(true);
    // Edge at display 0.5: only 2.2 s left when it fits.
    expect(shouldWaitForKeyframe({ ...base, hardSrc: 714, srcToDisplay: -700, bufferedTo: 0.5 })).toBe(false);
  });
});
