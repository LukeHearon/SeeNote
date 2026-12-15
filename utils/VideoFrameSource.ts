/**
 * VideoFrameSource — frame-perfect video playback via MP4Box.js + WebCodecs.
 *
 * ── Why ────────────────────────────────────────────────────────────────────────
 * The <video> element can't keep up with an external audio clock at the frame
 * level: seeking triggers keyframe decodes (slow) and playbackRate nudging
 * drifts. For ML label boundaries, users need to see the *exact* frame that
 * corresponds to the audio under the playhead.
 *
 * This class demuxes an MP4/MOV into encoded samples, feeds them to a
 * VideoDecoder, and caches the resulting VideoFrames keyed by microsecond
 * timestamp. A canvas rAF loop draws the newest cached frame at or before
 * the engine's current media time — no <video> element involved.
 *
 * ── Data flow ──────────────────────────────────────────────────────────────────
 *   moov (read once) → sample table
 *   sample byte runs (range reads) → VideoDecoder → VideoFrame cache → canvas
 *
 * Nothing reads the whole file. open() reads the top-level box headers and the
 * `moov` box, which mp4box parses once for the sample table (offsets, sizes,
 * timestamps, keyframe flags). ensureRange() then reads only the byte runs that
 * hold the samples it feeds (see utils/mp4Layout.ts). Reads go over the
 * `media://` scheme, which serves them off the main thread.
 *
 * ── Time axes ──────────────────────────────────────────────────────────────────
 * Every time this class takes is SOURCE time (position in the file). Which
 * frames are worth keeping, though, follows the DISPLAY axis: under a subset the
 * next few seconds of playback can sit anywhere in the file. `getTimeline` gives
 * the map, and retention/eviction are computed through it.
 *
 * ── Invariants ─────────────────────────────────────────────────────────────────
 * - One VideoFrameSource per opened track.
 * - Frame cache is sorted ascending by timestamp (μs).
 * - drawAt is O(log N) and never stalls — if the exact frame isn't cached, we
 *   draw the nearest frame whose timestamp ≤ t.
 * - VideoFrame holds a GPU resource; .close() MUST be called on every evicted
 *   or superseded frame.
 *
 * ── Limitations ────────────────────────────────────────────────────────────────
 * - MP4/MOV (ISOBMFF) only, and not fragmented MP4 (samples in `moof` boxes).
 *   Other files fall back to the <video> element.
 */

import { createFile, DataStream, Endianness, type ISOFile, type Sample, type Track, type MP4BoxBuffer } from 'mp4box';
import { DEFAULT_VIEWPORT, computeContentRect, drawLetterboxed, regionPx, type Viewport } from './videoZoom';
import { getExt } from '../constants';
import { listTopLevelBoxes, planSampleReads, type RangeReader } from './mp4Layout';
import { createRangeReader, fetchFileSize } from './mediaRangeReader';
import { sourceRangesForDisplayRange, type Timeline } from './subsetTimeline';

const DEFAULT_WINDOW_BEFORE_SEC = 2;
const DEFAULT_WINDOW_AFTER_SEC = 30;
const MEMORY_BUDGET_BYTES = 2 * 1024 * 1024 * 1024;
/** Once over budget, evict down to this, so the full re-sort in
 *  enforceMemoryBudget runs once per several hundred MB of new frames rather
 *  than on every frame decoded. */
const MEMORY_EVICT_TARGET_BYTES = MEMORY_BUDGET_BYTES * 0.85;
// WebCodecs timestamps are microseconds; this converts seconds ↔ µs.
const MICROS_PER_SEC = 1e6;
/** Samples further apart than this in the file are read separately rather than
 *  reading (and discarding) the bytes between them. */
const READ_MAX_GAP_BYTES = 256 * 1024;
/** Largest single read; a GOP bigger than this arrives over several reads. */
const READ_MAX_RUN_BYTES = 16 * 1024 * 1024;

