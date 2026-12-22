/**
 * VideoFrameSource — frame-perfect video playback via MP4Box.js + WebCodecs.
 *
 * ── Why ────────────────────────────────────────────────────────────────────────
 * The <video> element can't keep up with an external audio clock at the frame
 * level: seeking triggers keyframe decodes (slow) and playbackRate nudging
 * drifts. For ML label boundaries, users need to see the *exact* frame that
 * corresponds to the audio under the playhead.
 *
 * This class reads an MP4/MOV's sample table, feeds encoded samples to a
 * VideoDecoder, and caches the resulting VideoFrames keyed by microsecond
 * timestamp. A canvas rAF loop draws the newest cached frame at or before
 * the engine's current media time — no <video> element involved.
 *
 * ── Data flow ──────────────────────────────────────────────────────────────────
 *   open:   ftyp+moov bytes → MP4Box.js → sample table (offset/size/cts per frame)
 *   decode: byte ranges of the needed samples → VideoDecoder → VideoFrame cache
 *   draw:   VideoFrame cache → canvas (see videoFrameRenderer)
 *
 * Only the `moov` box is parsed, once. Frame bytes are read on demand straight
 * from the file by offset (see utils/mp4Boxes.ts), so the file is never held in
 * memory and a decode costs no demux work beyond slicing its bytes. (The old
 * design fetched the whole file and re-parsed it in a fresh ISOFile on every
 * decode: ~800 ms of main-thread time per call and 1+ GB of heap on long
 * recordings.)
 *
 * ── Invariants ─────────────────────────────────────────────────────────────────
 * - One VideoFrameSource per opened track.
 * - Frame cache is sorted ascending by timestamp (μs).
 * - drawAt is O(log N) and never stalls — if the exact frame isn't cached, we
 *   draw the nearest frame whose timestamp ≤ t.
 * - VideoFrame holds a GPU/CPU resource; .close() MUST be called on every evicted
 *   or superseded frame.
 * - Every time handed in is SOURCE time (position in the file); callers running
 *   a subset timeline convert first.
 *
 * ── Limitations ────────────────────────────────────────────────────────────────
 * - MP4/MOV (ISOBMFF) with a `moov` sample table only. Fragmented MP4 and
 *   WebM/MKV/AVI fall back to the <video> element.
 */

import { createFile, DataStream, Endianness, type ISOFile, type Sample, type Track, type MP4BoxBuffer } from 'mp4box';
import { DEFAULT_VIEWPORT, computeContentRect, pictureRect, type Viewport } from './videoZoom';
import { rendererFor } from './videoFrameRenderer';
import { getExt } from '../constants';
import { isWindows } from './platform';
import { invoke } from '@tauri-apps/api/core';
import {
  codecFamily, decoderAcceleration, isNonReferenceSample, keyframeAlignedEnd, keyframeAtOrBefore, mergeSegments, nextKeyframeEnd, planReadBatches, scanTopLevelBoxes,
  type ByteSource, type CodecFamily,
} from './mp4Boxes';

export type { ByteSource } from './mp4Boxes';

const DEFAULT_WINDOW_BEFORE_SEC = 2;
const DEFAULT_WINDOW_AFTER_SEC = 30;
const GiB = 1024 * 1024 * 1024;
/** The machine's RAM in GB, from the Rust side. WebKit (macOS, Linux) has no
 *  navigator.deviceMemory, so without this every Mac and Linux machine was
 *  sized as a 4 GB one. Null until known, or where Rust can't tell (Windows,
 *  where WebView2 reports deviceMemory anyway). */
let systemRamGb: number | null = null;
export function setSystemMemoryBytes(bytes: number | null | undefined): void {
  if (typeof bytes === 'number' && bytes > 0) systemRamGb = bytes / GiB;
}
try {
  invoke<number | null>('system_memory_bytes').then(setSystemMemoryBytes, () => { /* not in Tauri */ });
} catch { /* not in Tauri */ }

/** Real bytes of decoded frames to hold, measured per frame — a software-decoded
 *  1080p I420 frame is ~3 MB, so 2.5 GiB is ~27 s of 1080p. Scaled to the
 *  machine's RAM: from Rust where it can tell, else navigator.deviceMemory (GB,
 *  rounded and capped at 8), else assumed 4. */
