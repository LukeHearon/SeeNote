// Byte-level layout helpers for reading an MP4/MOV without loading it whole.
//
// VideoFrameSource used to fetch the entire file into memory and re-parse it
// with mp4box on every decode request. For a multi-GB recording on a slow drive
// that meant seconds of reading before the first frame, and a full re-parse of
// the sample tables every few seconds during playback. Instead it now reads:
//
//   1. the top-level box headers (a few bytes each), to find `moov`;
//   2. `moov` itself, which mp4box parses once for the sample table;
//   3. per decode request, only the byte runs holding the samples it feeds.
//
// These helpers are the pure parts of that: walking box headers and grouping
// samples into reads. They take a reader rather than doing I/O themselves.

/** Reads bytes [start, end) of the file. */
export type RangeReader = (start: number, end: number) => Promise<Uint8Array>;

export interface TopLevelBox {
  type: string;
  /** File offset of the box header. */
  start: number;
  /** Total box size in bytes, header included. */
  size: number;
}

/**
 * The file's top-level boxes, in file order. Reads 16 bytes per box, so even a
 * file whose `moov` sits after a multi-GB `mdat` costs a handful of tiny reads.
 * Stops early once `moov` has been seen and `stopAfterMoov` is set.
 */
export async function listTopLevelBoxes(
  read: RangeReader,
  fileSize: number,
  stopAfterMoov = true,
): Promise<TopLevelBox[]> {
  const boxes: TopLevelBox[] = [];
  let pos = 0;
  while (pos + 8 <= fileSize) {
    const head = await read(pos, Math.min(pos + 16, fileSize));
    const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
    let size = view.getUint32(0);
    const type = String.fromCharCode(head[4], head[5], head[6], head[7]);
    if (size === 1) {
      if (head.byteLength < 16) break;
      size = Number(view.getBigUint64(8));
    } else if (size === 0) {
      size = fileSize - pos; // box runs to end of file
    }
    if (size < 8) break; // corrupt header: stop rather than loop forever
    boxes.push({ type, start: pos, size });
    if (stopAfterMoov && type === 'moov') break;
    pos += size;
  }
  return boxes;
}

export interface SampleLoc {
  offset: number;
  size: number;
}

export interface ReadRun {
  /** File byte range [start, end) to read. */
  start: number;
  end: number;
  /** Indices (into the input array) of the first and last sample covered. */
  first: number;
  last: number;
}

/**
 * Groups samples, in the order given, into contiguous file reads. Consecutive
 * samples share a read while the gap between them is at most `maxGap` bytes
 * (interleaved audio, typically) and the read stays under `maxRun` bytes. A
 * sample that sits before the previous one in the file starts a new read.
 */
export function planSampleReads(samples: readonly SampleLoc[], maxGap: number, maxRun: number): ReadRun[] {
  const runs: ReadRun[] = [];
  let cur: ReadRun | null = null;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const sEnd = s.offset + s.size;
    if (cur && s.offset >= cur.end && s.offset - cur.end <= maxGap && sEnd - cur.start <= maxRun) {
      cur.end = sEnd;
      cur.last = i;
    } else {
      cur = { start: s.offset, end: sEnd, first: i, last: i };
      runs.push(cur);
    }
  }
  return runs;
}
