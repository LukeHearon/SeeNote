/**
 * The first WebCodecs call in a WebKitGTK (Linux) web process loads GStreamer
 * and its plugins: ~1.6 s, and it blocks whichever thread makes the call. Left
 * alone, that is the main thread opening the first video after launch, and the
 * whole window freezes. The loaded framework is shared by the whole process,
 * so making that first call from a short-lived worker pays the cost off the
 * main thread; the real decoder then configures in ~2 ms.
 *
 * Elsewhere (WebView2, WKWebView) the call is cheap and this is harmless.
 */
let started = false;

/** Start the warm-up once per window. Safe to call repeatedly. */
export function warmVideoDecoder(): void {
  if (started) return;
  started = true;
  if (typeof Worker === 'undefined' || typeof VideoDecoder === 'undefined') return;
  try {
    const worker = new Worker(new URL('./decoderWarmup.worker.ts', import.meta.url), { type: 'module' });
    const done = () => worker.terminate();
    worker.onmessage = done;
    worker.onerror = done;
  } catch {
    /* no worker support: the first open pays the cost, as before */
  }
}