export interface VideoFrameSourceOptions {
  onDebugLog?: (msg: string, type?: 'info' | 'error') => void;
  /** The display↔source map (subset mode). Read on every eviction pass, so it
   *  always reflects the live timeline. Omitted: display time = source time. */
  getTimeline?: () => Timeline;
  /** Fires (once) when the platform's WebCodecs VideoDecoder reports it has no
   *  decoder for this file's codec — e.g. "No decoder found for codec ...".
   *  Distinct from a *configuration* error: `decoder.configure()` accepts the
   *  codec optimistically and only surfaces "no decoder" asynchronously on the
   *  first decode() call. On some platforms (observed on WebKitGTK/Linux)
   *  WebCodecs delegates to the same OS media framework as the <video>
   *  element, so this can fire even though open() already resolved. */
  onDecoderUnsupported?: () => void;
}

export class VideoFrameSource {
  /** Reads byte ranges of the open file. */
  private read: RangeReader | null = null;
  /** What configure() was given, so a decoder closed by an error can be rebuilt. */
  private decoderConfig: VideoDecoderConfig | null = null;
  private trackId = 0;
  private trackTimescale = 0;
  private width = 0;
  private height = 0;
  /** Sample metadata (no byte data) — used for allCached checks and range math. */
  private samples: Sample[] = [];
  private decoder: VideoDecoder | null = null;
  /** True once the decoder has reported it has no support for this file's
   *  codec (see the `error` callback in open()). Exposed via isDecoderUnsupported(). */
  private decoderUnsupported = false;
  /** Cached frames, sorted ascending by timestamp (μs). */
  private frameCache: VideoFrame[] = [];
  private opened = false;
  private closed = false;
  private currentPlayheadSec = 0;
  private activeRange: { start: number; end: number } | null = null;
  /** User's current selection — frames in this range are never evicted, even
   *  under memory pressure.  Set via pinSelectionRange(); cleared to null when
   *  the selection is cleared. Distinct from activeRange, which is overwritten
   *  by every ensureRange() call (including the rolling prefetch). */
  private pinnedRange: { start: number; end: number } | null = null;
  /** Bumped on every ensureRange() call; stale in-flight decode phases ignore
   *  their results when this no longer matches their captured token. */
  private rangeToken = 0;
  private approxCacheBytes = 0;
  /** Memory one decoded frame holds, for the cache budget. Measured from the
   *  first frame: hardware decoders return compact 4:2:0 frames (~3 MB at
   *  1080p), and counting them as RGBA (~8 MB) capped the cache at ~8 s of
   *  video and made it throw away frames it was about to show. */
  private bytesPerFrame = 0;
  private frameSizeMeasured = false;
  /** Current zoom/pan viewport applied by drawAt. Default = whole frame. */
  private viewport: Viewport = DEFAULT_VIEWPORT;
  /** What the last drawAt put on screen, so an unchanged frame isn't redrawn
   *  every animation frame while paused. */
  private lastDrawn: { frame: VideoFrame; w: number; h: number; viewport: Viewport } | null = null;
  /** When non-null, drawAt renders the frame nearest this time instead of the
   *  live playhead — used during paused seeks so intermediate GOP frames don't
   *  flash on the canvas before the target frame is decoded. */
  private frozenDisplaySec: number | null = null;
  private opts: VideoFrameSourceOptions;

  constructor(opts: VideoFrameSourceOptions = {}) {
    this.opts = opts;
  }

  // ── Public API ──────────────────────────────────────────────────────────────

  /** Mark a range whose frames must never be evicted under memory pressure.
   *  Call this whenever the user sets/updates a selection; call
   *  clearPinnedRange() when the selection is cleared. */
  pinSelectionRange(startSec: number, endSec: number): void {
    this.pinnedRange = { start: startSec, end: endSec };
  }

  clearPinnedRange(): void {
    this.pinnedRange = null;
  }

