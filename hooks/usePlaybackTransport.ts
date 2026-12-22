import { useState, useRef, useEffect, useCallback } from 'react';
import { AudioEngine } from '../utils/AudioEngine';
import { VideoElementEngine } from '../utils/VideoElementEngine';
import { VideoFrameSource } from '../utils/VideoFrameSource';
import { wantsCanvasRenderer, isVideoElementTransport } from '../utils/videoPlaybackMode';
import { createCurrentTimeStore } from '../utils/currentTimeStore';
import { SpectrogramHandle } from '../components/Spectrogram';
import { Selection, VideoMode, PlaybackTransport } from '../types';
import { Timeline, sourceRangesForDisplayRange } from '../utils/subsetTimeline';
import { shouldWaitForKeyframe } from '../utils/prefetchPlan';
import { DEFAULT_UI_SETTINGS } from '../constants';
import type { TimeDisplayUnit, ElapsedTimeDisplayUnit } from '../utils/helpers';
import type { useExamplePlayer } from './useExamplePlayer';
import { useHotkeys } from './useHotkeys';

interface UsePlaybackTransportArgs {
  project: { preferences: { uiSettings?: { volume?: number; playbackSpeed?: number; lastDefinedSpeed?: number; timeDisplayUnit?: TimeDisplayUnit; fallbackTimeDisplayUnit?: ElapsedTimeDisplayUnit; playheadLocked?: boolean } } };
  // Track / mode / selection mirrors driving transport selection & playback.
  isAudioTrack: boolean;
  isAudioTrackRef: React.MutableRefObject<boolean>;
  videoMode: VideoMode;
  videoModeRef: React.MutableRefObject<VideoMode>;
  videoSrc: string | null;
  videoSrcRef: React.MutableRefObject<string | null>;
  duration: number;
  durationRef: React.MutableRefObject<number>;
  selection: Selection | null;
  selectionRef: React.MutableRefObject<Selection | null>;
  // Frame-source plumbing (owned by useVideoFrameSource).
  frameSourceRef: React.MutableRefObject<VideoFrameSource | null>;
  videoPrefetchEndRef: React.MutableRefObject<number>;
  videoPrefetchBusyRef: React.MutableRefObject<boolean>;
  prerollVideo: (startSec: number, endSec?: number) => Promise<void>;
  // Bumped when a frame source opens or closes (useVideoFrameSource).
  frameSourceVersion: number;
  // The display↔source map. Omit it in windows that have no subset mode
  // (SingleFileWindow): the two axes are then the same thing and every
  // conversion below is skipped rather than run against a stale identity map.
  timelineRef?: React.MutableRefObject<Timeline>;
  spectrogramRef: React.RefObject<SpectrogramHandle>;
  examplePlayer: ReturnType<typeof useExamplePlayer>;
  addLog: (msg: string, type?: 'info' | 'error') => void;
  // Mirrors useHotkeys's own `enabled`: false while a modal (e.g. the example
  // library) owns the keyboard, so these bindings must not fire.
  enabled?: boolean;
}

type TimelineRef = React.MutableRefObject<Timeline> | undefined;

/** Seconds of playback each rolling video prefetch decodes. */
const PREFETCH_CHUNK_SEC = 5;
/** Kick the next prefetch once the playhead is this close to the buffer edge. */
const PREFETCH_LEAD_SEC = 10;
/** The same under a subset, where every kept span is decoded from its own
 *  keyframe: a chunk can take nearly as long to decode as to play, so the
 *  buffer needs more slack to ride out a slow stretch. */
const SUBSET_PREFETCH_LEAD_SEC = 20;

/** Share of the frame cache's capacity the prefetch may fill ahead of the
 *  playhead; the rest holds the frames just behind it and a pinned selection. */
const PREFETCH_CAPACITY_FRACTION = 0.7;

/** How far ahead of the playhead (display seconds) prefetch may decode. */
function prefetchHorizon(src: VideoFrameSource): number {
  const cap = src.residentCapacitySec();
  return cap > 0 ? cap * PREFETCH_CAPACITY_FRACTION : 2 * PREFETCH_CHUNK_SEC;
}

/** Kick the next chunk once the playhead is this close to the buffer edge —
 *  no more than half the horizon, so a chunk always has room after the edge. */
