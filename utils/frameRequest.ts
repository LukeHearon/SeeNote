import { requestFrame } from './windowRegistry';

/** Runs a callback on the next animation frame, once however often it's asked. */
export interface FrameRequest {
  /** Make sure a frame is coming. A no-op while one is already on its way. */
  request(): void;
  cancel(): void;
}

/**
 * On-demand frames, for work that is only sometimes needed. A loop that
 * reschedules itself forever and checks a dirty flag costs little per frame, but
 * it keeps the webview producing 60 frames a second on an untouched screen. With
 * this, whatever sets the flag asks for the frame, and an idle screen is idle.
 *
 * Asking from inside the callback schedules another frame. For a loop that runs
 * throughout playback, see RafTicker. Frames come from whichever window is
 * showing, so a popped-out panel still paints while the main window is covered.
 */
export function createFrameRequest(run: () => void): FrameRequest {
  let cancelFrame: (() => void) | null = null;
  return {
    request() {
      if (cancelFrame !== null) return;
      cancelFrame = requestFrame(() => {
        cancelFrame = null;
        run();
      });
    },
    cancel() {
      if (cancelFrame === null) return;
      cancelFrame();
      cancelFrame = null;
    },
  };
}