  /** Freeze the displayed frame at `timeSec` (the position before a paused
   *  seek begins). drawAt still advances currentPlayheadSec for eviction math,
   *  but the canvas renders the frozen frame until clearDisplayFreeze() fires. */
  freezeDisplayAt(timeSec: number): void {
    this.frozenDisplaySec = timeSec;
  }

  clearDisplayFreeze(): void {
    this.frozenDisplaySec = null;
  }


  /** Opens the file at `url` (a `media://` URL — see toMediaUrl). Reads only the
   *  box headers and `moov`, never the media data. */
  async open(url: string): Promise<{ width: number; height: number; durationSec: number }> {
    if (this.opened) throw new Error('VideoFrameSource already opened');
    if (typeof VideoDecoder === 'undefined') {
      throw new Error('WebCodecs VideoDecoder not supported in this environment');
    }

    const t0 = performance.now();
    const read = createRangeReader(url);
    const fileSize = await fetchFileSize(url);
    const boxes = await listTopLevelBoxes(read, fileSize);
    const moov = boxes.find(b => b.type === 'moov');
    if (!moov) throw new Error('no moov box (not an MP4/MOV, or truncated)');
    const ftyp = boxes.find(b => b.type === 'ftyp');
    const parts = await Promise.all([
      ftyp ? read(ftyp.start, ftyp.start + ftyp.size) : Promise.resolve(new Uint8Array(0)),
      read(moov.start, moov.start + moov.size),
    ]);
    // close() during the reads: drop them instead of resurrecting a source
    // nobody holds.
    if (this.closed) throw new Error('VideoFrameSource closed while opening');

    // mp4box sees ftyp + moov butted together. moov's sample offsets are
    // absolute file positions, which is what the range reads below want; mp4box
    // never follows them, since it is never asked to extract samples.
    const header = new Uint8Array(parts[0].byteLength + parts[1].byteLength);
    header.set(parts[0], 0);
    header.set(parts[1], parts[0].byteLength);
    const file = createFile();
    let info: ReturnType<ISOFile['getInfo']> | null = null;
    let parseError: string | null = null;
    file.onError = (_module: string, msg: string) => { parseError = msg; };
    file.onReady = (i) => { info = i; };
    const buf = header.buffer as MP4BoxBuffer;
    (buf as unknown as { fileStart: number }).fileStart = 0;
    file.appendBuffer(buf);
    file.flush();
    if (parseError) throw new Error(`mp4box: ${parseError}`);
    const ready = info as ReturnType<ISOFile['getInfo']> | null;
    if (!ready) throw new Error('mp4box could not parse moov');
    if (ready.isFragmented) throw new Error('fragmented MP4 is not supported');

    const track = ready.videoTracks[0];
    if (!track) throw new Error('no video track in file');
    this.trackId = track.id;
    this.trackTimescale = track.timescale;
    this.width = track.video?.width ?? track.track_width;
    this.height = track.video?.height ?? track.track_height;
    // A first guess (4:2:0, as hardware decoders output) until the first
    // decoded frame reports its real size — see onDecodedFrame.
    this.bytesPerFrame = Math.ceil(this.width * this.height * 1.5);
    this.samples = file.getTrackSamplesInfo(track.id);
    if (this.samples.length === 0) throw new Error('video track has no samples');

    const description = this.buildDecoderDescription(file, track);
    if (!description) throw new Error(`unsupported codec: ${track.codec}`);
    this.decoderConfig = {
      codec: track.codec,
      description,
      codedWidth: this.width,
      codedHeight: this.height,
      optimizeForLatency: false,
    };
    this.read = read;
    this.createDecoder();

    this.opened = true;
    this.opts.onDebugLog?.(
      `[video] opened codec=${track.codec} size=${this.width}x${this.height} samples=${this.samples.length}`
      + ` moov=${(moov.size / 1024).toFixed(0)}KB in ${(performance.now() - t0).toFixed(0)}ms`,
    );
    return {
      width: this.width,
      height: this.height,
      durationSec: track.duration / track.timescale,
    };
  }