function prefetchLead(timelineRef: TimelineRef, src: VideoFrameSource): number {
  const base = timelineRef && !timelineRef.current.identity ? SUBSET_PREFETCH_LEAD_SEC : PREFETCH_LEAD_SEC;
  return Math.min(base, prefetchHorizon(src) / 2);
}
/** Paused seeks closer together than this are a scrub in progress (a drag, a
 *  held arrow key): each shows only its keyframe until the scrub settles. */
const SCRUB_RAPID_MS = 200;
/** Quiet time after the last scrub seek before the exact frame is decoded. */
const SCRUB_SETTLE_MS = 120;

// Everything this hook holds a clock for — currentTimeRef, the selection, the
// duration it clamps against — is DISPLAY time. VideoFrameSource is the one
// consumer that isn't: it decodes and caches frames by real position in the
// file, so every time handed to it has to be converted first. This helper
// is that conversion for single instants (seek targets, frozen frames).
//
// Under a subset the two axes differ and the frame source stays live (the
// effective mode is Accurate — see subsetVideoMode), so this conversion is
// load-bearing. Windows of PLAYBACK (preroll, rolling prefetch) are converted
// with sourceRangesForDisplayRange instead, since they can cross joins.
function toSourceTime(timelineRef: TimelineRef, t: number): number {
  return timelineRef ? timelineRef.current.toSource(t) : t;
}

