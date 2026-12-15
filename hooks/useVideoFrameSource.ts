import { useState, useRef, useEffect, useCallback } from 'react';
import { VideoFrameSource, canUseFrameSource } from '../utils/VideoFrameSource';
import { openVideoByteSource } from '../utils/tauriCommands';
import { warmVideoDecoder } from '../utils/decoderWarmup';
import { VideoMode, Selection } from '../types';
import { Timeline, sourceIntervalOf, sourceRangesAround, sourceRangesForDisplayRange } from '../utils/subsetTimeline';

/** Longest stretch of video decoded before play starts (see prerollVideo). */
const PREROLL_MAX_SEC = 2;

interface UseVideoFrameSourceArgs {
  // Track identity / mode mirrors, read inside async opens & the mode-change effect.
  trackPath: string | null;
  trackPathRef: React.MutableRefObject<string | null>;
  isAudioTrack: boolean;
  videoMode: VideoMode;
  durationRef: React.MutableRefObject<number>;
  selectionRef: React.MutableRefObject<Selection | null>;
  // The display↔source map. A selection is display time; the frame source
  // decodes by position in the file. Omit it in windows with no subset mode
  // (SingleFileWindow) — then the two axes are the same thing.
  timelineRef?: React.MutableRefObject<Timeline>;
  addLog: (msg: string, type?: 'info' | 'error') => void;
}