  /** Decode every frame whose timestamp falls in [startSec, endSec], starting
   *  from the nearest prior keyframe. Resolves true once the decoder has
   *  flushed those frames, false when a later call (or close) superseded this
   *  one first — the caller can't count those frames as buffered. */
  async ensureRange(startSec: number, endSec: number, caller = 'unknown'): Promise<boolean> {
    if (!this.opened || this.closed || !this.read) return false;
    if (endSec < startSec) return true;
    const decoder = this.ensureDecoder();
    if (!decoder) return false;

    this.activeRange = { start: startSec, end: endSec };

    const ts = this.trackTimescale;
    const startCts = startSec * ts;
    const endCts = endSec * ts;

    // Find the RAP at/before startSec and the last sample at/before endSec.
    let keyIdx = -1;
    for (let i = 0; i < this.samples.length; i++) {
      const s = this.samples[i];
      if (s.cts > startCts) break;
      if (s.is_sync) keyIdx = i;
    }
    if (keyIdx === -1) keyIdx = 0;

    let endIdx = keyIdx;
    for (let i = keyIdx; i < this.samples.length; i++) {
      if (this.samples[i].cts > endCts) break;
      endIdx = i;
    }

    // Walk the candidate span to find which *display* frames are missing.
    // Samples are in DECODE order and, with B-frames (e.g. avc1 High profile),
    // cts is NOT monotonic in index — so test each sample's cts individually
    // rather than assuming a contiguous "visible" suffix. Frames whose cts is
    // outside [startCts, endCts] are decode scaffolding: they're fed to the
    // decoder for references but must NOT be required resident in the cache.
    let firstMissingIdx = -1;
    let lastMissingIdx = -1;
    for (let i = keyIdx; i <= endIdx; i++) {
      const cts = this.samples[i].cts;
      if (cts < startCts || cts > endCts) continue; // scaffolding, not required resident
      const tsMicros = Math.round((cts / ts) * MICROS_PER_SEC);
      if (!this.hasFrameAt(tsMicros)) {
        if (firstMissingIdx === -1) firstMissingIdx = i;
        lastMissingIdx = i;
      }
    }
    if (firstMissingIdx === -1) {
      // All visible frames cached — leave token alone so any in-flight decode
      // of an adjacent range isn't cancelled.
      this.evictOutsideWindow();
      return true;
    }

    // Narrow the decode to the smallest window that still produces the missing
    // frames. Delta frames need their GOP's reference frames, so the decode
    // must start at the RAP at-or-before firstMissingIdx; the upper bound can
    // stop at lastMissingIdx, skipping already-cached trailing GOPs. Feeding
    // the full [keyIdx..endIdx] decode-order span is safe: a frame's
    // references all precede it in decode order.
    for (let i = firstMissingIdx; i >= 0; i--) {
      if (this.samples[i].is_sync) { keyIdx = i; break; }
    }
    endIdx = lastMissingIdx;

    // Only bump the token (cancelling any previous in-flight decode) when we
    // actually need to do work.
    const token = ++this.rangeToken;
    const wallStart = performance.now();
    const span = this.samples.slice(keyIdx, endIdx + 1);
    const runs = planSampleReads(span, READ_MAX_GAP_BYTES, READ_MAX_RUN_BYTES);
    let fed = 0;
    let bytes = 0;

    // Read one run ahead while the previous one is being fed, so disk latency
    // and decode overlap.
    let pending: Promise<Uint8Array> | null = runs.length ? this.read(runs[0].start, runs[0].end) : null;
    for (let r = 0; r < runs.length; r++) {
      const run = runs[r];
      const data = await pending!;
      pending = r + 1 < runs.length ? this.read(runs[r + 1].start, runs[r + 1].end) : null;
      if (token !== this.rangeToken || this.closed) { pending?.catch(() => {}); return false; }
      bytes += data.byteLength;
      for (let i = run.first; i <= run.last; i++) {
        const sample = span[i];
        if (decoder.state !== 'configured') { pending?.catch(() => {}); return false; }
        try {
          decoder.decode(new EncodedVideoChunk({
            type: sample.is_sync ? 'key' : 'delta',
            timestamp: Math.round((sample.cts / sample.timescale) * MICROS_PER_SEC),
            duration: Math.round((sample.duration / sample.timescale) * MICROS_PER_SEC),
            data: data.subarray(sample.offset - run.start, sample.offset - run.start + sample.size),
          }));
          fed++;
        } catch (err) {
          this.opts.onDebugLog?.(`[video] decode() threw on sample ${sample.number}: ${String(err)}`, 'error');
        }
      }
    }

    const readMs = performance.now() - wallStart;
    // decoder.decode() is async; flush() waits for all pending frames to arrive
    // via onDecodedFrame before resolving.
    try {
      await decoder.flush();
    } catch (err) {
      // A flush aborted by a newer call's reset is expected; anything else is logged.
      if (token === this.rangeToken && !this.closed) {
        this.opts.onDebugLog?.(`[video] flush() threw: ${String(err)}`, 'error');
      }
    }

    if (token !== this.rangeToken || this.closed) return false;
    this.opts.onDebugLog?.(
      `[video] ${caller} ${startSec.toFixed(2)}–${endSec.toFixed(2)}s: fed=${fed} read=${(bytes / 1048576).toFixed(1)}MB/${runs.length} `
      + `in ${readMs.toFixed(0)}ms total=${(performance.now() - wallStart).toFixed(0)}ms cached=${this.frameCache.length}`,
    );
    this.evictOutsideWindow();
    return true;
  }

