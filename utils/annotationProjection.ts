// Annotations across the display↔source seam.
//
// Annotations are stored — and exported, and synced — in source time: they name
// positions in the media file, and must keep naming the same positions no matter
// what the viewport is currently showing. But the spectrogram, its overlay, and
// every drag gesture work in display time.
//
// So annotations are projected on the way in and reconciled on the way out. The
// reconcile is not simply the inverse projection, because that would be lossy:
//   - An annotation sitting in hidden time has no display position at all. It
//     isn't handed to the overlay, so it can't come back from it either — it's
//     carried across untouched rather than being read as a deletion.
//   - An annotation whose bounds the user did NOT touch keeps its stored source
//     bounds exactly. Round-tripping every annotation through the projection on
//     every edit would quantise untouched neighbours to span edges. This holds
//     per edge: resizing one end leaves the other exactly where it was stored.
//   - An annotation that runs past a cut is shown clipped to the span it is in.
//     Its clipped end isn't on screen, so it can't be moved — the projection
//     reports which ends were cut (`clipped`) so the view can draw them as cut
//     off and offer no handle there, and the reconcile keeps the stored value.
// Both are no-ops on the identity timeline, which is the whole-file case.

import { Annotation } from '../types';
import { Timeline, projectIntervalToDisplay } from './subsetTimeline';

/** How close a returned bound must be to its projection to count as untouched. */
const UNTOUCHED_EPSILON = 1e-9;
/** How far a shown end must fall short of the stored one to count as cut (s). */
const CLIP_EPSILON = 1e-6;

export interface ProjectedAnnotations {
  /** Annotations with a display position, in display time. Handed to the view. */
  shown: Annotation[];
  /** Annotations that fall entirely in hidden time. Held back, never edited. */
  hidden: Annotation[];
  /**
   * Shown annotations that run past a cut, by id: which of their ends lie in
   * hidden time, so the box shown stops short of the stored bound there.
   * Annotations shown whole are absent.
   */
  clipped: ReadonlyMap<string, ClippedEdges>;
}

/** Which ends of a shown annotation were cut off by the subset. */
export interface ClippedEdges {
  start: boolean;
  end: boolean;
}

const NO_CLIPS: ReadonlyMap<string, ClippedEdges> = new Map();

export function projectAnnotations(
  annotations: readonly Annotation[],
  timeline: Timeline,
): ProjectedAnnotations {
  if (timeline.identity) return { shown: annotations as Annotation[], hidden: [], clipped: NO_CLIPS };
  const shown: Annotation[] = [];
  const hidden: Annotation[] = [];
  const clipped = new Map<string, ClippedEdges>();
  for (const a of annotations) {
    const span = projectIntervalToDisplay(timeline, a.start, a.end);
    if (!span) { hidden.push(a); continue; }
    shown.push({ ...a, start: span.start, end: span.end });
    // Where the shown box's ends land in the file. Short of the stored bound
    // means that end was cut.
    const start = timeline.toSource(span.start) > a.start + CLIP_EPSILON;
    const end = timeline.toSourceWithin(span.start, span.end) < a.end - CLIP_EPSILON;
    if (start || end) clipped.set(a.id, { start, end });
  }
  return { shown, hidden, clipped };
}

/**
 * Fold the view's display-time annotations back into source time.
 *
 * `previous` is the source-time list the view was rendering, keyed by id, so an
 * annotation whose bounds came back unchanged keeps its stored values rather
 * than being re-derived. `hidden` is re-added — those were never on screen, so
 * their absence from `displayed` says nothing.
 *
 * A bound that DID move converts through the timeline, clamped to the span its
 * start lands in: an annotation may not straddle a cut, since the audio on the
 * far side isn't the audio it appears to cover.
 */
export function reconcileAnnotations(
  displayed: readonly Annotation[],
  previous: readonly Annotation[],
  hidden: readonly Annotation[],
  timeline: Timeline,
): Annotation[] {
  if (timeline.identity) return displayed as Annotation[];

  const prevById = new Map(previous.map(a => [a.id, a]));
  const out = displayed.map(d => annotationToSource(d, prevById.get(d.id), timeline));
  out.push(...hidden);
  out.sort((a, b) => a.start - b.start);
  return out;
}

/**
 * One display-time annotation back in source time. `prev` is its stored
 * source-time version, if any: each displayed bound that still matches its
 * projection keeps the stored bound exactly rather than being re-derived. That
 * is also what keeps a cut-off end where it was when the other end is resized.
 * Anything reporting an annotation's times to the user (e.g. "Copy annotation")
 * goes through here, so it names file time even while a subset is shown.
 */
export function annotationToSource(
  d: Annotation,
  prev: Annotation | undefined,
  timeline: Timeline,
): Annotation {
  if (timeline.identity) return d;
  const projected = prev ? projectIntervalToDisplay(timeline, prev.start, prev.end) : null;
  const startKept = projected !== null && Math.abs(projected.start - d.start) <= UNTOUCHED_EPSILON;
  const endKept = projected !== null && Math.abs(projected.end - d.end) <= UNTOUCHED_EPSILON;
  return {
    ...d,
    start: startKept ? prev!.start : timeline.toSource(d.start),
    end: endKept ? prev!.end : timeline.toSourceWithin(d.start, d.end),
  };
}