// Dual-transport abstraction over AudioEngine and VideoElementEngine. Owns the
// playback state (isPlaying/isBuffering/speed/volume/mute), the playback-clock
// refs (currentTime + its store), the play-token guard, the seek mirror ref,
// and both engine refs. Exposes one transport interface (togglePlay/seek/
// getMediaTime/...) so callers never branch on which engine is live.
export function usePlaybackTransport({
  project,
  isAudioTrack,
  isAudioTrackRef,
  videoMode,
  videoModeRef,
  videoSrc,
  videoSrcRef,
  duration,
  durationRef,
  selection,
  selectionRef,
  frameSourceRef,
  videoPrefetchEndRef,
  videoPrefetchBusyRef,
  prerollVideo,
  frameSourceVersion,
  timelineRef,
  spectrogramRef,
  examplePlayer,
  addLog,
  enabled = true,
}: UsePlaybackTransportArgs) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);

  // Whether the spectrogram auto-scrolls to keep the playhead centered.
  // Toggled by the 'c' shortcut below; read via ref inside that handler so it
  // always sees the latest value without re-registering the binding.
  const [playheadLocked, setPlayheadLocked] = useState(project.preferences.uiSettings?.playheadLocked ?? false);
  const playheadLockedRef = useRef(playheadLocked);
  useEffect(() => { playheadLockedRef.current = playheadLocked; }, [playheadLocked]);
  // Shared by the 'c' hotkey, the toolbar button and the guide's live copy.
  const togglePlayheadLock = useCallback(() => {
    const willLock = !playheadLockedRef.current;
    setPlayheadLocked(willLock);
    if (willLock) spectrogramRef.current?.recenterPlayhead();
  }, [spectrogramRef]);

  // Running-time readout format (see components/Toolbar.tsx). Persisted per-project;
  // single-file mode passes no uiSettings, so it stays plain session state there.
  const [timeDisplayUnit, setTimeDisplayUnit] = useState<TimeDisplayUnit>(
    project.preferences.uiSettings?.timeDisplayUnit ?? 'seconds'
  );
  // The elapsed-time unit 'datetime' falls back to on a track whose filename
  // carries no parseable timestamp. Kept in step with every non-datetime pick.
  const [fallbackTimeDisplayUnit, setFallbackTimeDisplayUnit] = useState<ElapsedTimeDisplayUnit>(
    project.preferences.uiSettings?.fallbackTimeDisplayUnit
      ?? (project.preferences.uiSettings?.timeDisplayUnit === 'hms' ? 'hms' : 'seconds')
  );
  const chooseTimeDisplayUnit = useCallback((u: TimeDisplayUnit) => {
    setTimeDisplayUnit(u);
    if (u !== 'datetime') setFallbackTimeDisplayUnit(u);
  }, []);

  // Volume: 0 to 8 (800% / +18dB approx). The output limiter keeps the hot end
  // from hurting.
  const [volume, setVolume] = useState(project.preferences.uiSettings?.volume ?? DEFAULT_UI_SETTINGS.volume);
  const [muted, setMuted] = useState(false);

  // Pitch-preserving playback speed (0.25–4.0, persisted per-project).
  const [playbackSpeed, setPlaybackSpeed] = useState(project.preferences.uiSettings?.playbackSpeed ?? DEFAULT_UI_SETTINGS.playbackSpeed);
  // Last non-1.0 speed picked by the user; restored by the gauge-icon toggle.
  const [lastDefinedSpeed, setLastDefinedSpeed] = useState(
    project.preferences.uiSettings?.lastDefinedSpeed
      ?? (project.preferences.uiSettings?.playbackSpeed && project.preferences.uiSettings.playbackSpeed !== 1
            ? project.preferences.uiSettings.playbackSpeed
            : DEFAULT_UI_SETTINGS.lastDefinedSpeed)
  );

  const engineRef = useRef<AudioEngine | null>(null);
  // Alternate transport for Fast / Mixed-without-selection: the <video> element
  // plays its own audio. Exactly one of these two engines is "active" at a time
  // (see activeTransport); the orchestrator drives them through one interface.
  const videoEngineRef = useRef<VideoElementEngine | null>(null);
  // Ref so the onEnded closure (created once on mount) can read the latest seek function
  const seekRef = useRef<typeof seek | null>(null);

  const currentTimeRef = useRef(0);
  // Ref-based pub/sub for playback time. Updated ~50/sec by the engine's
  // onTimeUpdate; canvas consumers (spectrogram playhead, buzzdetect line,
  // toolbar readout) subscribe and redraw imperatively instead of re-rendering
  // the whole window tree. Set ONLY from the media clock — same place the old
  // currentTime state was set — so the playhead stays sample-locked to playback.
  const currentTimeStoreRef = useRef(createCurrentTimeStore());

  // Monotonic token invalidated whenever user interrupts playback. Async
  // preroll awaits check this so stale resolutions don't start the engine
  // after the user has pressed pause or triggered a new play.
  const playTokenRef = useRef(0);
  // True between the user asking to play and the transport actually being told
  // to (the canvas preroll await), when `transport.isActive` is still false. A
  // seek in that window must restart playback rather than cancel it.
  const playPendingRef = useRef(false);
  // Rapid-scrub detection for paused seeks (see SCRUB_RAPID_MS).
  const lastPausedSeekAtRef = useRef(0);
  const scrubSettleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (scrubSettleTimerRef.current !== null) clearTimeout(scrubSettleTimerRef.current);
  }, []);

  // Create engine on mount, destroy on unmount
  useEffect(() => {
    // Kick a video prefetch chunk starting at prevBufferedTo. Chains immediately
    // when the chunk finishes so decode pipelines ahead of the playhead even when
    // decoding takes longer than the chunk's playback duration (dense GOPs, or a
    // software decoder on a slow machine).
    //
    // videoPrefetchEndRef — the buffer edge — is DISPLAY time, like the playhead
    // it is compared against (prerollVideo sets it the same way). Each chunk is
    // the next PREFETCH_CHUNK_SEC of playback, mapped to source ranges: under a
    // subset that is the next kept spans wherever they sit in the file, so the
    // picture is already decoded when playback crosses a join.
    const kickVideoPrefetch = (prevBufferedTo: number) => {
      const src = frameSourceRef.current;
      if (!src || videoPrefetchBusyRef.current) return;
      // Always start from the buffer edge, not max(edge, t). Starting from t
      // when t > prevBufferedTo causes the chunk to overlap the just-completed
      // one, forcing a re-decode of already-cached frames. The all-cached
      // fast-path in ensureRanges handles frames at prevBufferedTo already cached.
      const chunkStart = prevBufferedTo;
      const timeline = timelineRef?.current;
      // Playback bounded by a selection stops at its end, so frames past it are
      // never shown. Decoding them anyway is worse than wasted on a loop: under
      // memory pressure they're the farthest-future frames, evicted first, and
      // decoded all over again on every replay.
      const sel = selectionRef.current;
      const fileDur = (timeline ? timeline.duration : durationRef.current) || chunkStart + PREFETCH_CHUNK_SEC;
      const dur = sel && chunkStart < sel.end ? Math.min(fileDur, sel.end) : fileDur;
      // Never decode further ahead of the playhead than the frame cache holds:
      // past that, each new frame evicts one that is about to be shown.
      const horizon = prefetchHorizon(src);
      const hardEnd = Math.min(dur, currentTimeRef.current + horizon);
      let chunkEnd = Math.min(chunkStart + PREFETCH_CHUNK_SEC, hardEnd);
      if (chunkStart >= chunkEnd) return;
      const ranges = timeline
        ? sourceRangesForDisplayRange(timeline, chunkStart, chunkEnd)
        : [{ start: chunkStart, end: chunkEnd }];
      // End the chunk just before a keyframe, so the NEXT chunk starts on one
      // rather than re-decoding this GOP's frames from its keyframe — most of a
      // chunk's work on long-GOP video. Stretches or shrinks the last range to
      // get there, within hardEnd and, under a subset, the kept span it is in.
      const last = ranges[ranges.length - 1];
      if (last) {
        const spanEnd = timeline && !timeline.identity
          ? timeline.spans[timeline.spanIndexAtDisplay(chunkEnd - 1e-6)].srcEnd
          : Infinity;
        const hardSrc = Math.min(spanEnd, last.end + (hardEnd - chunkEnd));
        // If only the horizon keeps this chunk from reaching the next keyframe,
        // wait: a later tick, with the playhead further on, can end it there.
        // The next onTimeUpdate retries, as the chunk isn't marked busy.
        if (shouldWaitForKeyframe({
          nextKeyEndSrc: src.nextKeyframeEnd(last.start),
          hardSrc,
          reachSrc: Math.min(spanEnd, last.end + (dur - chunkEnd)),
          srcToDisplay: chunkEnd - last.end,
          horizonSec: horizon,
          bufferedTo: prevBufferedTo,
        })) return;
        const aligned = src.keyframeAlignedEnd(last.start, last.end, hardSrc);
        if (aligned > last.start && aligned !== last.end) {
          chunkEnd += aligned - last.end;
          last.end = aligned;
        }
      }
      videoPrefetchBusyRef.current = true;
      videoPrefetchEndRef.current = chunkEnd;
      src.ensureRanges(ranges, 'rollingPrefetch')
        // Superseded (a seek's preroll, a selection warm): those frames may not
        // have been decoded, so pull the edge back for the next tick to retry.
        .then((done) => { if (!done && videoPrefetchEndRef.current === chunkEnd) videoPrefetchEndRef.current = prevBufferedTo; })
        .catch(() => { videoPrefetchEndRef.current = prevBufferedTo; })
        .finally(() => {
          videoPrefetchBusyRef.current = false;
          if (src !== frameSourceRef.current) return;
          // Chain immediately: don't wait for the next onTimeUpdate tick.
          // If the decode took longer than playback, the playhead may already
          // be close to the new buffer edge — kick the next chunk now.
          // Only while playing: a decode now cancels any it supersedes, and a
          // chain left running after pause would cancel a paused scrub's.
          const buf = videoPrefetchEndRef.current;
          if (src && engineRef.current?.isActive && currentTimeRef.current + prefetchLead(timelineRef, src) >= buf) kickVideoPrefetch(buf);
        });
    };

    // Shared playback callbacks — both transports (AudioEngine and
    // VideoElementEngine) report through these so play/pause/EOF behave
    // identically regardless of which one is active.
    const setPlayhead = (t: number) => {
      currentTimeRef.current = t;
      currentTimeStoreRef.current.set(t);
    };
    // Every terminal callback clears isBuffering, not just onPlaying. onPlaying
    // fires at most once per play(), so an underrun raised after it used to
    // leave isBuffering stuck true for good — which shows a permanent spinner
    // and, worse, makes togglePlay take its `isPlaying || isBuffering` pause
    // branch, so the next space press does nothing instead of starting playback.
    const onPlaying = () => { setIsPlaying(true); setIsBuffering(false); };
    const onPaused = () => { setIsPlaying(false); setIsBuffering(false); };
    const onEnded = () => {
      // Return playhead to selection start. Do NOT auto-scroll — when playing
      // within a selection the user positioned the canvas intentionally; jumping
      // it on every loop is disorienting.
      const sel = selectionRef.current;
      if (sel) seekRef.current?.(sel.start, false);
      setIsPlaying(false);
      setIsBuffering(false);
    };

    engineRef.current = new AudioEngine({
      onTimeUpdate: (t) => {
        setPlayhead(t);
        // Rolling video prefetch: keep frames decoded ahead of the playhead.
        // Only run when the canvas path is the live renderer; in `mixed` without
        // a selection (showing the <video> fallback) and in `fast`/`off`, this
        // would just waste decode CPU on hardware that already can't keep up.
        // Refs read current values inside this once-mounted closure.
        const mode = videoModeRef.current;
        const canvasLive = wantsCanvasRenderer(mode, selectionRef.current !== null);
        const fsrc = frameSourceRef.current;
        if (canvasLive && fsrc && !videoPrefetchBusyRef.current) {
          const bufferedTo = videoPrefetchEndRef.current;
          // A seek far past the edge leaves the edge where it was; restart
          // from the playhead rather than decoding the stretch it skipped.
          if (bufferedTo < t - 1) kickVideoPrefetch(t);
          else if (t + prefetchLead(timelineRef, fsrc) >= bufferedTo) kickVideoPrefetch(bufferedTo);
        }
      },
      onPlaying,
      onPaused,
      onEnded,
      onBufferUnderrun: () => setIsBuffering(true),
      onBufferRecovered: () => setIsBuffering(false),
      onDebugLog: (msg, type = 'info') => addLog(msg, type),
    });

    // The <video>-element transport. No prefetch (the element decodes itself);
    // no buffer-underrun signal (the browser handles its own buffering).
    videoEngineRef.current = new VideoElementEngine({
      onTimeUpdate: setPlayhead,
      onPlaying,
      onPaused,
      onEnded,
    });

    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
      videoEngineRef.current?.dispose();
      videoEngineRef.current = null;
    };
  }, []);

  // Whether the <video> element — not the AudioEngine — is the active transport.
  // The same predicate VideoPane uses to choose what to render
  // (isVideoElementTransport): if the two disagreed, the rendered element and
  // the transport driving it would too, leaving the <video> element mounted but
  // never played/seeked (frozen on frame 1).
  const usesVideoTransport = useCallback((): boolean => (
    isVideoElementTransport({
      isAudioTrack: isAudioTrackRef.current,
      hasVideoSrc: !!videoSrcRef.current,
      mode: videoModeRef.current,
      hasSelection: selectionRef.current !== null,
      hasFrameSource: !!frameSourceRef.current,
      timelineIsIdentity: !timelineRef || timelineRef.current.identity,
    })
  ), [isAudioTrackRef, videoSrcRef, videoModeRef, selectionRef, frameSourceRef, timelineRef]);

  // The active transport. AudioEngine and VideoElementEngine expose the same
  // play/pause/seek/getMediaTime/setGain/setPlaybackSpeed/isPlaying surface, so
  // callers never branch on which one is live.
  const activeTransport = useCallback(
    (): PlaybackTransport | null => (usesVideoTransport() ? videoEngineRef.current : engineRef.current),
    [usesVideoTransport],
  );

  // Stable callback passed to CanvasVideoPlayer's rAF loop. Reading from the
  // engine directly (rather than the currentTime state) avoids a frame of
  // lag: React commits on rAF, so currentTime is always one tick behind.
  const getMediaTime = useCallback((): number => {
    return activeTransport()?.getMediaTime() ?? 0;
  }, [activeTransport]);

  // Stable: bind the <video> element to its transport. Must not change identity
  // per-render, or VideoPlayer's exposure effect churns and detaches mid-play.
  const attachVideoElement = useCallback((el: HTMLVideoElement | null) => {
    videoEngineRef.current?.attach(el);
  }, []);

  // `e` is passed only by the spacebar binding. Every "Nms after play" figure in
  // the engine's log is stamped inside AudioEngine.play(), i.e. after the main
  // thread got around to the keystroke — so a main thread running seconds behind
  // (spectrogram work, GC, a React commit storm) is invisible in those numbers
  // and looks exactly like output latency. `KeyboardEvent.timeStamp` is on the
  // same clock as `performance.now()`, so their difference is the one reading
  // that tells "the app was slow to react" apart from "the sound was late".
  const togglePlay = useCallback(async (e?: KeyboardEvent) => {
      // Guarded on the event type, not just its presence: togglePlay is also
      // wired straight to the toolbar's onClick, which hands it a React
      // synthetic mouse event this reading would mislabel.
      const inputLagMs = e?.type === 'keydown' && typeof e.timeStamp === 'number'
        ? performance.now() - e.timeStamp
        : null;
      const transport = activeTransport();
      if (isPlaying || isBuffering) {
          // Invalidate any in-flight preroll so its resolution can't start playback
          playTokenRef.current += 1;
          playPendingRef.current = false;
          // Pause BOTH engines, not just the one activeTransport() currently
          // names. usesVideoTransport() reads frameSourceRef, which is populated
          // asynchronously (useVideoFrameSource) with nothing the transport-flip
          // effect below depends on — so the active engine can change mid-play
          // without that effect firing, and pausing only the "active" one would
          // leave the other running to EOF. pause() is idempotent on both.
          engineRef.current?.pause();
          videoEngineRef.current?.pause();
          setIsPlaying(false);
          setIsBuffering(false);
          return;
      }
      // Starting main playback stops any example clip — they can't both sound.
      examplePlayer.stop();
      const sel = selectionRef.current;
      // Resume from the transport's scheduled cursor, NOT the playhead: the
      // playhead is compensated for output latency, and restarting there replays
      // audio the device has already been handed (see AudioEngine.getResumeTime).
      const curTime = transport?.getResumeTime() ?? currentTimeRef.current;
      let startSec = curTime;
      // If there's a selection and the playhead is outside it, restart from selection start
      if (sel && (curTime >= sel.end - 0.05 || curTime < sel.start)) {
          startSec = sel.start;
          seek(sel.start, true);
      } else if (!sel && duration > 0 && curTime >= duration - 0.05) {
          // At end of track with no selection — return to beginning
          startSec = 0;
          seek(0, true);
      }
      // A paused scrub's frozen frame is released by that scrub's own completion,
      // which the token bump below cancels — so release it here or the canvas
      // would stay on the pre-scrub frame for the whole play.
      frameSourceRef.current?.clearDisplayFreeze();
      setIsBuffering(true);
      playPendingRef.current = true;
      const token = ++playTokenRef.current;
      addLog(`[togglePlay] playToken=${token} startSec=${startSec.toFixed(3)} sel=${sel ? `${sel.start.toFixed(3)}-${sel.end.toFixed(3)}` : 'none'} isAudioTrack=${isAudioTrack}`
        + (inputLagMs !== null ? ` keypress->handler=${inputLagMs.toFixed(0)}ms` : ''));
      // Canvas path only: pre-roll so the first frame at startSec is decoded
      // BEFORE the engine schedules audio (short selections could otherwise end
      // before any frame renders). The <video>-element transport decodes itself,
      // and audio-only tracks have no frames, so both skip the wait.
      if (frameSourceRef.current && !usesVideoTransport()) {
          // Display time: prerollVideo maps it to source ranges itself, so a
          // first stretch that crosses subset joins is decoded on both sides.
          await prerollVideo(startSec, sel?.end);
          if (token !== playTokenRef.current) return; // user interrupted
      }
      // isPlaying is set to true only when onPlaying fires. endSec enables the
      // bounded selection stop on whichever transport is active.
      playPendingRef.current = false;
      transport?.play(startSec, sel ? sel.end : undefined);
  }, [isPlaying, isBuffering, isAudioTrack, duration, prerollVideo, addLog, activeTransport, usesVideoTransport, examplePlayer, selectionRef, frameSourceRef, timelineRef]);

  const seek = useCallback(async (time: number, scrollView = false) => {
      const transport = activeTransport();
      // Playing OR still buffering toward it (see playPendingRef): both must
      // restart after the seek, or the buffering spinner strands.
      const wasPlaying = (transport?.isActive ?? false) || playPendingRef.current;
      // AudioEngine.seek() cancels its scheduled audio (we restart below if it
      // was playing); VideoElementEngine.seek() just moves currentTime and keeps
      // the element playing — so the element needs no restart.
      const prevTime = currentTimeRef.current;
      transport?.seek(time);
      currentTimeRef.current = time;
      currentTimeStoreRef.current.set(time);
      // Notify the frame source so its eviction window follows the scrub position.
      // Kick a small ensureRange while paused so a scrub shows the correct frame
      // (rather than a stale one from the prior window). On the canvas path,
      // freeze the canvas at the pre-seek frame synchronously — this prevents
      // the GOP decode animation from being visible before the React overlay
      // renders (which is async and can lag several rAF ticks behind).
      if (!isAudioTrack && frameSourceRef.current) {
          // Source time: the frame source's window, its frozen frame and its
          // scrub decode are all keyed on position in the file.
          const srcTime = toSourceTime(timelineRef, time);
          const srcDuration = timelineRef ? timelineRef.current.sourceDuration : durationRef.current;
          const scrubEnd = Math.min(srcTime + 0.5, srcDuration || srcTime + 0.5);
          frameSourceRef.current.notifyPlayhead(srcTime);
          if (!wasPlaying && !usesVideoTransport()) {
              const fs = frameSourceRef.current;
              setIsBuffering(true);
              const token = ++playTokenRef.current;
              const decodeExact = (retry = true) => {
                  const settle = () => {
                      if (token === playTokenRef.current && frameSourceRef.current === fs) {
                          fs.clearDisplayFreeze();
                          setIsBuffering(false);
                      }
                  };
                  fs.ensureRange(srcTime, scrubEnd, 'seekScrub').then((done) => {
                      // Superseded by an unrelated decode (e.g. the selection
                      // warm) while this seek is still current: try once more —
                      // the target frame may never have been decoded.
                      if (!done && retry && token === playTokenRef.current && frameSourceRef.current === fs) decodeExact(false);
                      else settle();
                  }, settle);
              };
              const nowMs = performance.now();
              const rapid = nowMs - lastPausedSeekAtRef.current < SCRUB_RAPID_MS;
              lastPausedSeekAtRef.current = nowMs;
              if (scrubSettleTimerRef.current !== null) clearTimeout(scrubSettleTimerRef.current);
              scrubSettleTimerRef.current = null;
              if (rapid) {
                  // Mid-scrub: decoding to the exact frame costs up to a whole
                  // GOP and the next seek would cancel it anyway. Show the
                  // keyframe at/before the target instead — one frame, cheap —
                  // so the picture follows the scrub, and decode the exact frame
                  // once the seeks stop.
                  const kt = fs.keyframeTimeAtOrBefore(srcTime);
                  fs.freezeDisplayAt(kt);
                  fs.ensureRange(kt, kt, 'scrubPreview').catch(() => {});
                  scrubSettleTimerRef.current = setTimeout(() => {
                      scrubSettleTimerRef.current = null;
                      if (token === playTokenRef.current && frameSourceRef.current === fs) decodeExact();
                  }, SCRUB_SETTLE_MS);
              } else {
                  // Hold the pre-seek frame until the target is decoded, so the
                  // GOP's intermediate frames don't flash past.
                  fs.freezeDisplayAt(toSourceTime(timelineRef, prevTime));
                  decodeExact();
              }
          } else if (!wasPlaying) {
              frameSourceRef.current.ensureRange(srcTime, scrubEnd, 'seekScrub')
                .catch(() => {});
          }
      }
      if (scrollView) spectrogramRef.current?.scrollToTime(time);
      // Restart the AudioEngine from the new position if it was playing. The
      // <video>-element transport plays straight through a currentTime write, so
      // it's excluded here.
      if (wasPlaying && !usesVideoTransport()) {
          if (time < durationRef.current) {
              const sel = selectionRef.current;
              setIsBuffering(true);
              playPendingRef.current = true;
              const token = ++playTokenRef.current;
              if (frameSourceRef.current) {
                  await prerollVideo(time, sel?.end);
                  if (token !== playTokenRef.current) return;
              }
              playPendingRef.current = false;
              engineRef.current?.play(time, sel ? sel.end : undefined);
          } else {
              // Seeked to/past end — stop cleanly rather than hanging
              playPendingRef.current = false;
              setIsPlaying(false);
              setIsBuffering(false);
          }
      }
  }, [isAudioTrack, prerollVideo, activeTransport, usesVideoTransport, durationRef, selectionRef, frameSourceRef, spectrogramRef, timelineRef]);

  // Keep seekRef in sync with seek so the mount-time onEnded closure always calls the latest version
  useEffect(() => { seekRef.current = seek; }, [seek]);

  // A frame source that just opened (a track opened, or a canvas mode picked)
  // has nothing decoded yet. Decode the frame at the playhead, wherever it is,
  // so the canvas doesn't show some other part of the file until play starts.
  useEffect(() => {
    if (!frameSourceRef.current || isPlaying) return;
    seekRef.current?.(currentTimeRef.current);
  }, [frameSourceVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  // Call when a selection is cancelled/cleared while it's driving playback's
  // bounded stop, so playback continues through to EOF instead of stopping at
  // the now-stale selection end ("ghost" stop point). Both engines implement
  // clearEndSec() and undo their own stop point without interrupting the audio
  // already in flight — see AudioEngine.clearEndSec for how that's done there.
  const clearSelectionEnd = useCallback(() => {
    if (!isPlaying) return;
    activeTransport()?.clearEndSec();
  }, [isPlaying, activeTransport]);

  // Counterpart to clearSelectionEnd for a selection that appears mid-playback
  // (e.g. a buzzdetect frame click seeks first, then selects): bound the running
  // play at its end, restarting only if the engine had already scheduled past it.
  // Leaves playback alone when the playhead is outside the selection.
  const bindSelectionEnd = useCallback((sel: Selection) => {
    const transport = activeTransport();
    if (!transport?.isActive) return;
    const t = transport.getMediaTime();
    if (t < sel.start || t >= sel.end) return;
    if (!transport.setEndSec(sel.end)) transport.play(transport.getResumeTime(), sel.end);
  }, [activeTransport]);

  // Keep both transports' gain in sync with the volume slider and mute button.
  // VideoElementEngine clamps to the element's 0–1 range (no boost above unity).
  useEffect(() => {
    const gain = muted ? 0 : volume;
    engineRef.current?.setGain(gain);
    videoEngineRef.current?.setGain(gain);
  }, [volume, muted]);

  // Sync playback speed to both transports. Both preserve pitch: AudioEngine
  // with its own stretchers, the <video> element with the browser's.
  useEffect(() => {
    engineRef.current?.setPlaybackSpeed(playbackSpeed);
    videoEngineRef.current?.setPlaybackSpeed(playbackSpeed);
  }, [playbackSpeed]);

  // Switching the active transport mid-play (mode change, or committing/clearing
  // a selection in Mixed) would otherwise leave the previous one running. Stop
  // both cleanly whenever the active transport flips.
  const prevUsesVideoRef = useRef(false);
  useEffect(() => {
    const now = usesVideoTransport();
    if (now === prevUsesVideoRef.current) return;
    prevUsesVideoRef.current = now;
    playTokenRef.current += 1;
    playPendingRef.current = false;
    engineRef.current?.pause();
    videoEngineRef.current?.pause();
    setIsPlaying(false);
    setIsBuffering(false);
    // Hand the playhead to the transport taking over. Each engine keeps its
    // own position, and the incoming one's is stale (a freshly mounted <video>
    // element sits at 0), so without this the next play started from there.
    // Child effects run first, so a newly mounted element is attached by now;
    // one still loading applies the seek on `canplay`. Through seek() rather
    // than the engine alone so the canvas also decodes the frame shown.
    seekRef.current?.(currentTimeRef.current);
  }, [videoMode, isAudioTrack, videoSrc, selection, usesVideoTransport]);

  useHotkeys([
    { key: ',', handler: () => {
      if (isAudioTrackRef.current) return;
      const frameDuration = frameSourceRef.current?.getFrameDuration() ?? (1 / 30);
      seek(Math.max(0, currentTimeRef.current - frameDuration));
    }},
    { key: '.', handler: () => {
      if (isAudioTrackRef.current) return;
      const frameDuration = frameSourceRef.current?.getFrameDuration() ?? (1 / 30);
      seek(Math.min(durationRef.current, currentTimeRef.current + frameDuration));
    }},
    { key: ' ', handler: togglePlay },
    { key: 'r', handler: () => setPlaybackSpeed(playbackSpeed === 1 ? lastDefinedSpeed : 1) },
    { key: 'm', handler: () => setMuted(prev => !prev), preventDefault: false },
    { key: 'c', handler: togglePlayheadLock },
  ], enabled);

  return {
    isPlaying, setIsPlaying,
    isBuffering, setIsBuffering,
    playbackSpeed, setPlaybackSpeed,
    lastDefinedSpeed, setLastDefinedSpeed,
    volume, setVolume,
    muted, setMuted,
    playheadLocked, setPlayheadLocked, togglePlayheadLock,
    timeDisplayUnit, setTimeDisplayUnit, fallbackTimeDisplayUnit, setFallbackTimeDisplayUnit, chooseTimeDisplayUnit,
    engineRef,
    videoEngineRef,
    seekRef,
    bindSelectionEnd,
    playTokenRef,
    currentTimeRef,
    currentTimeStoreRef,
    togglePlay,
    seek,
    clearSelectionEnd,
    usesVideoTransport,
    activeTransport,
    getMediaTime,
    attachVideoElement,
  };
}