function memoryBudgetBytes(): number {
  const gb = systemRamGb
    ?? ((typeof navigator !== 'undefined' && (navigator as { deviceMemory?: number }).deviceMemory) || 4);
  if (gb >= 8) return 2.5 * GiB;
  if (gb >= 4) return 1.5 * GiB;
  return 0.75 * GiB;
}
/** Once over budget, evict down to this fraction of it, so the full re-sort in
 *  enforceMemoryBudget runs once per couple of hundred MB of new frames rather
 *  than on every frame decoded. */
const MEMORY_EVICT_TARGET_FRACTION = 0.85;
/** Largest single file read while decoding a range. Small enough that a
 *  superseded decode stops reading promptly; big enough that a GOP of 1080p at
 *  ~10 Mbps is one or two reads. */
const READ_BATCH_BYTES = 8 * 1024 * 1024;
// WebCodecs timestamps are microseconds; this converts seconds ↔ µs.
const MICROS_PER_SEC = 1e6;

export interface TimeRange { start: number; end: number }

/** The codec configuration boxes a sample entry may carry. */
interface CodecConfigBox { write: (s: DataStream) => void; lengthSizeMinusOne?: number }
interface SampleEntryBoxes { avcC?: CodecConfigBox; hvcC?: CodecConfigBox; vpcC?: CodecConfigBox; av1C?: CodecConfigBox }

/**
 * Which source-time ranges to keep cached around the playhead (source seconds).
 * The default is the straight window [playhead − before, playhead + after]; a
 * subset timeline installs one that keeps the KEPT spans the next `after`
 * seconds of playback will visit instead, wherever they sit in the file.
 */
export type RetainPolicy = (playheadSec: number, beforeSec: number, afterSec: number) => TimeRange[];

export interface VideoFrameSourceOptions {
  onDebugLog?: (msg: string, type?: 'info' | 'error') => void;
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
  private bytes: ByteSource | null = null;
  private trackTimescale = 0;
  private width = 0;
  private height = 0;
  /** Sample metadata (offset/size/cts/is_sync; no byte data), decode order. */
  private samples: Sample[] = [];
  /** Presentation times (s) of the keyframes, ascending. */
  private keyTimes: number[] = [];
  private decoder: VideoDecoder | null = null;
  /** For spotting non-reference frames in the bitstream (see feedSegment). */
  private family: CodecFamily = 'other';
  private nalLengthSize = 0;
  private decoderConfig: VideoDecoderConfig | null = null;
  /** True while a decode owns the decoder (fed but not yet flushed). A newer
   *  decode resets the decoder rather than queue behind stale work. */
  private decoderBusy = false;
  /** True once the decoder has reported it has no support for this file's
   *  codec (see the `error` callback in open()). Exposed via isDecoderUnsupported(). */
  private decoderUnsupported = false;
  /** Cached frames, sorted ascending by timestamp (μs). */
  private frameCache: VideoFrame[] = [];
  private opened = false;
  private closed = false;
  private currentPlayheadSec = 0;
  /** The ranges the latest ensureRanges() call asked for — kept resident
   *  until the next call replaces them. */
  private activeRanges: TimeRange[] = [];
  /** User's current selection — frames here are evicted only as a last resort
   *  under memory pressure. Set via pinSelectionRanges(). Distinct from
   *  activeRanges, which every ensureRanges() call (including the rolling
   *  prefetch) overwrites. */
  private pinnedRanges: TimeRange[] = [];
  private retainPolicy: RetainPolicy | null = null;
  /** Bumped on every decode; stale in-flight decodes stop when this no longer
   *  matches their captured token. */
  private rangeToken = 0;
  /** The decode currently running, so an identical request can join it. */
  private inflight: {
    token: number; segs: { keyIdx: number; endIdx: number }[]; wanted: TimeRange[]; promise: Promise<boolean>;
  } | null = null;
  private approxCacheBytes = 0;
  // Getters, not fields: the RAM size arrives asynchronously at startup, and a
  // source opened before it lands should still grow to the real budget.
  private get memoryBudget(): number { return memoryBudgetBytes(); }
  private get memoryEvictTarget(): number { return this.memoryBudget * MEMORY_EVICT_TARGET_FRACTION; }
  /** Bytes one decoded frame holds. Starts as an estimate; replaced by the
   *  first decoded frame's real allocation size. */
  private bytesPerFrame = 0;
  private frameBytesMeasured = false;
  /** Current zoom/pan viewport applied by drawAt. Default = whole frame. */
  private viewport: Viewport = DEFAULT_VIEWPORT;
  /** The frame the last drawAt asked for. Eviction spares it, so the canvas
   *  can still be repainted before the next decode. */
  private onScreen: VideoFrame | null = null;
  /** When non-null, drawAt renders the frame nearest this time instead of the
   *  live playhead — used during paused seeks so intermediate GOP frames don't
   *  flash on the canvas before the target frame is decoded. */
  private frozenDisplaySec: number | null = null;
  private changeListeners = new Set<() => void>();
  private opts: VideoFrameSourceOptions;