  /** Draw the cached frame nearest to (but not after) tSec into ctx. If no
   *  suitable frame is cached, we draw the earliest frame we have to avoid
   *  a blank canvas — better stale than empty. */
  drawAt(ctx: CanvasRenderingContext2D, tSec: number): void {
    this.currentPlayheadSec = tSec;
    const frame = this.currentFrame(this.frozenDisplaySec ?? undefined);
    if (!frame) return;

    const canvas = ctx.canvas;
    const last = this.lastDrawn;
    if (last && last.frame === frame && last.w === canvas.width && last.h === canvas.height
      && last.viewport === this.viewport) return;
    this.lastDrawn = { frame, w: canvas.width, h: canvas.height, viewport: this.viewport };
    const frameW = frame.displayWidth || this.width;
    const frameH = frame.displayHeight || this.height;
    // The whole frame letterboxes into this display rect; the zoomed
    // sub-region maps into the *same* rect, so the picture stays put and
    // only the visible portion changes — keeping playhead/frame sync intact.
    const dst = computeContentRect(canvas.width, canvas.height, frameW, frameH);
    const src = regionPx(this.viewport, frameW, frameH);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Use clip + 5-arg drawImage (whole frame scaled) instead of 9-arg
    // source-rect cropping: WKWebView (Tauri/macOS) ignores the source
    // rectangle for VideoFrame sources, which would draw the full frame
    // unzoomed. Scaling the entire frame and clipping to dst is equivalent
    // and uses only the well-supported draw path.
    const scale = dst.w / src.w; // == dst.h / src.h (aspect preserved)
    const fullW = frameW * scale;
    const fullH = frameH * scale;
    const originX = dst.x - src.x * scale;
    const originY = dst.y - src.y * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(dst.x, dst.y, dst.w, dst.h);
    ctx.clip();
    ctx.drawImage(frame, originX, originY, fullW, fullH);
    ctx.restore();
  }

  /** Update the zoom/pan viewport. Cheap — applied on the next rAF draw. */
  setViewport(vp: Viewport): void {
    this.viewport = vp;
  }

