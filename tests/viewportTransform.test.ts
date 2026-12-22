import { describe, it, expect } from 'vitest';
import { timeToX, xToTime, computeLabelPlacement, computeButtonAnchorX, maxScroll, centerScrollLeft, resolveRenderCps, reconcileZoomProp, bufferServesZoom, zoomPreviewGrid } from '../utils/viewportTransform';

describe('viewportTransform', () => {
  it('timeToX maps time to pixels relative to the scroll offset', () => {
    // 100 px/s, scrolled 50px: t=1s lands at 100 - 50 = 50px.
    expect(timeToX(1, 50, 100)).toBe(50);
    // The left edge of the viewport corresponds to scrollLeft / pps.
    expect(timeToX(0.5, 50, 100)).toBe(0);
  });

  it('xToTime is the exact inverse of timeToX', () => {
    const scrollLeft = 137.5;
    const pps = 83.25;
    for (const t of [0, 0.25, 1, 12.3456, 999.999]) {
      const x = timeToX(t, scrollLeft, pps);
      expect(xToTime(x, scrollLeft, pps)).toBeCloseTo(t, 9);
    }
  });

  it('xToTime maps pixels back to absolute time', () => {
    // x=0 at scrollLeft=50, pps=100 -> 0.5s.
    expect(xToTime(0, 50, 100)).toBeCloseTo(0.5, 9);
    expect(xToTime(150, 50, 100)).toBeCloseTo(2, 9);
  });
});

describe('computeLabelPlacement', () => {
  const INSET = 8;

  it('places the label at the annotation start (plus inset) when fully on-screen and no selection', () => {
    // Annotation spans container px [100, 400]; no selection.
    const p = computeLabelPlacement({
      annStartX: 100,
      annEndX: 400,
      selStartX: null,
      selEndX: null,
      inset: INSET,
      textWidth: 40,
    });
    expect(p.leftX).toBe(108);
  });

  it('pins the label to screen-left when the annotation start has scrolled off the left', () => {
    // Annotation start is off-screen (negative container x); end still visible.
    const p = computeLabelPlacement({
      annStartX: -250,
      annEndX: 400,
      selStartX: null,
      selEndX: null,
      inset: INSET,
      textWidth: 40,
    });
    // Pinned to the viewport-left inset, not annStartX + inset.
    expect(p.leftX).toBe(8);
  });

  it('pops the label to the selection start when a selection overlaps the annotation', () => {
    // Annotation [100, 600]; selection starts at container x = 300 inside it.
    const p = computeLabelPlacement({
      annStartX: 100,
      annEndX: 600,
      selStartX: 300,
      selEndX: 450,
      inset: INSET,
      textWidth: 60,
    });
    expect(p.leftX).toBe(306);
  });

  it('takes the rightmost of the screen-left pin and the selection start', () => {
    // Annotation start off-screen at -50, but selection start at 200 is further
    // right, so the selection wins.
    const p = computeLabelPlacement({
      annStartX: -50,
      annEndX: 600,
      selStartX: 200,
      selEndX: 350,
      inset: INSET,
      textWidth: 60,
    });
    expect(p.leftX).toBe(206);
  });

  it('ignores a selection that does not overlap the annotation', () => {
    // Selection [700, 800] is entirely to the right of annotation [100, 400].
    const p = computeLabelPlacement({
      annStartX: 100,
      annEndX: 400,
      selStartX: 700,
      selEndX: 800,
      inset: INSET,
      textWidth: 40,
    });
    expect(p.leftX).toBe(108);
  });

  it('leaves the label at its natural position when text is long (ellipsis handles overflow)', () => {
    // Annotation [100, 400]; selection starts at 360, close to the end. Even though
    // the 100px-wide text won't fit, the label stays at its natural leftX and the
    // display layer truncates with an ellipsis rather than right-justifying.
    const p = computeLabelPlacement({
      annStartX: 100,
      annEndX: 400,
      selStartX: 360,
      selEndX: 380,
      inset: INSET,
      textWidth: 100,
    });
    expect(p.leftX).toBe(366);
  });

  it('textWidth is accepted but has no effect on placement', () => {
    // With textWidth=0 vs textWidth=100, leftX should be the same.
    const base = {
      annStartX: 100,
      annEndX: 400,
      selStartX: 360,
      selEndX: 380,
      inset: INSET,
    };
    const p0 = computeLabelPlacement({ ...base, textWidth: 0 });
    const p100 = computeLabelPlacement({ ...base, textWidth: 100 });
    expect(p0.leftX).toBe(p100.leftX);
    expect(p0.leftX).toBe(366);
  });
});