  constructor(opts: VideoFrameSourceOptions = {}) {
    this.opts = opts;
  }

  // ── Public API ──────────────────────────────────────────────────────────────

  /** Called whenever drawAt might now draw something else for the same time: a
   *  frame decoded or evicted, the zoom, a display freeze. Lets the canvas
   *  repaint when there is a reason to, not every frame. Returns the unsubscribe. */
  onChange(listener: () => void): () => void {
    this.changeListeners.add(listener);
    return () => { this.changeListeners.delete(listener); };
  }

  private changed = (): void => {
    this.changeListeners.forEach(l => l());
  };

  /** Keep the selection's frames resident across eviction churn so replays hit
   *  the cache. Under a subset a selection can cross several kept spans, so it
   *  arrives as one source range per span. Pass [] to clear. */
  pinSelectionRanges(ranges: TimeRange[]): void {
    this.pinnedRanges = this.withOnScreenFrame(ranges);
  }

  /**
   * `ranges` (valid ones only), each reaching back by just under a frame. The
   * frame ON SCREEN at a range's start is the last one at or before it, which
   * usually sits just before the start; without the reach it would count as
   * decode scaffolding — skipped, never checked for residency, never pinned —
   * and a replay would re-decode its whole GOP to get it back.
   */
  private withOnScreenFrame(ranges: TimeRange[]): TimeRange[] {
    const reach = this.getFrameDuration() * 0.999;
    return ranges
      .filter(r => r.end >= r.start)
      .map(r => ({ start: Math.max(0, r.start - reach), end: r.end }));
  }

  clearPinnedRange(): void {
    this.pinnedRanges = [];
  }

  /** Replace the retain window (see RetainPolicy); null restores the default. */
  setRetainPolicy(policy: RetainPolicy | null): void {
    this.retainPolicy = policy;
  }

  /** Freeze the displayed frame at `timeSec` (the position before a paused
   *  seek begins). drawAt still advances currentPlayheadSec for eviction math,
   *  but the canvas renders the frozen frame until clearDisplayFreeze() fires. */
  freezeDisplayAt(timeSec: number): void {
    this.frozenDisplaySec = timeSec;
    this.changed();
  }

  clearDisplayFreeze(): void {
    this.frozenDisplaySec = null;
    this.changed();
  }