  /** Draw the *whole* current frame (ignoring the viewport) fitted into a
   *  w×h context — used by the minimap viewfinder. */
  drawThumbnail(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    const frame = this.currentFrame();
    if (!frame) return;
    const frameW = frame.displayWidth || this.width;
    const frameH = frame.displayHeight || this.height;
    drawLetterboxed(ctx, frame, w, h, frameW, frameH);
  }

  getDimensions(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  isDecoderUnsupported(): boolean {
    return this.decoderUnsupported;
  }

  getFrameDuration(): number {
    if (this.samples && this.samples.length > 0) {
      return this.samples[0].duration / this.trackTimescale;
    }
    return 1 / 30;
  }

  notifyPlayhead(tSec: number): void {
    this.currentPlayheadSec = tSec;
  }

  close(): void {
    this.closed = true;
    this.frozenDisplaySec = null;
    this.rangeToken++;
    for (const f of this.frameCache) {
      try { f.close(); } catch { /* already closed */ }
    }
    this.frameCache = [];
    this.approxCacheBytes = 0;
    if (this.decoder && this.decoder.state !== 'closed') {
      try { this.decoder.close(); } catch { /* already closed */ }
    }
    this.decoder = null;
    this.read = null;
    this.samples = [];
    this.opened = false;
  }

  // ── Private ─────────────────────────────────────────────────────────────────

  private buildDecoderDescription(file: ISOFile, track: Track): Uint8Array | undefined {
    const trak = file.moov?.traks?.find(
      (t) => (t.tkhd as unknown as { track_id: number })?.track_id === track.id,
    );
    const entries = (trak as unknown as {
      mdia?: { minf?: { stbl?: { stsd?: { entries?: unknown[] } } } };
    } | undefined)?.mdia?.minf?.stbl?.stsd?.entries;
    const entry = entries?.[0] as {
      avcC?: { write: (s: DataStream) => void };
      hvcC?: { write: (s: DataStream) => void };
      vpcC?: { write: (s: DataStream) => void };
      av1C?: { write: (s: DataStream) => void };
    } | undefined;
    const box = entry?.avcC ?? entry?.hvcC ?? entry?.vpcC ?? entry?.av1C;
    if (!box) return undefined;

    const stream = new DataStream(undefined, 0, Endianness.BIG_ENDIAN);
    box.write(stream);
    return new Uint8Array(stream.buffer.slice(8));
  }

  private createDecoder(): VideoDecoder {
    const decoder = new VideoDecoder({
      output: (frame) => this.onDecodedFrame(frame),
      error: (e) => {
        this.opts.onDebugLog?.(`[video] decoder error: ${e.message}`, 'error');
        // WebCodecs surfaces "no decoder for this codec" as a NotSupportedError
        // from the decode() call, not from configure() (which accepts the codec
        // string optimistically). Report it once so the UI can stop presenting
        // this file as playable in this mode.
        if (e.name === 'NotSupportedError' && !this.decoderUnsupported) {
          this.decoderUnsupported = true;
          this.opts.onDecoderUnsupported?.();
        }
      },
    });
    decoder.configure(this.decoderConfig!);
    this.decoder = decoder;
    return decoder;
  }

  /** The decoder, rebuilt if an error closed it. A decode error (one corrupt
   *  sample, say) closes a WebCodecs decoder for good; without a rebuild the
   *  picture would stay frozen for the rest of the track. */
  private ensureDecoder(): VideoDecoder | null {
    if (this.closed || this.decoderUnsupported || !this.decoderConfig) return null;
    if (this.decoder && this.decoder.state !== 'closed') return this.decoder;
    this.opts.onDebugLog?.('[video] decoder was closed by an error; rebuilding it', 'error');
    return this.createDecoder();
  }

  private onDecodedFrame(frame: VideoFrame): void {
    if (this.closed || frame.timestamp === null) {
      try { frame.close(); } catch { /* */ }
      return;
    }
    const ts = frame.timestamp;
    // Decode scaffolding (frames before the requested range, decoded only as
    // references) and anything already cached is closed at once rather than
    // held until the next eviction pass: each one pins a full decoded picture.
    if (this.hasFrameAt(ts) || !this.isWanted(ts)) {
      try { frame.close(); } catch { /* */ }
      return;
    }
    let lo = 0;
    let hi = this.frameCache.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if ((this.frameCache[mid].timestamp ?? 0) < ts) lo = mid + 1;
      else hi = mid;
    }
    if (!this.frameSizeMeasured) {
      this.frameSizeMeasured = true;
      try {
        const bytes = frame.allocationSize();
        if (bytes > 0) {
          this.bytesPerFrame = bytes;
          this.opts.onDebugLog?.(`[video] frame format=${frame.format} ${(bytes / 1048576).toFixed(1)}MB/frame; cache holds ~${Math.floor(MEMORY_BUDGET_BYTES / bytes)} frames`);
        }
      } catch { /* keep the estimate */ }
    }
    this.frameCache.splice(lo, 0, frame);
    this.approxCacheBytes += this.bytesPerFrame;

    if (this.approxCacheBytes > MEMORY_BUDGET_BYTES) {
      this.enforceMemoryBudget();
    }
  }

