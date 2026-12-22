import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, AlertCircle, VideoOff } from 'lucide-react';
import VideoPlayer from './VideoPlayer';
import CanvasVideoPlayer from './CanvasVideoPlayer';
import VideoZoomLayer from './VideoZoomLayer';
import { VideoFrameSource } from '../utils/VideoFrameSource';
import { wantsCanvasRenderer, displayVideoMode, isVideoElementTransport } from '../utils/videoPlaybackMode';
import { useHotkeys } from '../hooks/useHotkeys';
import type { VideoMode } from '../types';
import type { CurrentTimeStore } from '../utils/currentTimeStore';
import { isLinux } from '../utils/platform';
import {
  DEFAULT_VIEWPORT,
  computeFit,
  drawLetterboxed,
  isZoomed,
  panViewport,
  pictureRect,
  type Viewport,
} from '../utils/videoZoom';
import { videoPane as videoP } from '../copy/ui';
import { useNonPassiveWheel } from '../hooks/useNonPassiveWheel';

// MediaError codes (https://developer.mozilla.org/docs/Web/API/MediaError):
// 3 = DECODE, 4 = SRC_NOT_SUPPORTED. On Linux, code 4 from the <video>
// element is usually NOT a missing codec — WebKitGTK's GStreamer-backed
// media pipeline doesn't support Tauri's asset:// custom URI scheme at all
// (https://bugs.webkit.org/show_bug.cgi?id=146351), so this fires even when
// the file plays fine in Accurate mode (which fetches bytes directly instead
// of pointing <video> at asset://). See videoElementErrorLinux in copy/ui.ts.
const DECODE_ERROR_CODES = new Set([3, 4]);
// 2 = NETWORK — the element couldn't even fetch the bytes (e.g. the file
// went away mid-read, a removable drive was disconnected).
const READ_ERROR_CODE = 2;

interface VideoPaneProps {
  frameSource: VideoFrameSource | null;
  frameSourceVersion: number;
  /** True once the current frame source's WebCodecs decoder has reported it
   *  has no decoder for this file's codec (Accurate/Mixed path). On some
   *  platforms this is the only signal we get for that failure — open()
   *  can resolve successfully before decode() fails asynchronously. */
  frameSourceDecodeError: boolean;
  /** True when the canvas path can't show this file at all (format, a failed
   *  open, or no decoder). Only shown as such under a subset, where the canvas
   *  is the only renderer that can follow the timeline. */
  frameSourceUnavailable: boolean;
  /** False while a subset cuts the timeline. The <video> element can't follow
   *  a cut timeline, so it is never rendered then, and only Off and Accurate
   *  can be picked (see subsetVideoMode). */
  timelineIsIdentity: boolean;
  isAudioTrack: boolean;
  videoSrc: string | null;
  isProcessing: boolean;
  isBuffering: boolean;
  /** The playhead's position in the FILE, in seconds — the clock the frame-
   *  accurate canvas draws against. Source time, not display time: under a
   *  subset the caller converts first (see utils/subsetTimeline). Only the
   *  canvas path uses it; the <video> element owns its own clock. */
  getFrameTime: () => number;
  /** Ticks as the playhead moves, for the canvas path's redraws. */
  currentTimeStore: CurrentTimeStore;
  onDebugLog: (msg: string, type?: 'info' | 'error') => void;
  onDurationChange?: (d: number) => void;
  /** The video mode IN EFFECT (after subsetVideoMode). Determines which player
   *  is mounted and what the picker shows. */
  videoMode: VideoMode;
  /** Whether the user has an active selection. Used by `mixed` mode to flip
   *  to the frame-accurate canvas path. */
  hasSelection: boolean;
  /** Persist a mode change picked from the corner picker. */
  onVideoModeChange: (mode: VideoMode) => void;
  /** Exposes the fallback <video> element to the parent so VideoElementEngine
   *  can drive transport on it (Fast / Mixed-without-selection). */
  onVideoElement?: (el: HTMLVideoElement | null) => void;
  /** Display-only brightness/contrast, as CSS filter percentages (100 = neutral).
   *  Owned by the parent so it can be persisted per-project. */
  brightness: number;
  contrast: number;
  onBrightnessChange: (v: number) => void;
  onContrastChange: (v: number) => void;
}

