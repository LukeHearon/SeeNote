/**
 * Byte-level helpers for reading an MP4/MOV without loading the whole file.
 *
 * VideoFrameSource used to fetch the entire file into memory (1+ GB for a long
 * 1080p recording) and re-parse it for every decode. Instead it reads only the
 * `moov` box up front — the sample table, which says where every frame's bytes
 * sit in the file — and later reads just the bytes of the frames it decodes.
 */

/** Random access to a file's bytes. */
export interface ByteSource {
  /** Total length of the file in bytes. */
  readonly size: number;
  /** Bytes [offset, offset + length), clipped to the end of the file. */
  read(offset: number, length: number): Promise<Uint8Array>;
}

export interface BoxLocation {
  type: string;
  /** Offset of the box header in the file. */
  start: number;
  /** Size of the whole box, header included. */
  size: number;
}

/** Most top-level boxes a well-formed file has; guards against looping forever
 *  on garbage. */
const MAX_TOP_LEVEL_BOXES = 10_000;

/**
 * Walk the file's top-level boxes (reading 16-byte headers only) and return the
 * first occurrence of each `wanted` type. Stops as soon as all are found, so for
 * a typical `ftyp, mdat, moov` file this is three tiny reads however big `mdat`
 * is.
 */
export async function scanTopLevelBoxes(src: ByteSource, wanted: readonly string[]): Promise<Map<string, BoxLocation>> {
  const found = new Map<string, BoxLocation>();
  let pos = 0;
  for (let n = 0; n < MAX_TOP_LEVEL_BOXES && pos + 8 <= src.size; n++) {
    const hdr = await src.read(pos, 16);
    if (hdr.length < 8) break;
    const view = new DataView(hdr.buffer, hdr.byteOffset, hdr.byteLength);
    const size32 = view.getUint32(0);
    const type = String.fromCharCode(hdr[4], hdr[5], hdr[6], hdr[7]);
    let size: number;
    if (size32 === 1) {
      if (hdr.length < 16) throw new Error(`truncated 64-bit box header at ${pos}`);
      size = Number(view.getBigUint64(8));
    } else if (size32 === 0) {
      size = src.size - pos; // box runs to end of file
    } else {
      size = size32;
    }
    if (size < 8) throw new Error(`malformed box '${type}' (size ${size}) at ${pos}`);
    if (wanted.includes(type) && !found.has(type)) {
      found.set(type, { type, start: pos, size });
      if (found.size === wanted.length) break;
    }
    pos += size;
  }
  return found;
}

export interface ReadBatch {
  /** First and last sample index (inclusive) whose bytes this read covers. */
  firstIdx: number;
  lastIdx: number;
  /** File byte range [start, end) to read. */
  start: number;
  end: number;
}

/**
 * Group samples [firstIdx..lastIdx] (decode order) into contiguous file reads of
 * roughly `maxBytes` each. Each batch's byte range covers every one of its
 * samples; a batch is cut whenever adding the next sample would push it past
 * `maxBytes` (a single oversized sample still gets a batch of its own). Bytes
 * of interleaved audio between the video samples are read along with them —
 * cheaper than a read per sample.
 */
export function planReadBatches(
  samples: ReadonlyArray<{ offset: number; size: number }>,
  firstIdx: number,
  lastIdx: number,
  maxBytes: number,
): ReadBatch[] {
  const out: ReadBatch[] = [];
  let cur: ReadBatch | null = null;
  for (let i = firstIdx; i <= lastIdx; i++) {
    const s = samples[i];
    const sEnd = s.offset + s.size;
    if (cur) {
      const start = Math.min(cur.start, s.offset);
      const end = Math.max(cur.end, sEnd);
      if (end - start <= maxBytes) {
        cur.lastIdx = i;
        cur.start = start;
        cur.end = end;
        continue;
      }
      out.push(cur);
    }
    cur = { firstIdx: i, lastIdx: i, start: s.offset, end: sEnd };
  }
  if (cur) out.push(cur);
  return out;
}

/** Merge index segments that overlap or touch, sorted by start. */
export function mergeSegments(segs: ReadonlyArray<{ keyIdx: number; endIdx: number }>): { keyIdx: number; endIdx: number }[] {
  const sorted = [...segs].sort((a, b) => a.keyIdx - b.keyIdx);
  const out: { keyIdx: number; endIdx: number }[] = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && s.keyIdx <= last.endIdx + 1) last.endIdx = Math.max(last.endIdx, s.endIdx);
    else out.push({ ...s });
  }
  return out;
}