  /** Source ranges (µs) worth holding frames for: the playback window around
   *  the playhead, measured on the DISPLAY axis so that under a subset it
   *  covers the stretches that will actually play next, wherever they sit in
   *  the file. Memoized on the playhead and timeline — it's read per frame. */
  private retentionMemo: { playhead: number; timeline: Timeline | undefined; ranges: { start: number; end: number }[] } | null = null;
  private retentionRanges(): { start: number; end: number }[] {
    const tl = this.opts.getTimeline?.();
    const p = this.currentPlayheadSec;
    const memo = this.retentionMemo;
    if (memo && memo.playhead === p && memo.timeline === tl) return memo.ranges;
    const secs = !tl || tl.identity
      ? [{ start: p - DEFAULT_WINDOW_BEFORE_SEC, end: p + DEFAULT_WINDOW_AFTER_SEC }]
      : sourceRangesForDisplayRange(tl, tl.toDisplay(p) - DEFAULT_WINDOW_BEFORE_SEC, tl.toDisplay(p) + DEFAULT_WINDOW_AFTER_SEC);
    const ranges = secs.map(r => ({ start: r.start * MICROS_PER_SEC, end: r.end * MICROS_PER_SEC }));
    this.retentionMemo = { playhead: p, timeline: tl, ranges };
    return ranges;
  }

  private isWanted(tsMicros: number): boolean {
    const a = this.activeRange;
    if (a && tsMicros >= a.start * MICROS_PER_SEC && tsMicros <= a.end * MICROS_PER_SEC) return true;
    const pin = this.pinnedRange;
    if (pin && tsMicros >= pin.start * MICROS_PER_SEC && tsMicros <= pin.end * MICROS_PER_SEC) return true;
    for (const r of this.retentionRanges()) {
      if (tsMicros >= r.start && tsMicros <= r.end) return true;
    }
    return false;
  }