  async open(src: ByteSource): Promise<{ width: number; height: number; durationSec: number }> {
    if (this.opened) throw new Error('VideoFrameSource already opened');
    if (typeof VideoDecoder === 'undefined') {
      throw new Error('WebCodecs VideoDecoder not supported in this environment');
    }

    // Read just ftyp + moov. Sample offsets in moov's chunk-offset tables are
    // absolute file positions, so the boxes can be handed to mp4box back to back
    // regardless of where they sit in the file (moov is often at the very end).
    const boxes = await scanTopLevelBoxes(src, ['ftyp', 'moov']);
    const moov = boxes.get('moov');
    if (!moov) throw new Error('no moov box (fragmented or truncated MP4?)');
    const ftyp = boxes.get('ftyp');
    const parts: Uint8Array[] = [];
    if (ftyp) parts.push(await src.read(ftyp.start, ftyp.size));
    parts.push(await src.read(moov.start, moov.size));
    if (this.closed) throw new Error('VideoFrameSource closed while opening');
    const total = parts.reduce((n, p) => n + p.length, 0);
    const header = new Uint8Array(total);
    let at = 0;
    for (const p of parts) { header.set(p, at); at += p.length; }
    this.bytes = src;

    return new Promise((resolve, reject) => {
      const file = createFile();
      let settled = false;

      file.onError = (_module: string, msg: string) => {
        const err = new Error(`mp4box: ${msg}`);
        this.opts.onDebugLog?.(`[video] ${err.message}`, 'error');
        if (!settled) { settled = true; reject(err); }
      };

      file.onReady = (info) => {
        if (settled) return;
        settled = true;
        try {
          const track = info.videoTracks[0];
          if (!track) throw new Error('no video track in file');
          this.trackTimescale = track.timescale;
          this.width = track.video?.width ?? track.track_width;
          this.height = track.video?.height ?? track.track_height;
          // Conservative until the first frame reports its real size.
          this.bytesPerFrame = this.width * this.height * 4;
          if (info.isFragmented) throw new Error('fragmented MP4 is not supported');
          this.samples = file.getTrackSamplesInfo(track.id);
          if (this.samples.length === 0) throw new Error('video track has no samples');
          this.keyTimes = this.samples.filter(x => x.is_sync).map(x => x.cts / x.timescale).sort((a, b) => a - b);

          const description = this.buildDecoderDescription(file, track);
          if (!description) throw new Error(`unsupported codec: ${track.codec}`);
          this.family = codecFamily(track.codec);
          this.nalLengthSize = this.nalLengthSizeOf(file, track);

          this.decoderConfig = {
            codec: track.codec,
            description,
            codedWidth: this.width,
            codedHeight: this.height,
            optimizeForLatency: false,
            hardwareAcceleration: decoderAcceleration(this.family, isWindows),
          };
          this.createDecoder();

          this.opened = true;
          this.opts.onDebugLog?.(
            `[video] opened codec=${track.codec} size=${this.width}x${this.height} samples=${this.samples.length} moov=${moov.size}B`,
          );
          resolve({
            width: this.width,
            height: this.height,
            durationSec: track.duration / track.timescale,
          });
        } catch (err) {
          reject(err);
        }
      };

      const buf = header.buffer as MP4BoxBuffer;
      (buf as unknown as { fileStart: number }).fileStart = 0;
      try {
        file.appendBuffer(buf);
        if (!settled) file.flush();
        if (!settled) { settled = true; reject(new Error('mp4box: moov parsed but file not ready')); }
      } catch (err) {
        if (!settled) { settled = true; reject(err); }
      }
    });
  }

  /** Decode every frame whose timestamp falls in [startSec, endSec], starting
   *  from the nearest prior keyframe. See ensureRanges. */
  ensureRange(startSec: number, endSec: number, caller = 'unknown'): Promise<boolean> {
    return this.ensureRanges([{ start: startSec, end: endSec }], caller);
  }

  /**
   * Decode every frame whose timestamp falls in any of `ranges` (source seconds),
   * each from its nearest prior keyframe. Resolves true once those frames are
   * cached (immediately if they already are), false if a newer call superseded
   * this one first — the caller's frames may then be missing.
   *
   * A newer call that has work to do cancels this one, resetting the decoder so
   * it doesn't spend time on frames nobody is waiting for any more.
   */
  async ensureRanges(ranges: TimeRange[], caller = 'unknown'): Promise<boolean> {
    if (!this.opened || this.closed || !this.bytes) return false;
    this.reviveDecoder();
    if (!this.decoder) return false;
    const wanted = this.withOnScreenFrame(ranges);
    if (wanted.length === 0) return true;
    this.activeRanges = wanted;

    const segs = mergeSegments(
      wanted.map(r => this.missingSegment(r)).filter((s): s is { keyIdx: number; endIdx: number } => s !== null),
    );
    const label = wanted.map(r => `${r.start.toFixed(2)}–${r.end.toFixed(2)}`).join(',');
    if (segs.length === 0) {
      // All visible frames cached — leave the token alone so any in-flight
      // decode of an adjacent range isn't cancelled.
      this.evictOutsideWindow();
      return true;
    }

    // Already being decoded by the in-flight call (a held arrow key asks for the
    // same keyframe every few ms): join it. Cancelling an identical decode to
    // restart it would livelock — the requests arrive faster than one finishes.
    const inflight = this.inflight;
    if (inflight && inflight.token === this.rangeToken
      && segs.every(sg => inflight.segs.some(f => f.keyIdx <= sg.keyIdx && sg.endIdx <= f.endIdx))
      && wanted.every(w => inflight.wanted.some(f => f.start <= w.start && w.end <= f.end))) {
      return inflight.promise;
    }

    // Only cancel previous work when we actually need the decoder.
    const token = ++this.rangeToken;
    const promise = this.decodeSegments(segs, wanted, token, caller, label);
    this.inflight = { token, segs, wanted, promise };
    // A failed read must not leave later identical requests joining a rejection.
    promise.catch(() => { if (this.inflight?.promise === promise) this.inflight = null; });
    return promise;
  }