describe('computeButtonAnchorX', () => {
  it('anchors at the natural inset before the annotation end when fully on-screen', () => {
    // Annotation [100, 400] in a 1000px viewport; end is nowhere near the edge.
    const anchorX = computeButtonAnchorX(100, 400, 1000, 20, 20, 24);
    expect(anchorX).toBe(380);
  });

  it('pins to the viewport-right inset when the annotation end has scrolled off the right', () => {
    // Annotation [100, 1500] in a 1000px viewport; end is far off-screen.
    const anchorX = computeButtonAnchorX(100, 1500, 1000, 20, 20, 24);
    expect(anchorX).toBe(980);
  });

  it('never pushes the anchor left of the annotation start plus the minimum margin', () => {
    // Annotation [950, 5000] in a 1000px viewport: the screen-right pin (980)
    // would sit past the annotation's own start once the margin is applied,
    // so the margin floor wins instead.
    const anchorX = computeButtonAnchorX(950, 5000, 1000, 20, 20, 100);
    expect(anchorX).toBe(1050);
  });

  it('uses the (positive) pinned inset, not the natural inset, once pinned', () => {
    // A badge that overhangs the annotation's own edge (negative natural
    // inset, mimicking the delete button's -right-3) must still land fully
    // inside the viewport when pinned, not past its right edge.
    const anchorX = computeButtonAnchorX(100, 1500, 1000, -12, 12, 16);
    expect(anchorX).toBe(988);
    expect(anchorX).toBeLessThanOrEqual(1000);
  });
});

describe('centerScrollLeft', () => {
  // 100 px/s, 1000px viewport (=10s window), 60s file.
  const pps = 100;
  const width = 1000;
  const duration = 60;

  it('centers the playhead mid-file', () => {
    // t=30s → ideal scroll puts 30s at the viewport center (500px in).
    // scroll = 30*100 - 1000/2 = 2500. Left edge = 2500/100 = 25s, so the
    // window spans 25–35s and the playhead sits at the center.
    expect(centerScrollLeft(30, pps, width, duration)).toBe(2500);
    expect(timeToX(30, 2500, pps)).toBe(width / 2);
  });

  it('clamps to 0 near the start (never scrolls before the file)', () => {
    // t=2s would want scroll = 200 - 500 = -300; clamped to 0.
    expect(centerScrollLeft(2, pps, width, duration)).toBe(0);
  });

  it('clamps to maxScroll near the end (never past the end overrun)', () => {
    const max = maxScroll(duration, pps, width);
    // max = 60*100 - 1000 + 400 = 5400.
    expect(max).toBe(5400);
    // t=60s would want scroll = 6000 - 500 = 5500; clamped to 5400.
    expect(centerScrollLeft(60, pps, width, duration)).toBe(5400);
  });

  it('pins to 0 when the whole file fits in the viewport', () => {
    // 5s file at 100px/s = 500px < 1000px viewport → maxScroll is 0.
    expect(maxScroll(5, pps, width)).toBe(0);
    expect(centerScrollLeft(3, pps, width, 5)).toBe(0);
  });
});