  private hasFrameAt(tsMicros: number): boolean {
    let lo = 0;
    let hi = this.frameCache.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const v = this.frameCache[mid].timestamp ?? 0;
      if (v === tsMicros) return true;
      if (v < tsMicros) lo = mid + 1;
      else hi = mid - 1;
    }
    return false;
  }

  /** The cached frame at/before `atSec` (defaults to currentPlayheadSec), or
   *  the earliest cached frame as a fallback. null only when cache is empty. */
  private currentFrame(atSec?: number): VideoFrame | null {
    if (this.frameCache.length === 0) return null;
    const t = (atSec ?? this.currentPlayheadSec) * MICROS_PER_SEC;
    const idx = this.findFrameIdxAtOrBefore(t);
    return idx >= 0 ? this.frameCache[idx] : this.frameCache[0];
  }

  private findFrameIdxAtOrBefore(tsMicros: number): number {
    let lo = 0;
    let hi = this.frameCache.length - 1;
    let result = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const v = this.frameCache[mid].timestamp ?? 0;
      if (v <= tsMicros) { result = mid; lo = mid + 1; }
      else hi = mid - 1;
    }
    return result;
  }

  private evictOutsideWindow(): void {
    const kept: VideoFrame[] = [];
    for (const f of this.frameCache) {
      // The frame on screen stays even when it's outside every range, so the
      // canvas never loses its picture between an eviction and the next decode.
      if (this.isWanted(f.timestamp ?? 0) || f === this.lastDrawn?.frame) {
        kept.push(f);
      } else {
        try { f.close(); } catch { /* */ }
        this.approxCacheBytes -= this.bytesPerFrame;
      }
    }
    this.frameCache = kept;
    if (this.approxCacheBytes < 0) this.approxCacheBytes = 0;
  }

  private enforceMemoryBudget(): void {
    const tl = this.opts.getTimeline?.();
    const toDisp = (sec: number) => (tl ? tl.toDisplay(sec) : sec);
    const playDisp = toDisp(this.currentPlayheadSec);
    const pinnedStartMicros = this.pinnedRange ? this.pinnedRange.start * MICROS_PER_SEC : -Infinity;
    const pinnedEndMicros   = this.pinnedRange ? this.pinnedRange.end   * MICROS_PER_SEC : -Infinity;
    // Evict, in order: frames playback will never reach (hidden by a subset),
    // then past frames (already played), oldest first, then future frames,
    // farthest first. Distances are on the DISPLAY axis, the order playback
    // visits them. Pinned selection frames are never evicted — without this
    // guard the rolling prefetch (which decodes from a distant keyframe on
    // long-GOP videos) fills the cache and evicts the selection frames on every
    // loop.
    const sortKey = (tsMicros: number): number => {
      const sec = tsMicros / MICROS_PER_SEC;
      if (tl && !tl.isKept(sec)) return -1;
      const d = toDisp(sec);
      return d < playDisp ? d : Number.MAX_SAFE_INTEGER - d;
    };
    const idxByEvictPriority = this.frameCache
      .map((f, i) => ({ i, key: sortKey(f.timestamp ?? 0) }))
      .sort((a, b) => a.key - b.key);  // ascending: lowest key evicted first
    const drop = new Set<number>();
    let i = 0;
    while (this.approxCacheBytes > MEMORY_EVICT_TARGET_BYTES && i < idxByEvictPriority.length) {
      const f = this.frameCache[idxByEvictPriority[i].i];
      const frameTs = f.timestamp ?? 0;
      if ((frameTs >= pinnedStartMicros && frameTs <= pinnedEndMicros) || f === this.lastDrawn?.frame) {
        i++;
        continue; // never evict pinned selection frames or the frame on screen
      }
      drop.add(idxByEvictPriority[i].i);
      this.approxCacheBytes -= this.bytesPerFrame;
      i++;
    }
    if (drop.size === 0) return;
    const kept: VideoFrame[] = [];
    for (let j = 0; j < this.frameCache.length; j++) {
      const f = this.frameCache[j];
      if (drop.has(j)) {
        try { f.close(); } catch { /* */ }
      } else {
        kept.push(f);
      }
    }
    this.frameCache = kept;
  }
}

/** Rough detection: only ISOBMFF containers (MP4/MOV/m4v) can be demuxed by
 *  mp4box.js. Other extensions fall back to the <video> element. */
export function canUseFrameSource(path: string): boolean {
  if (typeof VideoDecoder === 'undefined') return false;
  const ext = getExt(path);
  return ext === 'mp4' || ext === 'mov' || ext === 'm4v';
}