  /** The body of ensureRanges once it has work: cancel whatever the decoder is
   *  busy with, feed `segs`, flush. False if superseded by `token`'s successor. */
  private async decodeSegments(
    segs: { keyIdx: number; endIdx: number }[], wanted: TimeRange[], token: number, caller: string, label: string,
  ): Promise<boolean> {
    if (!this.decoder) return false;
    if (this.decoderBusy && this.decoder.state === 'configured' && this.decoderConfig) {
      // Drop the superseded decode's queued chunks and pending outputs. Its
      // flush() rejects with an AbortError, which its own token check absorbs.
      this.decoder.reset();
      this.decoder.configure(this.decoderConfig);
      this.opts.onDebugLog?.(`[video] decoder reset: superseded by ${caller}`);
    }
    this.decoderBusy = true;
    const wallStart = performance.now();
    const nSamples = segs.reduce((n, s) => n + s.endIdx - s.keyIdx + 1, 0);
    this.opts.onDebugLog?.(
      `[video] ensureRange caller=${caller} ${label}s samples=${nSamples} in ${segs.length} segment(s) playhead=${this.currentPlayheadSec.toFixed(3)}s`,
    );

    let fed = 0;
    let skipped = 0;
    for (const seg of segs) {
      const n = await this.feedSegment(seg.keyIdx, seg.endIdx, token, wanted);
      if (n.fed < 0) return false;
      fed += n.fed;
      skipped += n.skipped;
    }

    const flushStart = performance.now();
    try {
      await this.decoder.flush();
    } catch (err) {
      if (token !== this.rangeToken || this.closed) return false;
      this.opts.onDebugLog?.(`[video] flush() threw: ${String(err)}`, 'error');
    }
    if (token !== this.rangeToken || this.closed) return false;
    this.decoderBusy = false;
    this.inflight = null;
    const now = performance.now();
    this.opts.onDebugLog?.(
      `[video] ensureRange done ${label}s: flush=${(now - flushStart).toFixed(0)}ms total=${(now - wallStart).toFixed(0)}ms fed=${fed} skipped=${skipped} cached=${this.frameCache.length}`,
    );
    this.evictOutsideWindow();
    return true;
  }

  /** Draw the cached frame nearest to (but not after) tSec onto `canvas`. If
   *  no suitable frame is cached, we draw the earliest frame we have to avoid
   *  a blank canvas — better stale than empty. Cheap to call every animation
   *  frame: the renderer skips a draw that would change nothing. */
  drawAt(canvas: HTMLCanvasElement, tSec: number): void {
    this.currentPlayheadSec = tSec;
    const frame = this.currentFrame(this.frozenDisplaySec ?? undefined);
    if (!frame) return;
    const frameW = frame.displayWidth || this.width;
    const frameH = frame.displayHeight || this.height;
    // The whole frame is placed per the zoom/pan viewport; the canvas clips
    // whatever overflows it.
    const dst = pictureRect(this.viewport, canvas.width, canvas.height, frameW, frameH);
    this.onScreen = frame;
    const renderer = rendererFor(canvas);
    renderer.onInvalidate = this.changed;
    renderer.draw(frame, dst, { x: 0, y: 0, w: frameW, h: frameH }, frameW, frameH);
  }

  /** Update the zoom/pan viewport. Cheap — applied on the next draw. */
  setViewport(vp: Viewport): void {
    this.viewport = vp;
    this.changed();
  }