describe('resolveRenderCps', () => {
  it('is exactly one column per physical pixel', () => {
    // The 1:1 blit invariant: a buffer built at this rate maps onto the
    // canvas with no rescale, so the stage-2 drawImage never resamples.
    expect(resolveRenderCps(400, 2)).toBe(800);
    expect(resolveRenderCps(400, 1)).toBe(400);
    expect(resolveRenderCps(10, 1.5)).toBe(15);
  });

  it('keeps the buffer proportional to the window, not the file', () => {
    // 50h file in a 1600px window: built at a tier's own column rate this
    // asked for ~180,000 columns; at pixel resolution it's the canvas width.
    const canvasWidth = 1600;
    for (const durationSec of [4, 300, 3600, 50 * 3600]) {
      for (const dpr of [1, 2]) {
        const pps = canvasWidth / durationSec;
        const cps = resolveRenderCps(pps, dpr);
        const bbWidth = Math.ceil(durationSec * cps) + 3;
        expect(bbWidth).toBeLessThanOrEqual(canvasWidth * dpr + 4);
      }
    }
  });

  describe('reconcileZoomProp', () => {
    const WIDTH = 800;

    it('accepts a zoom the parent originated', () => {
      const live = { zoomSec: 100, pixelsPerSecond: 8 };
      // Toolbar/fit-to-track set 50s; nothing was published locally.
      expect(reconcileZoomProp(50, WIDTH, live, null)).toEqual({ zoomSec: 50, pixelsPerSecond: 16 });
    });

    it('ignores a late-committing echo of a zoom we already moved past', () => {
      // A gesture published 100 -> 50 -> 25; the refs are at 25 when the commit
      // carrying 50 finally lands. Taking it would pair pps@50 with the scroll
      // offset computed at 25 and throw the next anchor time far off.
      const live = { zoomSec: 25, pixelsPerSecond: 32 };
      expect(reconcileZoomProp(50, WIDTH, live, 50)).toEqual(live);
    });

    it('folds a width change into the live zoom when the prop is an echo', () => {
      const live = { zoomSec: 25, pixelsPerSecond: 32 };
      expect(reconcileZoomProp(50, 1600, live, 50)).toEqual({ zoomSec: 25, pixelsPerSecond: 64 });
    });

    it('keeps the anchor time stable across an echoed commit', () => {
      // The invariant the bug broke: the time under a given x must not move
      // just because a stale prop commit landed.
      const live = { zoomSec: 25, pixelsPerSecond: 32 };
      const scrollLeft = 40 * 3600 * 32 / 4; // arbitrary deep scroll into a long file
      const before = xToTime(400, scrollLeft, live.pixelsPerSecond);
      const after = reconcileZoomProp(50, WIDTH, live, 50);
      expect(xToTime(400, scrollLeft, after.pixelsPerSecond)).toBe(before);
    });

    it('still accepts an external change that differs from what we published', () => {
      // The parent clamps a published zoom to the track duration (fit-to-file).
      const live = { zoomSec: 25, pixelsPerSecond: 32 };
      expect(reconcileZoomProp(10, WIDTH, live, 50)).toEqual({ zoomSec: 10, pixelsPerSecond: 80 });
    });

    it('leaves pps alone before the container has been measured', () => {
      const live = { zoomSec: 100, pixelsPerSecond: 0 };
      expect(reconcileZoomProp(50, 0, live, null)).toEqual({ zoomSec: 50, pixelsPerSecond: 0 });
    });
  });

  describe('zoom preview', () => {
    // 1000 px over 100 s, in the middle of an hour.
    const cps = 10;
    const sharp = { startCol: 9999, width: 1003, cps }; // 999.9 s to 1100.2 s

    it('stretches the buffer while zooming in, up to a limit', () => {
      expect(bufferServesZoom(sharp, 1000, 1100, 3600, cps)).toBe(true);
      expect(bufferServesZoom(sharp, 1025, 1075, 3600, cps * 2)).toBe(true);
      expect(bufferServesZoom(sharp, 1040, 1060, 3600, cps * 5)).toBe(false);
    });

    it('rebuilds when the view reaches past either end of the buffer', () => {
      expect(bufferServesZoom(sharp, 990, 1090, 3600, cps)).toBe(false);
      expect(bufferServesZoom(sharp, 1010, 1110, 3600, cps)).toBe(false);
    });

    it('needs no columns before the file starts or after it ends', () => {
      const whole = { startCol: -1, width: 1003, cps }; // -0.1 s to 100.2 s
      expect(bufferServesZoom(whole, -20, 120, 100, cps)).toBe(true);
      expect(bufferServesZoom(whole, 0, 120, 110, cps)).toBe(false);
    });

    it('a preview buffer serves the view it was built for and some zooming out', () => {
      for (const start of [0, 12.34, 1000]) {
        const grid = zoomPreviewGrid(start, start + 100, cps);
        expect(bufferServesZoom(grid, start, start + 100, 3600, cps)).toBe(true);
        expect(bufferServesZoom(grid, start - 20, start + 120, 3600, cps / 1.4)).toBe(true);
        expect(bufferServesZoom(grid, start - 40, start + 140, 3600, cps / 1.8)).toBe(false);
      }
    });

    it('has nothing to stretch before the first build', () => {
      expect(bufferServesZoom({ startCol: 0, width: 300, cps: -1 }, 0, 10, 3600, cps)).toBe(false);
    });
  });
});
