import { requestFrame } from './windowRegistry';

/**
 * Tiny shared requestAnimationFrame scheduler. Owns the rAF handle so playback
 * engines don't each hand-roll the same start/stop/cancel bookkeeping.
 *
 * The next frame is scheduled *before* the tick callback runs, so a tick that
 * decides to terminate (end-of-selection, EOF, stale play id) can cancel the
 * already-queued next frame simply by calling stop() from inside the callback.
 */
export class RafTicker {
  private cancel: (() => void) | null = null;

  /** Begin (or restart) the loop, invoking `tick` once per animation frame. */
  start(tick: () => void): void {
    this.stop();
    const loop = () => {
      // Schedule the next frame first so the tick can cancel it via stop().
      this.cancel = requestFrame(loop);
      tick();
    };
    this.cancel = requestFrame(loop);
  }

  /** Cancel the loop. Safe to call when already stopped. */
  stop(): void {
    if (this.cancel !== null) {
      this.cancel();
      this.cancel = null;
    }
  }

  get running(): boolean {
    return this.cancel !== null;
  }
}