  /** Draw the *whole* current frame (ignoring the viewport) letterboxed onto
   *  `canvas` — used by the minimap viewfinder. */
  drawThumbnail(canvas: HTMLCanvasElement): void {
    const frame = this.currentFrame();
    if (!frame) return;
    const frameW = frame.displayWidth || this.width;
    const frameH = frame.displayHeight || this.height;
    const dst = computeContentRect(canvas.width, canvas.height, frameW, frameH);
    rendererFor(canvas).draw(frame, dst, { x: 0, y: 0, w: frameW, h: frameH }, frameW, frameH);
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

  /** The keyframe at or before `tSec` (source seconds). Decoding only it is the
   *  cheapest picture near `tSec` — one frame, not a GOP — which is what a
   *  rapid scrub shows until it settles. */
  keyframeTimeAtOrBefore(tSec: number): number {
    return keyframeAtOrBefore(this.keyTimes, tSec);
  }

  /** Where a decode chunk from `startSec` aiming for `desiredEndSec` should end
   *  (never past `hardEndSec`) so the next chunk begins on a keyframe instead of
   *  re-decoding this GOP. See keyframeAlignedEnd. */
  keyframeAlignedEnd(startSec: number, desiredEndSec: number, hardEndSec: number): number {
    return keyframeAlignedEnd(this.keyTimes, startSec, desiredEndSec, hardEndSec, this.getFrameDuration());
  }

  /** Where a chunk from `startSec` must end to stop just before the next
   *  keyframe, or null past the last one. See nextKeyframeEnd. */
  nextKeyframeEnd(startSec: number): number | null {
    return nextKeyframeEnd(this.keyTimes, startSec, this.getFrameDuration());
  }

  /** Seconds of video the frame cache holds before it starts evicting. Decoding
   *  further ahead than this only evicts frames that are about to be shown, so
   *  callers cap how far ahead they prefetch by it. Uses the measured frame
   *  size once a frame has been decoded, a conservative estimate before. */
  residentCapacitySec(): number {
    if (this.bytesPerFrame <= 0) return 0;
    return (this.memoryEvictTarget / this.bytesPerFrame) * this.getFrameDuration();
  }

  notifyPlayhead(tSec: number): void {
    this.currentPlayheadSec = tSec;
  }

  close(): void {
    this.closed = true;
    this.frozenDisplaySec = null;
    this.inflight = null;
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
    this.bytes = null;
    this.samples = [];
    this.keyTimes = [];
    this.opened = false;
  }

  // ── Private ─────────────────────────────────────────────────────────────────

  /**
   * The decode-order sample span [keyIdx..endIdx] needed to produce the frames
   * of `r` that aren't cached yet, or null when they all are.
   *
   * Samples are in DECODE order and, with B-frames (e.g. avc1 High profile),
   * cts is NOT monotonic in index — so each sample's cts is tested on its own
   * rather than assuming a contiguous "visible" suffix. Frames whose cts is
   * outside the range are decode scaffolding: fed to the decoder for
   * references but not required resident in the cache. (Requiring them made
   * pre-selection frames — evicted just below a pinned selection — force a
   * full-GOP re-decode on every replay.)
   */
  private missingSegment(r: TimeRange): { keyIdx: number; endIdx: number } | null {
    const ts = this.trackTimescale;
    const startCts = r.start * ts;
    const endCts = r.end * ts;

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

    let firstMissingIdx = -1;
    let lastMissingIdx = -1;
    for (let i = keyIdx; i <= endIdx; i++) {
      const cts = this.samples[i].cts;
      if (cts < startCts || cts > endCts) continue; // scaffolding, not required resident
      if (!this.hasFrameAt(Math.round((cts / ts) * MICROS_PER_SEC))) {
        if (firstMissingIdx === -1) firstMissingIdx = i;
        lastMissingIdx = i;
      }
    }
    if (firstMissingIdx === -1) return null;

    // Delta frames need their GOP's references, so start at the keyframe
    // at-or-before the first missing frame; stop at the last missing one,
    // skipping already-cached trailing GOPs. Feeding the whole decode-order
    // span is safe: H.264 guarantees a frame's references precede it in
    // decode order (so in-range B-frames are never starved of their anchor).
    let narrowKeyIdx = keyIdx;
    for (let i = firstMissingIdx; i >= 0; i--) {
      if (this.samples[i].is_sync) { narrowKeyIdx = i; break; }
    }
    return { keyIdx: narrowKeyIdx, endIdx: lastMissingIdx };
  }

  /**
   * Read samples [keyIdx..endIdx] from the file and feed them to the decoder.
   * Returns how many were fed and skipped, or fed = −1 if `token` was
   * superseded mid-way.
   *
   * Frames outside `wanted` are only stepping stones toward the wanted ones
   * (keyframe → seek target). Those that no later frame references can't be
   * stepping stones at all, so they're skipped rather than decoded — on B-frame
   * streams roughly half the frames, which roughly halves the cost of a seek or
   * a subset join. Wanted frames are always decoded.
   */
  private async feedSegment(
    keyIdx: number, endIdx: number, token: number, wanted: TimeRange[],
  ): Promise<{ fed: number; skipped: number }> {
    let fed = 0;
    let skipped = 0;
    const ts = this.trackTimescale;
    const wantedCts = wanted.map(r => ({ start: r.start * ts, end: r.end * ts }));
    const isWanted = (cts: number) => wantedCts.some(r => cts >= r.start && cts <= r.end);
    for (const batch of planReadBatches(this.samples, keyIdx, endIdx, READ_BATCH_BYTES)) {
      const data = await this.bytes!.read(batch.start, batch.end - batch.start);
      if (token !== this.rangeToken || this.closed || !this.decoder) return { fed: -1, skipped };
      if (this.decoder.state !== 'configured') return { fed, skipped };
      for (let i = batch.firstIdx; i <= batch.lastIdx; i++) {
        const s = this.samples[i];
        const rel = s.offset - batch.start;
        if (rel < 0 || rel + s.size > data.length) {
          this.opts.onDebugLog?.(`[video] sample ${s.number} lies outside its read (file truncated?)`, 'error');
          continue;
        }
        const bytes = data.subarray(rel, rel + s.size);
        if (!s.is_sync && !isWanted(s.cts) && isNonReferenceSample(bytes, this.nalLengthSize, this.family)) {
          skipped++;
          continue;
        }
        try {
          // EncodedVideoChunk copies `data`, so a view into the batch is fine.
          this.decoder.decode(new EncodedVideoChunk({
            type: s.is_sync ? 'key' : 'delta',
            timestamp: Math.round((s.cts / s.timescale) * MICROS_PER_SEC),
            duration: Math.round((s.duration / s.timescale) * MICROS_PER_SEC),
            data: bytes,
          }));
          fed++;
        } catch (err) {
          this.opts.onDebugLog?.(`[video] decode() threw on sample ${s.number}: ${String(err)}`, 'error');
        }
      }
    }
    return { fed, skipped };
  }

  /** The track's first sample entry (stsd), which carries its codec config box. */
  private sampleEntry(file: ISOFile, track: Track): SampleEntryBoxes | undefined {
    const trak = file.moov?.traks?.find(
      (t) => (t.tkhd as unknown as { track_id: number })?.track_id === track.id,
    );
    return (trak as unknown as {
      mdia?: { minf?: { stbl?: { stsd?: { entries?: unknown[] } } } };
    } | undefined)?.mdia?.minf?.stbl?.stsd?.entries?.[0] as SampleEntryBoxes | undefined;
  }

  /** Bytes in each NAL unit's length prefix (avcC/hvcC lengthSizeMinusOne + 1),
   *  or 0 when unknown — which disables non-reference skipping. */
  private nalLengthSizeOf(file: ISOFile, track: Track): number {
    const entry = this.sampleEntry(file, track);
    const m = entry?.avcC?.lengthSizeMinusOne ?? entry?.hvcC?.lengthSizeMinusOne;
    return typeof m === 'number' ? (m & 0x3) + 1 : 0;
  }

  private buildDecoderDescription(file: ISOFile, track: Track): Uint8Array | undefined {
    const entry = this.sampleEntry(file, track);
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

  /** Rebuild a decoder that an error closed. A decode error (one corrupt
   *  sample, say) closes a WebCodecs decoder for good; without this the picture
   *  would stay frozen for the rest of the track. */
  private reviveDecoder(): void {
    if (this.decoder?.state !== 'closed' || this.decoderUnsupported) return;
    this.opts.onDebugLog?.('[video] decoder was closed by an error; rebuilding it', 'error');
    this.decoderBusy = false;
    this.inflight = null;
    this.createDecoder();
  }

  private onDecodedFrame(frame: VideoFrame): void {
    if (this.closed || frame.timestamp === null) {
      try { frame.close(); } catch { /* */ }
      return;
    }
    if (!this.frameBytesMeasured) {
      this.frameBytesMeasured = true;
      // GPU-backed frames have no CPU format and can't report a size; keep the
      // conservative RGBA estimate for those.
      if (frame.format) {
        try { this.bytesPerFrame = frame.allocationSize(); } catch { /* keep estimate */ }
      }
      this.approxCacheBytes = this.frameCache.length * this.bytesPerFrame;
    }
    const ts = frame.timestamp;
    if (this.hasFrameAt(ts)) {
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
    this.frameCache.splice(lo, 0, frame);
    this.changed();
    this.approxCacheBytes += this.bytesPerFrame;

    if (this.approxCacheBytes > this.memoryBudget) {
      this.enforceMemoryBudget();
    }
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
    const ph = this.currentPlayheadSec;
    const window = this.retainPolicy
      ? this.retainPolicy(ph, DEFAULT_WINDOW_BEFORE_SEC, DEFAULT_WINDOW_AFTER_SEC)
      : [{ start: ph - DEFAULT_WINDOW_BEFORE_SEC, end: ph + DEFAULT_WINDOW_AFTER_SEC }];
    const keep = [...window, ...this.activeRanges, ...this.pinnedRanges]
      .map(r => ({ start: r.start * MICROS_PER_SEC, end: r.end * MICROS_PER_SEC }));

    const kept: VideoFrame[] = [];
    for (const f of this.frameCache) {
      const t = f.timestamp ?? 0;
      if (f === this.onScreen || keep.some(r => t >= r.start && t <= r.end)) {
        kept.push(f);
      } else {
        try { f.close(); } catch { /* */ }
      }
    }
    this.frameCache = kept;
    this.approxCacheBytes = kept.length * this.bytesPerFrame;
    this.changed();
  }

  private inPinned(tsMicros: number): boolean {
    return this.pinnedRanges.some(r => tsMicros >= r.start * MICROS_PER_SEC && tsMicros <= r.end * MICROS_PER_SEC);
  }

  private enforceMemoryBudget(): void {
    const playMicros = this.currentPlayheadSec * MICROS_PER_SEC;
    // Evict past frames first (already played, safe to drop), then future frames
    // farthest-first. Pinned selection frames go only as a last resort — without
    // that guard the rolling prefetch (which decodes from a distant keyframe on
    // long-GOP videos) fills the cache and evicts the selection on every loop;
    // without the last resort, a long selection could pin unbounded memory.
    //
    // Sort key (ascending = evicted first):
    //   Past frames  (ts < playMicros): key = ts                    → oldest first
    //   Future frames (ts >= playMicros): key = MAX_SAFE_INT − ts   → farthest first
    const sortKey = (ts: number): number =>
      ts < playMicros ? ts : Number.MAX_SAFE_INTEGER - ts;
    const order = this.frameCache
      .map((f, i) => ({ i, ts: f.timestamp ?? 0 }))
      .sort((a, b) => sortKey(a.ts) - sortKey(b.ts));
    const drop = new Set<number>();
    for (const pass of [false, true]) { // pass 1 spares pinned frames; pass 2 doesn't
      for (const { i, ts } of order) {
        if (this.approxCacheBytes <= this.memoryEvictTarget) break;
        if (drop.has(i) || this.frameCache[i] === this.onScreen || (!pass && this.inPinned(ts))) continue;
        drop.add(i);
        this.approxCacheBytes -= this.bytesPerFrame;
      }
      if (this.approxCacheBytes <= this.memoryEvictTarget) break;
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
    this.changed();
  }
}

/** Rough detection: only ISOBMFF containers (MP4/MOV/m4v) can be demuxed by
 *  mp4box.js. Other extensions fall back to the <video> element. */
export function canUseFrameSource(path: string): boolean {
  if (typeof VideoDecoder === 'undefined') return false;
  const ext = getExt(path);
  return ext === 'mp4' || ext === 'mov' || ext === 'm4v';
}
