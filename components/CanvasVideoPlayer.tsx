import { useEffect, useRef } from 'react';
import type { VideoFrameSource } from '../utils/VideoFrameSource';
import type { CurrentTimeStore } from '../utils/currentTimeStore';
import { createFrameRequest, type FrameRequest } from '../utils/frameRequest';
import { onDprChange } from '../utils/canvasDpr';

interface CanvasVideoPlayerProps {
  /** Frame source to draw from. The component does not own this — the caller
   *  is responsible for opening and closing it. */
  frameSource: VideoFrameSource;
  /** Called at each draw for the playhead's position in the file, in
   *  seconds. The canvas draws whichever cached frame is ≤ this value.
   *  SOURCE time, not display time: frames are indexed by where they sit in
   *  the file, so a caller running a subset timeline converts before passing
   *  this in (see utils/subsetTimeline). */
  getFrameTime: () => number;
  /** Ticks when the playhead moves; each tick asks for a draw. The time itself is
   *  read from getFrameTime at draw time, which is a frame fresher. */
  currentTimeStore: CurrentTimeStore;
  /** Optional debug logger. One-shot logs emit on mount + first successful draw. */
  onDebugLog?: (msg: string, type?: 'info' | 'error') => void;
}

/**
 * Renders video frames from a VideoFrameSource onto a canvas. The canvas is
 * sized to its container (CSS-driven); each draw matches the backing store to
 * the displayed size and calls frameSource.drawAt(ctx, t).
 *
 * Draws on demand: when the playhead moves (every frame of playback), when the
 * frame source has something new to show, and on a resize or render. A paused
 * video asks for no frames. drawAt is an O(log N) cache lookup that only draws
 * when the frame, size or zoom changed, so asking too often costs nothing. The
 * decode pipeline runs independently in the frame source.
 */
export default function CanvasVideoPlayer({ frameSource, getFrameTime, currentTimeStore, onDebugLog }: CanvasVideoPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<FrameRequest | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) {
      onDebugLog?.(`[canvasvp] mount: canvas=${!!canvas} container=${!!container}`, 'error');
      return;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      onDebugLog?.('[canvasvp] getContext(2d) returned null', 'error');
      return;
    }
    onDebugLog?.('[canvasvp] drawing starts');

    let lastW = 0;
    let lastH = 0;
    let draws = 0;
    let rect = container.getBoundingClientRect();
    const frame = createFrameRequest(() => {
      // Match the canvas backing store to its displayed size (devicePixelRatio-aware).
      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.max(1, Math.floor(rect.width * dpr));
      const targetH = Math.max(1, Math.floor(rect.height * dpr));
      if (targetW !== lastW || targetH !== lastH) {
        canvas.width = targetW;
        canvas.height = targetH;
        lastW = targetW;
        lastH = targetH;
        onDebugLog?.(`[canvasvp] canvas sized ${targetW}x${targetH} (container=${rect.width}x${rect.height} dpr=${dpr})`);
      }
      frameSource.drawAt(ctx, getFrameTime());
      draws++;
    });
    frameRef.current = frame;
    const ro = new ResizeObserver(() => { rect = container.getBoundingClientRect(); frame.request(); });
    ro.observe(container);
    const removers = [
      frameSource.onChange(frame.request),
      currentTimeStore.subscribe(frame.request),
      onDprChange(frame.request),
    ];

    return () => {
      removers.forEach(r => r());
      ro.disconnect();
      frame.cancel();
      frameRef.current = null;
      onDebugLog?.(`[canvasvp] drawing stopped after ${draws} draws`);
    };
  }, [frameSource, getFrameTime, currentTimeStore, onDebugLog]);

  // Anything else that moves the picture (a subset changing which moment of the
  // file the playhead stands on, say) arrives as a render.
  useEffect(() => { frameRef.current?.request(); });

  return (
    <div ref={containerRef} className="w-full h-full relative bg-black">
      <canvas
        ref={canvasRef}
        className="w-full h-full"
        style={{ display: 'block' }}
      />
    </div>
  );
}