export default function VideoPane({
  frameSource,
  frameSourceVersion,
  frameSourceDecodeError,
  frameSourceUnavailable,
  timelineIsIdentity,
  isAudioTrack,
  videoSrc,
  isProcessing,
  isBuffering,
  getFrameTime,
  currentTimeStore,
  onDebugLog,
  onDurationChange,
  videoMode,
  hasSelection,
  onVideoModeChange,
  onVideoElement,
  brightness,
  contrast,
  onBrightnessChange,
  onContrastChange,
}: VideoPaneProps) {
  // Pick the renderer based on mode.
  //   off:   custom "Video Disabled" placeholder (no element to drive)
  //   fast:  <video> displays the picture and plays its own audio (free-running)
  //   mixed: <video> by default; canvas (frame-accurate) once a selection exists
  //   accurate: canvas whenever a frame source is available
  const canvasAvailable = !!frameSource && !isAudioTrack;
  const wantsCanvas = wantsCanvasRenderer(videoMode, hasSelection);
  const usingCanvas = canvasAvailable && wantsCanvas;
  // What the mode picker shows — falls back to 'fast' when this format has no
  // frame source, without touching the persisted videoMode (see displayVideoMode).
  const displayMode = displayVideoMode(videoMode, hasSelection, !!frameSource);
  // True when mode=off but the active track is a video — the pane displays a
  // "Video Disabled" placeholder instead of routing through <video>.
  const showDisabledPlaceholder = videoMode === 'off' && !isAudioTrack && !!videoSrc;
  const hasVideo = !isAudioTrack && videoMode !== 'off' && (usingCanvas || !!videoSrc);
  // The <video> element is the active sound source exactly when it's the live
  // renderer for a video file (Fast, and Mixed before a selection). Then it
  // plays its own audio and must not be muted; VideoElementEngine drives it.
  const videoElementIsTransport = isVideoElementTransport({
    isAudioTrack, hasVideoSrc: !!videoSrc, mode: videoMode, hasSelection, hasFrameSource: !!frameSource,
    timelineIsIdentity,
  });
  // Under a cut timeline the <video> element is never shown: until the frame
  // source is open the pane stays black, and if it can't open, says why.
  const subsetWithoutCanvas = !timelineIsIdentity && !usingCanvas && !isAudioTrack && videoMode !== 'off';

  // ── <video> load-error tracking (Fast / Mixed-without-selection) ───────
  // Native <video> failures are only meaningful for the <video>-driven paths;
  // the canvas (WebCodecs) path has its own independent decode pipeline.
  const [videoLoadErrorCode, setVideoLoadErrorCode] = useState<number | null>(null);
  // Bumped to remount the <video> element, which makes it load again. A failed
  // load is sticky on the element; without this, only opening another file
  // cleared "Can't display this video".
  const [loadAttempt, setLoadAttempt] = useState(0);
  useEffect(() => {
    setVideoLoadErrorCode(null);
  }, [videoSrc]);
  const retryVideoLoad = useCallback(() => {
    setVideoLoadErrorCode(null);
    setLoadAttempt(n => n + 1);
  }, []);
  // A mode change retries a failed load too: picking Fast after an error is the
  // natural thing to try, and it should work without reopening the file.
  const errorRef = useRef(videoLoadErrorCode);
  errorRef.current = videoLoadErrorCode;
  useEffect(() => {
    if (errorRef.current !== null) retryVideoLoad();
  }, [videoMode, retryVideoLoad]);
  const handleVideoLoadError = useCallback((code: number) => {
    // Code 1 (ABORTED) fires routinely when src is swapped/unmounted mid-load
    // — not a real failure, so it's not surfaced.
    if (code === 1) return;
    setVideoLoadErrorCode(code);
  }, []);

  const isDecodeError = videoLoadErrorCode !== null && DECODE_ERROR_CODES.has(videoLoadErrorCode);
  const isReadError = videoLoadErrorCode === READ_ERROR_CODE;

  // ── Video-mode picker expand/collapse on hover ──────────────────────────
  const [modePickerExpanded, setModePickerExpanded] = useState(false);
  const modePickerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleModePickerEnter = useCallback(() => {
    if (isAudioTrack) return;
    modePickerTimerRef.current = setTimeout(() => setModePickerExpanded(true), 200);
  }, [isAudioTrack]);
  const handleModePickerLeave = useCallback(() => {
    if (modePickerTimerRef.current) clearTimeout(modePickerTimerRef.current);
    setModePickerExpanded(false);
  }, []);

  // ── Zoom state (shared model; reset whenever the track changes) ────────
  const [viewport, setViewport] = useState<Viewport>(DEFAULT_VIEWPORT);
  const [zoomToolActive, setZoomToolActive] = useState(false);
  // Remembers the last zoomed-in viewport so Z can restore it.
  const lastZoomViewport = useRef<Viewport | null>(null);

  useEffect(() => {
    setViewport(DEFAULT_VIEWPORT);
    setZoomToolActive(false);
    lastZoomViewport.current = null;
  }, [frameSourceVersion, videoSrc, isAudioTrack]);

  // Z key toggles zoom state: saves/restores lastZoomViewport without
  // touching the tool. Shift+Z (in VideoZoomLayer) toggles the drawing tool.
  const handleToggleZoomState = useCallback(() => {
    setViewport(prev => {
      if (isZoomed(prev)) {
        lastZoomViewport.current = prev;
        return DEFAULT_VIEWPORT;
      } else {
        return lastZoomViewport.current ?? DEFAULT_VIEWPORT;
      }
    });
  }, []);

  useHotkeys([
    {
      key: 'z',
      handler: handleToggleZoomState,
    },
  ]);

  // Toggling the zoom tool does not affect the viewport.
  const handleZoomToolActiveChange = useCallback((active: boolean) => {
    setZoomToolActive(active);
  }, []);

  // Viewport changes from the zoom layer (buttons, marquee) update
  // lastZoomViewport so Z can restore them later.
  const handleViewportChange = useCallback((vp: Viewport) => {
    if (isZoomed(vp)) lastZoomViewport.current = vp;
    setViewport(vp);
  }, []);

  // Canvas path: push the viewport into the frame source (drawAt reads it).
  useEffect(() => {
    if (usingCanvas && frameSource) frameSource.setViewport(viewport);
  }, [usingCanvas, frameSource, viewport]);

  // Scroll-to-pan: keep a ref so the non-reactive wheel handler
  // always sees the latest viewport without re-registering the listener.
  const viewportRef = useRef(viewport);
  useEffect(() => { viewportRef.current = viewport; }, [viewport]);
  const fitRef = useRef(computeFit(0, 0, 0, 0));

  // ── Pane size + media dimensions (for fallback positioning / minimap) ──
  const containerRef = useRef<HTMLDivElement>(null);

  useNonPassiveWheel(containerRef, (e) => {
    if (!isZoomed(viewportRef.current)) return;
    e.preventDefault();
    const dx = e.deltaX / 1500;
    const dy = e.deltaY / 1500;
    setViewport(prev => panViewport(prev, dx, dy, fitRef.current));
  });

  const [boxSize, setBoxSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      setBoxSize({ w: r.width, h: r.height });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const [fallbackDims, setFallbackDims] = useState({ w: 0, h: 0 });
  const fallbackVideoRef = useRef<HTMLVideoElement | null>(null);

  // Stable so VideoPlayer's element-exposure effect (keyed on this callback's
  // identity) only fires on real mount/unmount/src-change — not on every render.
  // An unstable callback here re-runs that effect each render, and its cleanup
  // detaches the element from VideoElementEngine mid-playback (killing the
  // playhead rAF) before immediately re-attaching.
  const handleVideoElement = useCallback((el: HTMLVideoElement | null) => {
    fallbackVideoRef.current = el;
    onVideoElement?.(el);
  }, [onVideoElement]);
  const handleVideoDims = useCallback((w: number, h: number) => {
    setFallbackDims({ w, h });
  }, []);

  const canvasDims = usingCanvas && frameSource ? frameSource.getDimensions() : null;
  const frameW = usingCanvas ? canvasDims?.width ?? 0 : fallbackDims.w;
  const frameH = usingCanvas ? canvasDims?.height ?? 0 : fallbackDims.h;

  fitRef.current = computeFit(boxSize.w, boxSize.h, frameW, frameH);

  // Where the zoomed <video> element goes. Null while unzoomed: CSS
  // object-contain letterboxes it then.
  const fallbackPicture =
    !usingCanvas && isZoomed(viewport) && fallbackDims.w > 0 && boxSize.w > 0
      ? pictureRect(viewport, boxSize.w, boxSize.h, fallbackDims.w, fallbackDims.h)
      : null;

  // Minimap thumbnail source — canvas path uses the frame cache; fallback
  // samples the live <video> element.
  const drawThumbnail = useCallback(
    (canvas: HTMLCanvasElement) => {
      if (usingCanvas && frameSource) {
        frameSource.drawThumbnail(canvas);
        return;
      }
      const v = fallbackVideoRef.current;
      // null if the canvas path already gave this canvas a WebGL context
      const ctx = canvas.getContext('2d');
      if (ctx && v && v.videoWidth > 0) {
        drawLetterboxed(ctx, v, canvas.width, canvas.height, v.videoWidth, v.videoHeight);
      }
    },
    [usingCanvas, frameSource],
  );

  return (
    <div
      ref={containerRef}
      className="flex-1 relative overflow-hidden bg-black flex justify-center items-center"
    >
      {/* Renderer selection:
       *    - "Video Disabled" placeholder when mode=off on a video track
       *    - canvas: frame-accurate WebCodecs path for MP4/MOV
       *    - <video>: cheap, drifts ~100 ms vs the audio clock */}
      {showDisabledPlaceholder ? (
        <div className="w-full h-full flex flex-col items-center justify-center bg-black text-slate-500 select-none">
          <VideoOff size={48} className="mb-3 opacity-50" />
          <p className="text-lg font-medium">{videoP.videoDisabled}</p>
          <p className="text-xs text-slate-600 mt-1">{videoP.switchModesHint}</p>
        </div>
      ) : (
        <div
          className="w-full h-full"
          style={{ filter: `brightness(${brightness}%) contrast(${contrast}%)` }}
        >
          {subsetWithoutCanvas ? (
            frameSourceUnavailable ? (
              <div className="w-full h-full flex flex-col items-center justify-center bg-black text-slate-400 text-center px-8 select-none">
                <VideoOff size={40} className="mb-3 opacity-60" />
                <p className="text-base font-medium text-slate-300">{videoP.subsetVideoUnavailable}</p>
                <p className="text-sm text-slate-500 mt-2 max-w-md">{videoP.subsetVideoUnavailableHint}</p>
              </div>
            ) : (
              <div className="w-full h-full bg-black" />
            )
          ) : usingCanvas ? (
            <CanvasVideoPlayer
              key={frameSourceVersion}
              frameSource={frameSource!}
              getFrameTime={getFrameTime}
              currentTimeStore={currentTimeStore}
              onDebugLog={onDebugLog}
            />
          ) : (
            <VideoPlayer
              key={loadAttempt}
              src={videoSrc}
              isAudio={isAudioTrack}
              onDurationChange={onDurationChange}
              onDebugLog={onDebugLog}
              pictureRect={fallbackPicture}
              playsOwnAudio={videoElementIsTransport}
              onVideoDims={handleVideoDims}
              onVideoElement={handleVideoElement}
              onLoadError={handleVideoLoadError}
            />
          )}
        </div>
      )}

      {!showDisabledPlaceholder && !subsetWithoutCanvas &&
        ((!usingCanvas && (isDecodeError || isReadError)) || (usingCanvas && frameSourceDecodeError)) && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black text-slate-300 text-center px-8 select-none">
          <AlertCircle size={40} className="mb-3 text-[#e65161]" />
          <p className="text-lg font-medium">{videoP.codecErrorTitle}</p>
          {usingCanvas ? (
            <p className="text-sm text-slate-400 mt-2 max-w-md">
              {videoP.codecErrorDecode}{isLinux ? ` ${videoP.codecErrorDecodeHintLinux}` : ''}
            </p>
          ) : isDecodeError ? (
            <p className="text-sm text-slate-400 mt-2 max-w-md">
              {isLinux ? videoP.videoElementErrorLinux : videoP.videoElementError}
            </p>
          ) : (
            <p className="text-sm text-slate-400 mt-2 max-w-md">{videoP.codecErrorRead}</p>
          )}
          {!usingCanvas && (
            <button
              type="button"
              onClick={retryVideoLoad}
              className="mt-4 px-3 py-1 rounded bg-slate-700 hover:bg-slate-600 text-sm text-slate-200 transition-colors"
            >
              {videoP.retryLoad}
            </button>
          )}
        </div>
      )}

      {hasVideo && !subsetWithoutCanvas && !isProcessing && !isDecodeError && !isReadError && !frameSourceDecodeError && (
        <VideoZoomLayer
          viewport={viewport}
          onViewportChange={handleViewportChange}
          frameW={frameW}
          frameH={frameH}
          toolActive={zoomToolActive}
          onToolActiveChange={handleZoomToolActiveChange}
          onToggleZoomState={handleToggleZoomState}
          drawThumbnail={drawThumbnail}
          brightness={brightness}
          contrast={contrast}
          onBrightnessChange={onBrightnessChange}
          onContrastChange={onContrastChange}
        />
      )}

      {isProcessing && (
        <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center z-20">
          <Loader2 className="animate-spin text-[#e65161] mb-2" size={48} />
          <p className="text-[#e65161] font-medium">{videoP.processingMedia}</p>
          <p className="text-slate-400 text-sm mt-1">{videoP.loadingFile}</p>
        </div>
      )}
      {isBuffering && videoSrc && (
        <div className="absolute inset-0 bg-black/50 flex items-center justify-center z-20 pointer-events-none">
          <Loader2 className="animate-spin text-white" size={40} />
        </div>
      )}
      {/* Bottom-left video-mode picker. Collapsed to current mode label until hovered. */}
      <div
        className="absolute left-2 bottom-2 z-30 pointer-events-auto group"
        onMouseEnter={handleModePickerEnter}
        onMouseLeave={handleModePickerLeave}
      >
        {/* Collapsed view — fades out when expanded */}
        <div
          className={`flex flex-col items-start gap-1 transition-all duration-150 ${
            modePickerExpanded ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <span className="text-[10px] font-medium text-white leading-none px-1">{videoP.modeLabel}</span>
          <div className="bg-slate-900/70 backdrop-blur-sm border border-slate-700 group-hover:border-slate-500 rounded-md p-1 transition-colors duration-150">
            <span className="block px-2 py-0.5 rounded text-[11px] font-medium bg-slate-700 text-slate-300">
              {isAudioTrack ? 'Off' : displayMode.charAt(0).toUpperCase() + displayMode.slice(1)}
            </span>
          </div>
        </div>

        {/* Expanded picker — slides up and fades in from the pill's position */}
        <div
          className={`absolute bottom-0 left-0 flex flex-col transition-all duration-200 ${
            modePickerExpanded
              ? 'opacity-100 translate-y-0 pointer-events-auto'
              : 'opacity-0 translate-y-2 pointer-events-none'
          }`}
        >
          <div className="self-start bg-slate-900/70 backdrop-blur-sm border border-b-0 border-slate-500 rounded-t-md px-2 pt-0 pb-px">
            <span className="text-[9px] font-semibold tracking-widest text-slate-400 uppercase leading-none">{videoP.videoModeLabel}</span>
          </div>
          <div className="flex gap-1 rounded-b-md rounded-tr-md bg-slate-900/70 backdrop-blur-sm border border-slate-500 p-1">
            {(['off', 'fast', 'mixed', 'accurate'] as VideoMode[]).map(mode => {
              const tooltips: Record<VideoMode, string> = {
                off: 'No video display. Audio only — lightest on the CPU.',
                fast: "Smooth playback, but video runs independently — playhead approximate. Rate adjustable 0.5–2×. Best for slow machines.",
                mixed: 'Outside a selection, video plays independently (rate 0.5–2×). Inside a selection, the picture locks to the audio clock.',
                accurate: 'Full frame-accurate sync throughout. Heaviest on the CPU. MP4/MOV only — other formats fall back automatically.',
              };
              const active = isAudioTrack ? mode === 'off' : displayMode === mode;
              // Under a cut timeline Fast and Mixed would still mean Accurate.
              const locked = !timelineIsIdentity && (mode === 'fast' || mode === 'mixed');
              return (
                <button
                  key={mode}
                  type="button"
                  disabled={locked}
                  onClick={() => onVideoModeChange(mode)}
                  data-tooltip={locked ? videoP.subsetModeLocked : tooltips[mode]}
                  className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-[#e65161] text-white'
                      : locked
                        ? 'text-slate-600 cursor-default'
                        : 'text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {mode.charAt(0).toUpperCase() + mode.slice(1)}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