// Owns the VideoFrameSource lifecycle for frame-perfect MP4/MOV playback: the
// source handle ref, its rolling-prefetch bookkeeping refs, the version counter
// that re-renders the video pane on create/teardown, the pre-roll helper, and
// the unmount + videoMode-change effects. The frame source itself is held in a
// ref (not state) because it owns mutable GPU resources; `frameSourceVersion`
// is the simple counter consumers re-render on.
//
// `preZoomExtentRef` rides along here: it's reset on track change alongside the
// frame source, and the hotkey zoom handlers (kept in AnnotationWindow) read it.
export function useVideoFrameSource({
  trackPath,
  trackPathRef,
  isAudioTrack,
  videoMode,
  durationRef,
  selectionRef,
  timelineRef,
  addLog,
}: UseVideoFrameSourceArgs) {
  // VideoFrameSource for frame-perfect playback on MP4/MOV video tracks.
  // When non-null, CanvasVideoPlayer drives the display; the <video> element
  // is not used. For audio tracks or non-ISOBMFF containers, this stays null
  // and we fall back to the legacy <video>-based path.
  const frameSourceRef = useRef<VideoFrameSource | null>(null);
  // Rolling prefetch state for the frame-source path. Tracks how far ahead
  // frames have been decoded so onTimeUpdate knows when to fetch the next chunk.
  const videoPrefetchEndRef = useRef(0);
  const videoPrefetchBusyRef = useRef(false);
  // Trigger re-render of the video pane when frameSource is created/torn down.
  // We don't put the VideoFrameSource itself in state because it owns mutable
  // GPU resources; a simple version counter is enough to switch components.
  const [frameSourceVersion, setFrameSourceVersion] = useState(0);
  // Load the platform's video decoder off the main thread as soon as the window
  // mounts, so the first video opened doesn't freeze it (~1.6 s on Linux).
  useEffect(() => { warmVideoDecoder(); }, []);
  const preZoomExtentRef = useRef<{ startTime: number; endTime: number } | null>(null);
  // True once the current frame source's decoder has reported it has no
  // decoder for this file's codec (see VideoFrameSource.onDecoderUnsupported).
  // On some platforms this is the *only* place a WebCodecs failure surfaces —
  // open() already resolved successfully by the time decode() fails.
  const [frameSourceDecodeError, setFrameSourceDecodeError] = useState(false);
  // Generation of the open/close decision. Every open captures it and, when its
  // (async) open() resolves, closes its own source instead of installing it if
  // the generation has moved on — a mode change, a track change or unmount in the
  // meantime. `openingTrackRef` is the track an open is in flight for, so an
  // effect re-run that changes nothing relevant doesn't start a second open.
  const openGenRef = useRef(0);
  const openingTrackRef = useRef<string | null>(null);

  // Pre-roll the frame-source cache so the first frame at startSec is decoded
  // before the audio engine begins emitting samples. Critical for short-selection
  // replays: without this the engine starts audio ~200ms ahead of the first
  // rendered frame, so a ~1s selection ends before most frames appear.
  //
  // Only the first PREROLL_MAX_SEC is awaited: a long selection in Accurate
  // mode otherwise held the spinner until every frame was decoded (and held
  // them all in memory). The rolling prefetch takes over from `end`.
  //
  // DISPLAY time in, like everything else the transport holds. The first
  // PREROLL_MAX_SEC of playback can cross subset joins, so the window maps to
  // one source range per kept span it touches — all decoded before play starts.
  // videoPrefetchEndRef (the rolling prefetch's buffer edge) is display time too.
  const prerollVideo = useCallback(async (startSec: number, endSec?: number): Promise<void> => {
    const source = frameSourceRef.current;
    if (!source) return;
    const timeline = timelineRef?.current;
    const dispDur = (timeline ? timeline.duration : durationRef.current) || startSec + PREROLL_MAX_SEC;
    const end = Math.min(endSec ?? dispDur, startSec + PREROLL_MAX_SEC, dispDur);
    const ranges = timeline ? sourceRangesForDisplayRange(timeline, startSec, end) : [{ start: startSec, end }];
    const t0 = performance.now();
    addLog(`[preroll] start ${startSec.toFixed(3)}-${end.toFixed(3)}s (${ranges.length} source range(s))`);
    try { await source.ensureRanges(ranges, 'prerollVideo'); } catch { /* canvas shows stale frame on error */ }
    addLog(`[preroll] done in ${(performance.now() - t0).toFixed(0)}ms`);
    videoPrefetchEndRef.current = end;
  }, [addLog, durationRef, timelineRef]);

  // Tear down frame source on unmount — VideoFrame handles hold GPU memory.
  useEffect(() => () => {
    openGenRef.current++;
    openingTrackRef.current = null;
    if (frameSourceRef.current) {
      frameSourceRef.current.close();
      frameSourceRef.current = null;
    }
  }, []);

  // The one place a VideoFrameSource is opened or closed. Keyed on both the
  // track and the video mode, so it covers opening a new track and toggling
  // off/fast ↔ mixed/accurate on the track already loaded; without the latter a
  // stale frame source would stay open (memory + decoder) or, conversely, the
  // canvas would go dark with no decoder. The track itself doesn't need to be
  // reloaded — only the frame source.
  //
  // Callers pass the EFFECTIVE video mode (useSubsetTimeline's override under a
  // subset), so opening from anywhere else would bypass that override — as well
  // as the expectedTrack guard and onDecoderUnsupported below — and race this
  // effect for ownership of frameSourceRef.
  useEffect(() => {
    if (!trackPath || isAudioTrack) {
      openGenRef.current++;
      openingTrackRef.current = null;
      return;
    }
    const wantsFrameSource =
      (videoMode === 'accurate' || videoMode === 'mixed') && canUseFrameSource(trackPath);
    const has = !!frameSourceRef.current;

    if (wantsFrameSource && !has) {
      if (openingTrackRef.current === trackPath) return;  // already opening this one
      const expectedTrack = trackPath;
      const gen = ++openGenRef.current;
      openingTrackRef.current = trackPath;
      setFrameSourceDecodeError(false);
      (async () => {
        try {
          const source = new VideoFrameSource({
            onDebugLog: addLog,
            onDecoderUnsupported: () => {
              if (trackPathRef.current === expectedTrack && gen === openGenRef.current) setFrameSourceDecodeError(true);
            },
          });
          await source.open(await openVideoByteSource(expectedTrack));
          if (gen !== openGenRef.current || trackPathRef.current !== expectedTrack) { source.close(); return; }
          openingTrackRef.current = null;
          // Keep resident what the next stretch of PLAYBACK visits — under a
          // subset, kept spans scattered across the file rather than a straight
          // window. Reads the ref on every eviction, so it follows the timeline.
          if (timelineRef) {
            source.setRetainPolicy((ph, before, after) => sourceRangesAround(timelineRef.current, ph, before, after));
          }
          frameSourceRef.current = source;
          setFrameSourceVersion(v => v + 1);
          if (videoMode === 'accurate') {
            // Canvas drives playback from the start, so warm the cache around
            // t=0 — the first frame is ready to draw whether this open came
            // from a mode change or from a freshly-opened track.
            const dur = durationRef.current;
            source.ensureRange(0, Math.min(5, dur || 5), 'openWarm').catch(() => {});
          } else if (videoMode === 'mixed' && selectionRef.current) {
            // Mode switched on with an existing selection — warm it now. The
            // selection is display time; ensureRange decodes by position in
            // the file, so it goes through the timeline first.
            const sel = selectionRef.current;
            const src = timelineRef
              ? sourceIntervalOf(timelineRef.current, sel.start, sel.end)
              : sel;
            source.ensureRange(src.start, src.end, 'openWarmSel').catch(() => {});
          }
        } catch (err) {
          // Let a later effect run retry (the same track, after a mode change).
          if (gen === openGenRef.current) openingTrackRef.current = null;
          const msg = err instanceof Error ? err.message : String(err);
          addLog(`[video] frame source unavailable: ${msg}`, 'error');
        }
      })();
    } else if (!wantsFrameSource) {
      // Also invalidates an open still in flight (has === false): it would
      // otherwise land after the mode went away and install a source nothing wants.
      openGenRef.current++;
      openingTrackRef.current = null;
      if (has) {
        frameSourceRef.current?.close();
        frameSourceRef.current = null;
        setFrameSourceVersion(v => v + 1);
        videoPrefetchEndRef.current = 0;
        videoPrefetchBusyRef.current = false;
        setFrameSourceDecodeError(false);
      }
    }
  }, [videoMode, trackPath, isAudioTrack, addLog, trackPathRef, durationRef, selectionRef, timelineRef]);

  // Reset whenever the open track changes — a decode error belongs to the
  // file that produced it, not to whatever opens next.
  useEffect(() => {
    setFrameSourceDecodeError(false);
  }, [trackPath]);

  return {
    frameSourceRef,
    videoPrefetchEndRef,
    videoPrefetchBusyRef,
    preZoomExtentRef,
    frameSourceVersion,
    setFrameSourceVersion,
    frameSourceDecodeError,
    prerollVideo,
  };
}