/** Index of the last element of ascending `times` that is ≤ t, or −1. */
function lastAtOrBefore(times: readonly number[], t: number): number {
  let lo = 0, hi = times.length - 1, r = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (times[mid] <= t) { r = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return r;
}

/** The keyframe time at or before `t` in ascending `keyTimes` (the first one
 *  when `t` precedes them all). */
export function keyframeAtOrBefore(keyTimes: readonly number[], t: number): number {
  if (keyTimes.length === 0) return 0;
  return keyTimes[Math.max(0, lastAtOrBefore(keyTimes, t))];
}

/**
 * Where to end a decode chunk starting at `start` that would ideally run to
 * `desiredEnd` and must not pass `hardEnd`: just before a keyframe, so the NEXT
 * chunk starts exactly on one (half a frame early, so that keyframe falls in
 * the next chunk, not this one).
 *
 * A chunk starting mid-GOP has to decode from that GOP's keyframe, re-decoding
 * frames the previous chunk already produced; on long-GOP video that is most of
 * a chunk's work. Prefers stretching to the first keyframe at/after
 * `desiredEnd`; if that would pass `hardEnd` (how far ahead the frame cache can
 * hold, the end of a kept span or selection, the end of the file), shrinks to
 * the last keyframe before `desiredEnd` instead; with no keyframe in reach,
 * returns `desiredEnd` clamped to `hardEnd` (an unaligned chunk).
 */
/** Where a chunk starting at `start` must end to stop just before the next
 *  keyframe (half a frame early, as keyframeAlignedEnd ends), or null when no
 *  keyframe follows `start`. */
export function nextKeyframeEnd(keyTimes: readonly number[], start: number, frameDur: number): number | null {
  const half = frameDur / 2;
  const i = lastAtOrBefore(keyTimes, start + half) + 1;
  return i < keyTimes.length ? keyTimes[i] - half : null;
}

export function keyframeAlignedEnd(
  keyTimes: readonly number[], start: number, desiredEnd: number, hardEnd: number, frameDur: number,
): number {
  const half = frameDur / 2;
  const fallback = Math.min(desiredEnd, hardEnd);
  // First keyframe strictly after the chunk's first frame.
  let i = lastAtOrBefore(keyTimes, start + half) + 1;
  let lastBefore = -1;
  for (; i < keyTimes.length; i++) {
    const end = keyTimes[i] - half;
    if (end > hardEnd) break;
    if (keyTimes[i] >= desiredEnd) return end; // stretch
    lastBefore = end;
  }
  return lastBefore > start ? lastBefore : fallback; // shrink, or unaligned
}

export type CodecFamily = 'avc' | 'hevc' | 'other';

/** The codec family of a WebCodecs/MP4 codec string ('avc1.64002a' → 'avc'). */
export function codecFamily(codec: string): CodecFamily {
  const fourcc = codec.slice(0, 4);
  if (fourcc === 'avc1' || fourcc === 'avc3') return 'avc';
  if (fourcc === 'hvc1' || fourcc === 'hev1') return 'hevc';
  return 'other';
}

/**
 * Which decoder WebCodecs should use. Windows' GPU decoder hands out frames from
 * a small fixed pool (about nine) and stalls until some are closed, and
 * VideoFrameSource holds seconds of them, so there it waits forever: play never
 * gets past the spinner. Chromium decodes everything but HEVC in software, where
 * frames are ordinary memory. HEVC has only the GPU decoder, so it is left alone.
 */
export function decoderAcceleration(family: CodecFamily, windows: boolean): HardwareAcceleration {
  return windows && family !== 'hevc' ? 'prefer-software' : 'no-preference';
}

/**
 * Whether no later frame can reference this sample — so a decode that only
 * needs it as a stepping stone toward a later frame (keyframe → seek target)
 * can skip it outright. On B-frame streams that is often half the frames.
 *
 * Reads the NAL headers of a length-prefixed (MP4-style) access unit. True only
 * when every picture slice in it is marked non-reference:
 *   H.264: nal_ref_idc == 0 on slice NALs (types 1–5).
 *   HEVC:  a sub-layer non-reference slice type (TRAIL_N, TSA_N, STSA_N,
 *          RADL_N, RASL_N — the even types below 16).
 * Anything unrecognised, malformed, or slice-less counts as a reference: skipping
 * a frame something depends on would corrupt the picture, while decoding one
 * nothing depends on only costs time.
 */
export function isNonReferenceSample(data: Uint8Array, nalLengthSize: number, family: CodecFamily): boolean {
  if (family === 'other' || nalLengthSize < 1 || nalLengthSize > 4) return false;
  let pos = 0;
  let sawSlice = false;
  while (pos + nalLengthSize < data.length) {
    let len = 0;
    for (let i = 0; i < nalLengthSize; i++) len = len * 256 + data[pos + i];
    pos += nalLengthSize;
    if (len === 0 || pos + len > data.length) return false;
    const h = data[pos];
    if (family === 'avc') {
      const type = h & 0x1f;
      if (type >= 1 && type <= 5) {
        sawSlice = true;
        if ((h >> 5) & 0x3) return false;
      }
    } else {
      const type = (h >> 1) & 0x3f;
      if (type < 32) { // VCL (slice) NAL types
        sawSlice = true;
        if (!(type < 16 && type % 2 === 0)) return false;
      }
    }
    pos += len;
  }
  return sawSlice;
}
