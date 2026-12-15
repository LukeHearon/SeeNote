import React, { useEffect, useRef } from 'react';
import { Music } from 'lucide-react';

import type { Rect } from '../utils/videoZoom';
import { videoPlayer as videoPlayerCopy } from '../copy/ui';

interface VideoPlayerProps {
  src: string | null;
  isAudio: boolean;
  onDurationChange?: (d: number) => void;
  onDebugLog?: (msg: string, type?: 'info' | 'error') => void;
  /** Where the whole picture goes when zoomed (CSS px, relative to the pane;
   *  may overflow it) — the same placement the canvas path draws with. Null
   *  when unzoomed or before the intrinsic dimensions are known. */
  pictureRect?: Rect | null;
  /** Reports intrinsic video dimensions once metadata loads. */
  onVideoDims?: (w: number, h: number) => void;
  /** Exposes the underlying element so the parent can sample it (minimap) and
   *  drive playback through VideoElementEngine. */
  onVideoElement?: (el: HTMLVideoElement | null) => void;
  /** True when this element is the active sound source (Fast, and Mixed before a
   *  selection): it plays its own audio track and must not be muted. Audio
   *  tracks and the canvas-backed modes route sound through AudioEngine, so the
   *  element stays muted. */
  playsOwnAudio?: boolean;
  /** Fires with the native MediaError code (1-4) whenever the element's
   *  `error` event fires. Lets the parent distinguish a codec/container the
   *  machine can't decode (3, 4) from other failures. */
  onLoadError?: (code: number) => void;
}

// VideoPlayer renders the browser <video> element for two cases:
//   1. Audio tracks — a music-icon overlay; the element itself is hidden+muted.
//   2. Video in Fast mode (and Mixed before a selection), where the element both
//      displays the picture AND plays its own audio track (cheap, free-running,
//      not frame-accurate with the spectrogram). Transport — play/pause/seek/
//      clock — is driven externally by VideoElementEngine via the element handed
//      up through onVideoElement; this component is purely presentational.
// The frame-accurate CanvasVideoPlayer renders instead in Accurate mode (and Mixed
// once a selection exists) for MP4/MOV, with audio from AudioEngine.

export default function VideoPlayer({
  src,
  isAudio,
  onDurationChange,
  onDebugLog,
  pictureRect,
  onVideoDims,
  onVideoElement,
  playsOwnAudio = false,
  onLoadError,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    onVideoElement?.(videoRef.current);
    return () => onVideoElement?.(null);
  }, [onVideoElement, src]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const handleDuration = () => onDurationChange?.(video.duration);
    const handleError = () => {
      const err = video.error;
      const codeMap: Record<number, string> = {
        1: 'MEDIA_ERR_ABORTED',
        2: 'MEDIA_ERR_NETWORK',
        3: 'MEDIA_ERR_DECODE',
        4: 'MEDIA_ERR_SRC_NOT_SUPPORTED',
      };
      const label = err ? (codeMap[err.code] ?? `code=${err.code}`) : 'unknown';
      const msg = err?.message ? ` — ${err.message}` : '';
      onDebugLog?.(`[video] load error: ${label}${msg} src=${video.currentSrc || video.src}`, 'error');
      if (err) onLoadError?.(err.code);
    };
    const handleLoaded = () => {
      onDebugLog?.(
        `[video] loadedmetadata dur=${video.duration.toFixed(2)}s size=${video.videoWidth}x${video.videoHeight}`,
      );
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        onVideoDims?.(video.videoWidth, video.videoHeight);
      }
    };

    video.addEventListener('durationchange', handleDuration);
    video.addEventListener('loadedmetadata', handleLoaded);
    video.addEventListener('error', handleError);
    // If metadata is already available (src swapped on a warm element),
    // fire immediately so the parent can compute the content rect.
    if (video.readyState >= 1 && video.videoWidth > 0) {
      onVideoDims?.(video.videoWidth, video.videoHeight);
    }
    return () => {
      video.removeEventListener('durationchange', handleDuration);
      video.removeEventListener('loadedmetadata', handleLoaded);
      video.removeEventListener('error', handleError);
    };
  }, [onDurationChange, onDebugLog, onVideoDims, onLoadError, src]);

  if (!src) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-black text-gray-500">
        <p>{videoPlayerCopy.noMediaLoaded}</p>
      </div>
    );
  }

  return (
    <div className="w-full h-full relative overflow-hidden bg-black">
      {isAudio && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400 z-10 pointer-events-none">
          <Music size={64} className="mb-4 opacity-50" />
          <p className="text-xl font-medium">{videoPlayerCopy.audioTrackActive}</p>
        </div>
      )}
      <video
        ref={videoRef}
        src={src}
        className={`w-full h-full object-contain ${isAudio ? 'opacity-0' : ''}`}
        // maxWidth: Tailwind caps media at its container's width.
        style={pictureRect && !isAudio
          ? { position: 'absolute', left: pictureRect.x, top: pictureRect.y, width: pictureRect.w, height: pictureRect.h, maxWidth: 'none' }
          : undefined}
        controls={false}
        // Fast / Mixed-without-selection play the element's own audio;
        // audio tracks and the canvas modes route sound through AudioEngine.
        muted={!playsOwnAudio}
        // CORS mode, so VideoElementEngine can route the sound through the
        // band-pass filter: Web Audio outputs silence for a cross-origin
        // element loaded without it. Both file servers (media://, and the
        // Linux loopback) send the CORS header.
        crossOrigin="anonymous"
        preload="auto"
      />
    </div>
  );
}
