import { describe, it, expect } from 'vitest';
import { scanTopLevelBoxes, planReadBatches, mergeSegments, keyframeAtOrBefore, keyframeAlignedEnd, nextKeyframeEnd, isNonReferenceSample, codecFamily, decoderAcceleration, type ByteSource } from '../utils/mp4Boxes';

/** An in-memory ByteSource that counts reads. */
function memSource(bytes: Uint8Array) {
  const reads: [number, number][] = [];
  const src: ByteSource = {
    size: bytes.length,
    read: async (offset, length) => {
      reads.push([offset, length]);
      return bytes.slice(offset, Math.min(bytes.length, offset + length));
    },
  };
  return { src, reads };
}

function box(type: string, payload: number, opts: { largesize?: boolean; toEof?: boolean } = {}): Uint8Array {
  const headerLen = opts.largesize ? 16 : 8;
  const size = headerLen + payload;
  const out = new Uint8Array(size);
  const v = new DataView(out.buffer);
  v.setUint32(0, opts.toEof ? 0 : opts.largesize ? 1 : size);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  if (opts.largesize) v.setBigUint64(8, BigInt(size));
  return out;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

describe('scanTopLevelBoxes', () => {
  it('finds moov after a large mdat by reading headers only', async () => {
    const file = concat(box('ftyp', 24), box('mdat', 100_000), box('moov', 500));
    const { src, reads } = memSource(file);
    const found = await scanTopLevelBoxes(src, ['ftyp', 'moov']);
    expect(found.get('ftyp')).toEqual({ type: 'ftyp', start: 0, size: 32 });
    expect(found.get('moov')).toEqual({ type: 'moov', start: 32 + 100_008, size: 508 });
    // Three 16-byte header reads, never the mdat payload.
    expect(reads.length).toBe(3);
    expect(reads.every(([, len]) => len === 16)).toBe(true);
  });

  it('handles 64-bit box sizes', async () => {
    const file = concat(box('ftyp', 8), box('mdat', 2000, { largesize: true }), box('moov', 40));
    const found = await scanTopLevelBoxes(memSource(file).src, ['moov']);
    expect(found.get('moov')?.start).toBe(16 + 2016);
  });

  it('treats size 0 as running to end of file', async () => {
    const file = concat(box('ftyp', 8), box('moov', 40, { toEof: true }));
    const found = await scanTopLevelBoxes(memSource(file).src, ['moov']);
    expect(found.get('moov')).toEqual({ type: 'moov', start: 16, size: 48 });
  });

  it('reports a missing box as absent (fragmented files have no top-level sample table)', async () => {
    const file = concat(box('ftyp', 8), box('moof', 30), box('mdat', 30));
    const found = await scanTopLevelBoxes(memSource(file).src, ['ftyp', 'moov']);
    expect(found.has('ftyp')).toBe(true);
    expect(found.has('moov')).toBe(false);
  });

  it('rejects a malformed size instead of looping', async () => {
    const bad = new Uint8Array(16);
    new DataView(bad.buffer).setUint32(0, 4); // smaller than a header
    bad.set([0x6d, 0x6f, 0x6f, 0x76], 4);
    await expect(scanTopLevelBoxes(memSource(bad).src, ['moov'])).rejects.toThrow(/malformed/);
  });
});

describe('planReadBatches', () => {
  const samples = [
    { offset: 100, size: 50 },  // 0
    { offset: 150, size: 50 },  // 1
    { offset: 260, size: 40 },  // 2 (gap of interleaved audio before it)
    { offset: 300, size: 500 }, // 3
    { offset: 800, size: 10 },  // 4
  ];

  it('covers every sample in one read when it fits', () => {
    expect(planReadBatches(samples, 0, 4, 10_000)).toEqual([{ firstIdx: 0, lastIdx: 4, start: 100, end: 810 }]);
  });

  it('cuts batches at the byte limit, each covering its samples', () => {
    const batches = planReadBatches(samples, 0, 4, 250);
    expect(batches).toEqual([
      { firstIdx: 0, lastIdx: 2, start: 100, end: 300 },
      { firstIdx: 3, lastIdx: 3, start: 300, end: 800 }, // oversized sample alone
      { firstIdx: 4, lastIdx: 4, start: 800, end: 810 },
    ]);
    for (const b of batches) {
      for (let i = b.firstIdx; i <= b.lastIdx; i++) {
        expect(samples[i].offset).toBeGreaterThanOrEqual(b.start);
        expect(samples[i].offset + samples[i].size).toBeLessThanOrEqual(b.end);
      }
    }
  });

  it('respects the sample index bounds', () => {
    expect(planReadBatches(samples, 2, 3, 10_000)).toEqual([{ firstIdx: 2, lastIdx: 3, start: 260, end: 800 }]);
  });

  it('handles samples out of file order (interleaving can do that)', () => {
    const shuffled = [{ offset: 500, size: 10 }, { offset: 100, size: 10 }];
    expect(planReadBatches(shuffled, 0, 1, 10_000)).toEqual([{ firstIdx: 0, lastIdx: 1, start: 100, end: 510 }]);
  });
});

describe('mergeSegments', () => {
  it('merges overlapping and touching segments, sorted', () => {
    expect(mergeSegments([
      { keyIdx: 50, endIdx: 60 },
      { keyIdx: 0, endIdx: 10 },
      { keyIdx: 11, endIdx: 20 },
      { keyIdx: 55, endIdx: 80 },
    ])).toEqual([{ keyIdx: 0, endIdx: 20 }, { keyIdx: 50, endIdx: 80 }]);
  });

  it('keeps disjoint segments apart and does not mutate its input', () => {
    const input = [{ keyIdx: 0, endIdx: 5 }, { keyIdx: 10, endIdx: 15 }];
    expect(mergeSegments(input)).toEqual(input);
    expect(mergeSegments(input)).not.toBe(input);
  });
});

describe('keyframeAtOrBefore', () => {
  const keys = [0, 8.3, 16.7, 25];
  it('returns the keyframe at or before t', () => {
    expect(keyframeAtOrBefore(keys, 0)).toBe(0);
    expect(keyframeAtOrBefore(keys, 8.3)).toBe(8.3);
    expect(keyframeAtOrBefore(keys, 16)).toBe(8.3);
    expect(keyframeAtOrBefore(keys, 999)).toBe(25);
  });
  it('falls back to the first keyframe before them all, and 0 with none', () => {
    expect(keyframeAtOrBefore([2, 10], 1)).toBe(2);
    expect(keyframeAtOrBefore([], 5)).toBe(0);
  });
});

describe('keyframeAlignedEnd', () => {
  const keys = [0, 8, 16, 24];
  const fd = 1 / 30;
  it('stretches to just before the first keyframe at/after the desired end', () => {
    expect(keyframeAlignedEnd(keys, 0, 5, 100, fd)).toBeCloseTo(8 - fd / 2);
    // Desired end exactly on a keyframe: end just before it, so it starts the next chunk.
    expect(keyframeAlignedEnd(keys, 0, 8, 100, fd)).toBeCloseTo(8 - fd / 2);
  });
  it('shrinks to the last keyframe before the desired end when stretching would pass the hard end', () => {
    // Desired 13 → next keyframe 16 passes hard end 14 → shrink to 8.
    expect(keyframeAlignedEnd(keys, 2, 13, 14, fd)).toBeCloseTo(8 - fd / 2);
  });
  it('falls back to the desired end, clamped, with no keyframe in reach', () => {
    expect(keyframeAlignedEnd(keys, 1, 5, 6.5, fd)).toBe(5);
    expect(keyframeAlignedEnd(keys, 1, 7, 6.5, fd)).toBe(6.5);
  });
  it('a chunk starting on a keyframe aligns to the NEXT one, not its own', () => {
    expect(keyframeAlignedEnd(keys, 8 - fd / 2, 10, 100, fd)).toBeCloseTo(16 - fd / 2);
  });
  it('after the last keyframe there is nothing to align to', () => {
    expect(keyframeAlignedEnd(keys, 25, 30, 40, fd)).toBe(30);
  });
});

describe('codecFamily', () => {
  it('maps codec strings to families', () => {
    expect(codecFamily('avc1.64002a')).toBe('avc');
    expect(codecFamily('avc3.42E01E')).toBe('avc');
    expect(codecFamily('hvc1.1.6.L93.B0')).toBe('hevc');
    expect(codecFamily('hev1.1.6.L93.B0')).toBe('hevc');
    expect(codecFamily('vp09.00.10.08')).toBe('other');
  });
});

describe('isNonReferenceSample', () => {
  /** A 4-byte-length-prefixed access unit from NAL header bytes (+2 payload bytes each). */
  const au = (...headers: number[][]) => concat(...headers.map(h => {
    const nal = new Uint8Array([...h, 0xaa, 0xbb]);
    const out = new Uint8Array(4 + nal.length);
    new DataView(out.buffer).setUint32(0, nal.length);
    out.set(nal, 4);
    return out;
  }));

  it('H.264: non-reference only when every slice has nal_ref_idc 0', () => {
    expect(isNonReferenceSample(au([0x01]), 4, 'avc')).toBe(true);              // B slice, ref_idc 0
    expect(isNonReferenceSample(au([0x06], [0x01]), 4, 'avc')).toBe(true);      // SEI + non-ref slice
    expect(isNonReferenceSample(au([0x41]), 4, 'avc')).toBe(false);             // ref_idc 2
    expect(isNonReferenceSample(au([0x65]), 4, 'avc')).toBe(false);             // IDR
    expect(isNonReferenceSample(au([0x01], [0x41]), 4, 'avc')).toBe(false);     // one referenced slice
  });

  it('HEVC: non-reference only for the sub-layer non-reference slice types', () => {
    const hdr = (type: number) => [type << 1, 0x01];
    expect(isNonReferenceSample(au(hdr(0)), 4, 'hevc')).toBe(true);   // TRAIL_N
    expect(isNonReferenceSample(au(hdr(8)), 4, 'hevc')).toBe(true);   // RASL_N
    expect(isNonReferenceSample(au(hdr(1)), 4, 'hevc')).toBe(false);  // TRAIL_R
    expect(isNonReferenceSample(au(hdr(19)), 4, 'hevc')).toBe(false); // IDR_W_RADL
    expect(isNonReferenceSample(au(hdr(39), hdr(0)), 4, 'hevc')).toBe(true); // prefix SEI + TRAIL_N
  });

  it('treats anything it cannot vouch for as a reference', () => {
    expect(isNonReferenceSample(au([0x06]), 4, 'avc')).toBe(false);   // no slice at all
    expect(isNonReferenceSample(au([0x01]), 4, 'other')).toBe(false); // unknown codec
    expect(isNonReferenceSample(au([0x01]), 0, 'avc')).toBe(false);   // unknown length size
    const truncated = au([0x01]).slice(0, 6);                         // length runs past the end
    expect(isNonReferenceSample(truncated, 4, 'avc')).toBe(false);
  });

  it('honours 2-byte length prefixes', () => {
    const nal = new Uint8Array([0x00, 0x03, 0x01, 0xaa, 0xbb]);
    expect(isNonReferenceSample(nal, 2, 'avc')).toBe(true);
  });
});

describe('decoderAcceleration', () => {
  it('keeps Windows off the GPU decoder, whose frame pool the cache would exhaust', () => {
    expect(decoderAcceleration('avc', true)).toBe('prefer-software');
    expect(decoderAcceleration('other', true)).toBe('prefer-software');
  });

  it('leaves the choice to the webview elsewhere, and for HEVC, which has no software decoder', () => {
    expect(decoderAcceleration('avc', false)).toBe('no-preference');
    expect(decoderAcceleration('hevc', true)).toBe('no-preference');
  });
});

describe('nextKeyframeEnd', () => {
  const keys = [0, 8, 16];
  const fd = 1 / 30;
  it('is half a frame before the first keyframe after the start', () => {
    expect(nextKeyframeEnd(keys, 3, fd)).toBeCloseTo(8 - fd / 2);
    // Starting on a keyframe: the next one, not its own.
    expect(nextKeyframeEnd(keys, 8 - fd / 2, fd)).toBeCloseTo(16 - fd / 2);
  });
  it('is null after the last keyframe', () => {
    expect(nextKeyframeEnd(keys, 17, fd)).toBeNull();
  });
});
